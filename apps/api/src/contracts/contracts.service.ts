// Contracts (PRD 4.9): marking a quotation won makes a draft contract with its scope and prices. Admin, the
// client's PM or whoever made the quotation checks it and emails the PDF with a private signing link; the
// client signs there, or sends it back signed and that PDF is uploaded. The invoice request starts from it. Seen by whoever sees the quotation.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@opshub/db';
import { maskBody, scopesFor, type Scope } from '@opshub/policy';
import {
  CONTRACT_STATUS_LABELS,
  CONTRACT_TERMS_ID,
  contractEmail,
  contractNumber,
  quoteGaps,
  quoteNumber,
  scopeTexts,
  signLinkEmail,
  signingUrl,
  SIGN_LINK_DAYS,
  type ContractAction,
  type ListContractsQuery,
  type QuoteSection,
  type SignContractInput,
  type UpdateContractInput,
} from '@opshub/shared';
import { DirectoryService } from '../common/directory.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { ENV, type Env } from '../config/env';
import { SendService } from '../inbox/send.service';
import { NotifyService } from '../notifications/notify.service';
import { ScopeService } from '../policy/scopes';
import { PrismaService } from '../prisma/prisma.service';
import type { IncomingFile } from '../projects/projects.service';
import { linesOf, scopeOf, timelineOf } from '../quotes/quotes.dto';
import { QuotesService } from '../quotes/quotes.service';
import { StorageService } from '../storage/storage.service';
import { buildContractPdf, signContractPdf } from './contract-pdf';
import { CONTRACT_INCLUDE, clausesOf, presentContract, presentSigning, type ContractRow } from './contracts.dto';

const asDate = (d: string) => new Date(`${d}T00:00:00Z`);
const hashOf = (secret: string) => createHash('sha256').update(secret).digest('hex');
const linkEnd = () => new Date(Date.now() + SIGN_LINK_DAYS * 86_400_000);
/** The same answer for a wrong, old, replaced or cancelled link, so it says nothing about any contract. */
const noLink = () => Errors.notFound('Signing link');
const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

@Injectable()
export class ContractsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly quotes: QuotesService,
    private readonly scopes: ScopeService,
    private readonly directory: DirectoryService,
    private readonly notify: NotifyService,
    private readonly storage: StorageService,
    private readonly sender: SendService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** The contract terms as Admin has them now. */
  private async standard(): Promise<QuoteSection[]> {
    const t = await this.prisma.quoteTemplate.findUnique({ where: { id: CONTRACT_TERMS_ID }, select: { sections: true } });
    return clausesOf(t?.sections);
  }

  /** What the viewer can do next: only those who see the prices act on a contract. */
  private can(v: AuthedViewer, r: ContractRow): ContractAction[] {
    if (!this.quotes.full(v, r.quotation)) return [];
    if (r.status === 'DRAFT') return ['EDIT', 'SEND', 'CANCEL'];
    if (r.status === 'SENT') return ['LINK', 'UPLOAD', 'REOPEN', 'CANCEL'];
    if (r.status === 'CANCELLED') return ['REOPEN'];
    // What the client signed online stays as it is.
    return [...(r.signedOnline ? [] : (['UPLOAD'] as const)), ...(scopesFor(v.roles, 'billing.create').length ? (['INVOICE'] as const) : [])];
  }

  private async require(v: AuthedViewer, scopes: Scope[], id: string): Promise<ContractRow> {
    const r = await this.prisma.contract.findFirst({ where: { id, quotation: await this.quotes.where(v, scopes) }, include: CONTRACT_INCLUDE });
    if (!r) throw Errors.notFound('Contract');
    return r;
  }

  private async requireFor(v: AuthedViewer, scopes: Scope[], id: string, action: ContractAction) {
    const r = await this.require(v, scopes, id);
    if (!this.quotes.full(v, r.quotation)) throw Errors.forbidden('Only Admin, the client PM or whoever made the quotation can change this contract');
    if (!this.can(v, r).includes(action)) throw Errors.invalidState(`This contract is ${CONTRACT_STATUS_LABELS[r.status].toLowerCase()}`);
    return r;
  }

  private names(rows: ContractRow[]) {
    return this.directory.names(rows.flatMap((r) => [r.quotation.createdById, r.sentById, r.signedUploadedById].filter((x): x is string => Boolean(x))));
  }

  async list(v: AuthedViewer, scopes: Scope[], q: ListContractsQuery) {
    const rows = await this.prisma.contract.findMany({
      where: { quotation: await this.quotes.where(v, scopes), clientId: q.clientId, status: q.status },
      include: CONTRACT_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    const [names, standard] = await Promise.all([this.names(rows), this.standard()]);
    return rows.map((r) => presentContract(r, { names, standard, contacts: [], invoices: [], can: this.can(v, r) }));
  }

  async detail(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.require(v, scopes, id);
    const can = this.can(v, r);
    const billing = scopesFor(v.roles, 'billing.read');
    const [names, standard, contacts, invoices] = await Promise.all([
      this.names([r]),
      this.standard(),
      can.includes('EDIT') ? this.prisma.contact.findMany({ where: { clientId: r.clientId, emailEnc: { not: null } }, select: { id: true, label: true }, orderBy: { role: 'asc' } }) : [],
      billing.length ? this.prisma.billingRequest.findMany({ where: { AND: [{ contractId: id }, this.scopes.billingWhere(v, billing)] }, select: { id: true, status: true }, orderBy: { createdAt: 'asc' } }) : [],
    ]);
    return presentContract(r, { names, standard, contacts, invoices, can });
  }

  async update(v: AuthedViewer, scopes: Scope[], id: string, input: UpdateContractInput) {
    const r = await this.requireFor(v, scopes, id, 'EDIT');
    if (input.contactId) await this.quotes.checkContact(r.clientId, input.contactId);
    const clauses = input.clauses?.map((s) => ({ title: maskBody(s.title), items: s.items.map(maskBody) }));
    const moved = await this.prisma.contract.updateMany({
      where: { id, status: 'DRAFT' },
      data: {
        contactId: input.contactId,
        startsOn: input.startsOn ? asDate(input.startsOn) : input.startsOn,
        months: input.months,
        clauses: input.clauses === null ? Prisma.DbNull : clauses,
      },
    });
    if (!moved.count) throw Errors.invalidState('This contract is already sent');
    return this.detail(v, scopes, id);
  }

  // ---- PDF and sending ----

  private fileName(r: ContractRow, signed = false) {
    return `${signed ? 'Signed contract' : 'Contract'} ${contractNumber(r.number)} - ${r.quotation.client.companyName.replace(/[^\w .-]+/g, '_').slice(0, 80)}.pdf`;
  }

  private async build(r: ContractRow, clauses: QuoteSection[], date: Date) {
    const q = r.quotation;
    return Buffer.from(
      await buildContractPdf({
        number: contractNumber(r.number),
        quotationNumber: quoteNumber(q.number),
        date,
        companyName: q.client.companyName,
        website: q.client.website,
        contactName: await this.quotes.contactName(r.contactId),
        currency: q.currency,
        items: q.items.map((i) => ({ name: i.name, description: i.description, unit: i.unit, price: i.price.toFixed(2), timeline: timelineOf(i.timeline), scope: scopeOf(i.scope) })),
        gstPercent: q.gstPercent?.toString() ?? null,
        subtotal: q.subtotal.toFixed(2),
        tax: q.tax.toFixed(2),
        total: q.total.toFixed(2),
        notes: q.notes,
        startsOn: r.startsOn,
        months: r.months,
        quotationTerms: linesOf(q.terms),
        clauses,
      }),
    );
  }

  /** The PDF carries prices and the contact's name, so it goes to the same people as the quotation's. */
  private async requirePdf(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.require(v, scopes, id);
    if (!this.quotes.full(v, r.quotation)) throw Errors.forbidden('Only Admin, the client PM or whoever made the quotation can open this PDF');
    return r;
  }

  /** A draft as it reads now; once sent, the exact file the client got. */
  async pdf(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.requirePdf(v, scopes, id);
    const buffer = r.sentFileKey ? await this.storage.read(r.sentFileKey) : await this.build(r, r.clauses === null ? await this.standard() : clausesOf(r.clauses), new Date());
    return { buffer, fileName: this.fileName(r) };
  }

  async signedPdf(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.requirePdf(v, scopes, id);
    if (!r.signedFileKey) throw Errors.notFound('Signed contract');
    return { buffer: await this.storage.read(r.signedFileKey), fileName: this.fileName(r, true) };
  }

  /** Emails the PDF, once, to the contact on the contract, from the shared mailbox. */
  async send(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.requireFor(v, scopes, id, 'SEND');
    if (!r.contactId) throw Errors.validation('contactId: pick who the contract goes to first');
    await this.quotes.checkContact(r.clientId, r.contactId);
    const clauses = r.clauses === null ? await this.standard() : clausesOf(r.clauses);
    if (!clauses.length) throw Errors.validation('clauses: add the contract terms first');
    const gaps = quoteGaps([
      ...clauses.flatMap((s) => [s.title, ...s.items]),
      ...linesOf(r.quotation.terms),
      ...r.quotation.items.flatMap((i) => {
        const s = scopeOf(i.scope);
        return s ? scopeTexts(s) : [];
      }),
    ]);
    if (gaps.length) throw Errors.validation(`Fill in ${gaps.slice(0, 5).join(', ')} before sending`);
    const now = new Date();
    const pdf = await this.build(r, clauses, now);
    const key = `contracts/${id}/${randomUUID()}.pdf`;
    await this.storage.put(key, pdf, 'application/pdf');
    const secret = randomBytes(32).toString('base64url');
    // Claim it first so two clicks never send twice; an edit since the PDF was made stops it too.
    const claimed = await this.prisma.contract.updateMany({
      where: { id, status: 'DRAFT', updatedAt: r.updatedAt },
      data: { status: 'SENT', sentAt: now, sentById: v.userId, sentFileKey: key, clauses, signTokenHash: hashOf(secret), signLinkExpiresAt: linkEnd() },
    });
    if (!claimed.count) throw Errors.invalidState('This contract was just changed or sent. Open it again.');
    try {
      const commId = await this.email(v, r, contractEmail(await this.mailFacts(r, secret)), [{ originalname: this.fileName(r), mimetype: 'application/pdf', size: pdf.length, buffer: pdf }]);
      await this.prisma.contract.update({ where: { id }, data: { communicationId: commId } });
    } catch (err) {
      await this.prisma.contract.update({ where: { id }, data: { status: 'DRAFT', sentAt: null, sentById: null, sentFileKey: null, signTokenHash: null, signLinkExpiresAt: null, clauses: r.clauses === null ? Prisma.DbNull : clauses } });
      throw err;
    }
    return this.detail(v, scopes, id);
  }

  private async mailFacts(r: ContractRow, secret: string) {
    return { number: contractNumber(r.number), contactName: await this.quotes.contactName(r.contactId), companyName: r.quotation.client.companyName, link: signingUrl(this.env.APP_URL, secret) };
  }

  /** From the shared mailbox to the contract's contact. */
  private email(v: AuthedViewer, r: ContractRow, mail: { subject: string; body: string }, files: IncomingFile[] = []) {
    return this.sender.deliver(
      v,
      scopesFor(v.roles, 'inbox.send'),
      { channel: 'EMAIL', mode: 'NEW', clientId: r.clientId, contactIds: [r.contactId!], ccContactIds: [], toSender: false, addresses: [], subject: mail.subject, body: mail.body, projectId: null, taskId: null },
      files,
      'contract',
    );
  }

  /** A fresh link for a sent contract: the old one ran out, got lost or went to the wrong hands. */
  async sendLink(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.requireFor(v, scopes, id, 'LINK');
    if (!r.contactId) throw Errors.invalidState('This contract has no contact. Change it and send it again.');
    const secret = randomBytes(32).toString('base64url');
    const signTokenHash = hashOf(secret);
    const claimed = await this.prisma.contract.updateMany({ where: { id, status: 'SENT', updatedAt: r.updatedAt }, data: { signTokenHash, signLinkExpiresAt: linkEnd() } });
    if (!claimed.count) throw Errors.invalidState('This contract was just changed. Open it again.');
    try {
      await this.email(v, r, signLinkEmail(await this.mailFacts(r, secret)));
    } catch (err) {
      // The client never got the new one, so the old one keeps working.
      await this.prisma.contract.updateMany({ where: { id, signTokenHash }, data: { signTokenHash: r.signTokenHash, signLinkExpiresAt: r.signLinkExpiresAt } });
      throw err;
    }
    return this.detail(v, scopes, id);
  }

  // ---- The client's side: no sign-in, only the secret from the link ----

  private async byLink(secret: string): Promise<ContractRow> {
    const r = await this.prisma.contract.findFirst({
      where: { signTokenHash: hashOf(secret), signLinkExpiresAt: { gt: new Date() }, status: { in: ['SENT', 'SIGNED'] } },
      include: CONTRACT_INCLUDE,
    });
    if (!r) throw noLink();
    return r;
  }

  async signingView(secret: string) {
    return presentSigning(await this.byLink(secret));
  }

  async signingPdf(secret: string) {
    const r = await this.byLink(secret);
    const signed = r.status === 'SIGNED';
    const key = signed ? r.signedFileKey : r.sentFileKey;
    if (!key) throw noLink();
    return { buffer: await this.storage.read(key), fileName: this.fileName(r, signed) };
  }

  /** Signs once: a second click, or a second person with the link, gets the contract as already signed. */
  async signOnline(input: SignContractInput) {
    const r = await this.byLink(input.token);
    if (r.status === 'SIGNED') return presentSigning(r);
    if (!r.sentFileKey) throw noLink();
    const now = new Date();
    const pdf = await signContractPdf(await this.storage.read(r.sentFileKey), {
      number: contractNumber(r.number),
      companyName: r.quotation.client.companyName,
      name: input.name,
      jobTitle: input.jobTitle || null,
      strokes: input.strokes,
      at: now,
    });
    const key = `contracts/${r.id}/signed-${randomUUID()}.pdf`;
    await this.storage.put(key, Buffer.from(pdf), 'application/pdf');
    const signed = await this.prisma.contract.updateMany({
      where: { id: r.id, status: 'SENT', signTokenHash: r.signTokenHash, sentFileKey: r.sentFileKey },
      data: { status: 'SIGNED', signedOnline: true, signedOn: asDate(istToday()), signedAt: now, signedFileKey: key, signLinkExpiresAt: linkEnd() },
    });
    if (signed.count) await this.tellSigned(r);
    return this.signingView(input.token);
  }

  private tellSigned(r: ContractRow, actorId?: string) {
    return this.notify.notify(
      [...new Set([r.quotation.createdById, r.quotation.client.pmId])],
      { kind: 'CONTRACT', title: `Contract signed: ${r.quotation.client.companyName}`, body: `${contractNumber(r.number)} is signed. Next: ask Accounts for the invoice.`, link: `/contracts/${r.id}` },
      actorId,
    );
  }

  // ---- Signing and closing ----

  /** The signed PDF the client sent back; uploading again replaces a wrong file. */
  async signed(v: AuthedViewer, scopes: Scope[], id: string, signedOn: string, file: IncomingFile | undefined) {
    const r = await this.requireFor(v, scopes, id, 'UPLOAD');
    if (!file?.buffer?.length) throw Errors.validation('file: attach the signed PDF');
    if (file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') throw Errors.validation('file: the signed contract must be a PDF');
    if (signedOn > istToday()) throw Errors.validation('signedOn: the date cannot be in the future');
    const key = `contracts/${id}/signed-${randomUUID()}.pdf`;
    await this.storage.put(key, file.buffer, 'application/pdf');
    const moved = await this.prisma.contract.updateMany({
      where: { id, status: r.status },
      data: { status: 'SIGNED', signedOn: asDate(signedOn), signedAt: new Date(), signedFileKey: key, signedUploadedById: v.userId, signTokenHash: null, signLinkExpiresAt: null },
    });
    if (!moved.count) throw Errors.invalidState('This contract was just changed. Open it again.');
    if (r.status === 'SENT') await this.tellSigned(r, v.userId);
    return this.detail(v, scopes, id);
  }

  /** Back to draft, to correct it and send it again. */
  async reopen(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.requireFor(v, scopes, id, 'REOPEN');
    // Terms that were the standard ones follow the standard ones again.
    const standard = JSON.stringify(clausesOf(r.clauses)) === JSON.stringify(await this.standard());
    const moved = await this.prisma.contract.updateMany({
      where: { id, status: r.status },
      data: { status: 'DRAFT', sentAt: null, sentById: null, sentFileKey: null, communicationId: null, signTokenHash: null, signLinkExpiresAt: null, cancelledAt: null, cancelReason: null, ...(standard ? { clauses: Prisma.DbNull } : {}) },
    });
    if (!moved.count) throw Errors.invalidState('This contract was just changed. Open it again.');
    return this.detail(v, scopes, id);
  }

  async cancel(v: AuthedViewer, scopes: Scope[], id: string, reason: string) {
    await this.requireFor(v, scopes, id, 'CANCEL');
    const moved = await this.prisma.contract.updateMany({ where: { id, status: { in: ['DRAFT', 'SENT'] } }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: maskBody(reason), signTokenHash: null, signLinkExpiresAt: null } });
    if (!moved.count) throw Errors.invalidState('This contract is already signed or cancelled');
    return this.detail(v, scopes, id);
  }
}
