// Quotations (PRD 4.6, 22 Dec 2026): Admin keeps the price list; Admin, PMs (their own clients) and the
// Pre-Sales team make a quotation for a lead or client, Ops Hub builds the PDF and emails it from the
// shared mailbox to the contact picked (by contact id). Replies are spotted in the client's email
// (markQuoteReplies), and the quote.followup job reminds the ticked people after 3 days with no reply.
import { Injectable } from '@nestjs/common';
import { Prisma } from '@opshub/db';
import { maskBody, scopesFor, type Scope } from '@opshub/policy';
import {
  COMMON_TERMS_ID,
  QUOTE_GST_PERCENT,
  QUOTE_VALID_DAYS,
  quoteEmail,
  quoteGaps,
  isServiceTemplate,
  quoteNumber,
  scopeTexts,
  type CreateLeadInput,
  type CreateQuoteInput,
  type ListQuotesQuery,
  type QuoteAction,
  type QuoteItemInput,
  type QuotePriceInput,
  type QuoteScope,
  type QuoteTemplateInput,
  type UpdateQuoteInput,
  type UpdateQuotePriceInput,
} from '@opshub/shared';
import { AddOnsService } from '../add-ons/add-ons.service';
import { ClientsService } from '../clients/clients.service';
import { DirectoryService } from '../common/directory.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { CryptoService } from '../crypto/crypto.service';
import { SendService } from '../inbox/send.service';
import { PrismaService } from '../prisma/prisma.service';
import { SalesTeamService } from '../sales-team/sales-team.service';
import { buildQuotePdf } from './quote-pdf';
import { QUOTE_INCLUDE, presentQuote, presentQuoteClient, presentQuotePrice, presentQuoteTemplate, linesOf, scopeOf, timelineOf, type QuoteRow } from './quotes.dto';

const OPEN_FOR_CLIENT = ['SENT', 'REPLIED'] as const;

/** YYYY-MM-DD in IST, `days` from now. */
function istDayPlus(days: number, now = new Date()): string {
  const ist = new Date(now.getTime() + 330 * 60_000 + days * 86_400_000);
  return ist.toISOString().slice(0, 10);
}

/** Subtotal of the item prices, GST on top, rounded to 2 places (Decimal, never float). */
export function quoteTotals(items: Array<Pick<QuoteItemInput, 'price'>>, gstPercent: string | null) {
  const subtotal = items.reduce((s, i) => s.plus(i.price), new Prisma.Decimal(0)).toDecimalPlaces(2);
  const tax = gstPercent ? subtotal.times(gstPercent).dividedBy(100).toDecimalPlaces(2) : new Prisma.Decimal(0);
  return { subtotal, tax, total: subtotal.plus(tax) };
}

/** Scope wording as stored: free text goes through maskBody, like notes. */
function maskScope(s: QuoteScope): QuoteScope {
  const all = (xs: string[]) => xs.map(maskBody);
  return {
    plan: s.plan,
    included: s.included.map((r) => ({ label: maskBody(r.label), value: maskBody(r.value) })),
    sections: s.sections.map((x) => ({ title: maskBody(x.title), items: all(x.items) })),
    clientNeeds: all(s.clientNeeds),
    terms: all(s.terms),
  };
}

@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly directory: DirectoryService,
    private readonly crypto: CryptoService,
    private readonly sender: SendService,
    private readonly clients: ClientsService,
    private readonly addOns: AddOnsService,
    private readonly sales: SalesTeamService,
  ) {}

  // ---- Price list ----

  async prices(v: AuthedViewer) {
    const admin = scopesFor(v.roles, 'quote.prices', undefined, v.extraAccess).length > 0;
    const rows = await this.prisma.quotePrice.findMany({ where: admin ? {} : { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    return rows.map(presentQuotePrice);
  }

  /** A price row may point at a template and one of its plans. */
  private async checkTemplate(templateId: string | null | undefined, plan: string | null | undefined) {
    if (!templateId) {
      if (plan) throw Errors.validation('plan: pick a template first');
      return;
    }
    const t = !isServiceTemplate(templateId) ? null : await this.prisma.quoteTemplate.findUnique({ where: { id: templateId }, select: { plans: true } });
    if (!t) throw Errors.validation('templateId: pick a template from the list');
    if (plan && !linesOf(t.plans).includes(plan)) throw Errors.validation('plan: pick one of the plans in this template');
  }

  async createPrice(input: QuotePriceInput) {
    await this.checkTemplate(input.templateId, input.plan);
    const last = await this.prisma.quotePrice.aggregate({ _max: { sortOrder: true } });
    const row = await this.prisma.quotePrice.create({
      data: {
        group: input.group,
        name: input.name,
        description: input.description ?? null,
        unit: input.unit,
        price: input.price ?? null,
        currency: input.currency,
        timeline: input.timeline,
        templateId: input.templateId ?? null,
        plan: input.plan ?? null,
        active: input.active ?? true,
        sortOrder: input.sortOrder ?? (last._max.sortOrder ?? 0) + 10,
      },
    });
    return presentQuotePrice(row);
  }

  async updatePrice(id: string, input: UpdateQuotePriceInput) {
    const found = await this.prisma.quotePrice.findUnique({ where: { id }, select: { templateId: true, plan: true } });
    if (!found) throw Errors.notFound('Price');
    if (input.templateId !== undefined || input.plan !== undefined) {
      await this.checkTemplate(input.templateId === undefined ? found.templateId : input.templateId, input.plan === undefined ? found.plan : input.plan);
    }
    const row = await this.prisma.quotePrice.update({
      where: { id },
      data: {
        group: input.group,
        name: input.name,
        description: input.description,
        unit: input.unit,
        price: input.price,
        currency: input.currency,
        timeline: input.timeline,
        templateId: input.templateId,
        plan: input.plan,
        active: input.active,
        sortOrder: input.sortOrder,
      },
    });
    return presentQuotePrice(row);
  }

  // ---- Templates per service ----

  async templates(v: AuthedViewer) {
    const admin = scopesFor(v.roles, 'quote.prices', undefined, v.extraAccess).length > 0;
    const rows = await this.prisma.quoteTemplate.findMany({ where: admin ? {} : { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    return rows.map(presentQuoteTemplate);
  }

  /** Every row needs one value per plan (one value when there are no plans). */
  private checkRows(input: QuoteTemplateInput) {
    const want = Math.max(1, input.plans.length);
    const bad = input.rows.find((r) => r.values.length !== want);
    if (bad) throw Errors.validation(`rows: "${bad.label}" needs ${want} value${want === 1 ? '' : 's'}`);
    if (new Set(input.plans).size !== input.plans.length) throw Errors.validation('plans: each plan needs its own name');
  }

  async createTemplate(input: QuoteTemplateInput) {
    this.checkRows(input);
    const last = await this.prisma.quoteTemplate.aggregate({ _max: { sortOrder: true } });
    const row = await this.prisma.quoteTemplate.create({ data: { ...input, active: input.active ?? true, sortOrder: input.sortOrder ?? (last._max.sortOrder ?? 0) + 10 } });
    return presentQuoteTemplate(row);
  }

  async updateTemplate(id: string, input: QuoteTemplateInput) {
    const found = await this.prisma.quoteTemplate.findUnique({ where: { id }, select: { id: true } });
    if (!found) throw Errors.notFound('Template');
    this.checkRows(input);
    // A plan still used by the price list cannot disappear under it.
    const used = await this.prisma.quotePrice.findFirst({ where: { templateId: id, plan: { not: null, notIn: input.plans } }, select: { name: true, plan: true } });
    if (used) throw Errors.validation(`plans: "${used.plan}" is used by "${used.name}" in the price list. Change it there first.`);
    return presentQuoteTemplate(await this.prisma.quoteTemplate.update({ where: { id }, data: input }));
  }

  /** The terms printed on every quotation, as Admin has them now. */
  private async commonTerms(): Promise<string[]> {
    const t = await this.prisma.quoteTemplate.findUnique({ where: { id: COMMON_TERMS_ID }, select: { terms: true } });
    return linesOf(t?.terms);
  }

  // ---- Leads ----

  /** A lead with its contact; returns the ids the quotation form needs. */
  async createLead(v: AuthedViewer, scopes: Scope[], input: CreateLeadInput) {
    const { client, contactId } = await this.clients.createLead(v, scopes, input);
    const [row] = await this.clientRows(v, scopes, client.id);
    return presentQuoteClient(row!, contactId);
  }

  // ---- Who sees what ----

  /** Leads by sales level (PRD 4.8): an executive's own, a Team Leader's team, all for management. */
  private async salesLeads(v: AuthedViewer): Promise<Prisma.ClientWhereInput | 'ALL'> {
    const reach = await this.sales.reachOf(v.userId);
    if (reach.all) return 'ALL';
    return { OR: [{ salesOwnerId: { in: reach.userIds } }, { quotations: { some: { createdById: { in: reach.userIds } } } }, ...(reach.unowned ? [{ salesOwnerId: null, status: 'LEAD' as const }] : [])] };
  }

  /** Quotations the viewer may see, in SQL: all (Admin, management, reminder holders), by sales level, or their own clients and their own. */
  async where(v: AuthedViewer, scopes: Scope[]): Promise<Prisma.QuotationWhereInput> {
    if (scopes.includes('ALL')) return {};
    const or: Prisma.QuotationWhereInput[] = [];
    if (scopes.includes('SALES_TEAM')) {
      const reach = await this.sales.reachOf(v.userId);
      if (reach.all) return {};
      or.push({ createdById: { in: reach.userIds } }, { client: { salesOwnerId: { in: reach.userIds } } });
      if (reach.unowned) or.push({ client: { salesOwnerId: null, status: 'LEAD' } });
    }
    if (scopes.includes('OWN_CLIENTS')) or.push({ client: { pmId: v.userId } }, { createdById: v.userId });
    return or.length ? { OR: or } : { id: '__none__' };
  }

  /** Clients a quotation can be made for, never inactive ones: any (Admin), the PM's own, or for Pre-Sales every client plus the leads their level reaches. */
  private async clientWhere(v: AuthedViewer, scopes: Scope[]): Promise<Prisma.ClientWhereInput> {
    const base: Prisma.ClientWhereInput = { status: { not: 'CHURNED' } };
    if (scopes.includes('ALL')) return base;
    const or: Prisma.ClientWhereInput[] = [];
    if (scopes.includes('SALES_TEAM')) {
      const leads = await this.salesLeads(v);
      if (leads === 'ALL') return base;
      or.push({ status: { not: 'LEAD' } }, leads);
    }
    if (scopes.includes('OWN_CLIENTS')) or.push({ pmId: v.userId });
    return or.length ? { AND: [base, { OR: or }] } : { id: '__none__' };
  }

  /** Clients and leads to pick from, with their contacts that have an email (labels only). */
  async clientOptions(v: AuthedViewer, scopes: Scope[]) {
    return (await this.clientRows(v, scopes)).map((c) => presentQuoteClient(c));
  }

  private async clientRows(v: AuthedViewer, scopes: Scope[], onlyId?: string) {
    const rows = await this.prisma.client.findMany({
      where: { AND: [await this.clientWhere(v, scopes), onlyId ? { id: onlyId } : {}] },
      select: { id: true, companyName: true, status: true, market: true, contacts: { where: { emailEnc: { not: null } }, select: { id: true, label: true }, orderBy: { role: 'asc' } } },
      orderBy: [{ status: 'desc' }, { companyName: 'asc' }],
      take: 2000,
    });
    return rows.map((c) => ({ id: c.id, companyName: c.companyName, isLead: c.status === 'LEAD', market: c.market, contacts: c.contacts }));
  }

  /** Admin, the client's PM, or whoever made it: sees prices and the PDF, edits and sends. */
  full(v: AuthedViewer, r: { createdById: string; client: { pmId: string } }) {
    return v.roles.includes('ADMIN') || r.client.pmId === v.userId || r.createdById === v.userId;
  }

  /** What the viewer can do next; the routes still check quote.create. */
  private can(v: AuthedViewer, r: QuoteRow): QuoteAction[] {
    if (!this.full(v, r)) return [];
    if (r.status === 'DRAFT') return ['EDIT', 'SEND', 'CANCEL'];
    if (r.status === 'SENT' || r.status === 'REPLIED') return ['WON', 'LOST', 'CANCEL'];
    if (r.status === 'WON' && !r.contract) return ['CONTRACT'];
    return [];
  }

  private async present(v: AuthedViewer, rows: QuoteRow[]) {
    const names = await this.directory.names(rows.flatMap((r) => [r.createdById, r.sentById].filter((x): x is string => Boolean(x))));
    return rows.map((r) => presentQuote(r, names, this.can(v, r)));
  }

  private async require(v: AuthedViewer, scopes: Scope[], id: string): Promise<QuoteRow> {
    const r = await this.prisma.quotation.findFirst({ where: { AND: [{ id }, await this.where(v, scopes)] }, include: QUOTE_INCLUDE });
    if (!r) throw Errors.notFound('Quotation');
    return r;
  }

  async list(v: AuthedViewer, scopes: Scope[], q: ListQuotesQuery) {
    const rows = await this.prisma.quotation.findMany({
      where: { AND: [await this.where(v, scopes), q.clientId ? { clientId: q.clientId } : {}, q.status ? { status: q.status } : {}] },
      include: QUOTE_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    return this.present(v, rows);
  }

  async detail(v: AuthedViewer, scopes: Scope[], id: string) {
    return (await this.present(v, [await this.require(v, scopes, id)]))[0]!;
  }

  // ---- Making and editing ----

  async checkContact(clientId: string, contactId: string | null | undefined) {
    if (!contactId) return null;
    const contact = await this.prisma.contact.findFirst({ where: { id: contactId, clientId }, select: { id: true, emailEnc: true } });
    if (!contact) throw Errors.validation("contactId: pick one of this client's contacts");
    if (!contact.emailEnc) throw Errors.validation('contactId: this contact has no email. Add one first.');
    return contact.id;
  }

  private itemRows(items: QuoteItemInput[]) {
    return items.map((i, n) => ({
      sortOrder: n,
      priceId: i.priceId ?? null,
      name: i.name,
      description: i.description ?? null,
      unit: i.unit,
      price: i.price,
      timeline: i.timeline,
      scope: i.scope ? maskScope(i.scope) : Prisma.DbNull,
    }));
  }

  async create(v: AuthedViewer, scopes: Scope[], input: CreateQuoteInput) {
    const client = await this.prisma.client.findFirst({ where: { AND: [{ id: input.clientId }, await this.clientWhere(v, scopes)] }, select: { id: true, market: true } });
    if (!client) throw Errors.notFound('Client');
    const contactId = await this.checkContact(client.id, input.contactId);
    const gstPercent = (input.gst ?? client.market === 'IN') ? QUOTE_GST_PERCENT : null;
    const totals = quoteTotals(input.items, gstPercent);
    const r = await this.prisma.$transaction(async (tx) => {
      // An add-on request (PRD 4.7) is checked and linked in the same transaction, so it is quoted once.
      if (input.addOnRequestId) await this.addOns.checkQuotable(tx, input.addOnRequestId, client.id);
      const created = await tx.quotation.create({
        data: {
          clientId: client.id,
          contactId,
          currency: input.currency,
          notes: input.notes ? maskBody(input.notes) : null,
          validUntil: new Date(`${input.validUntil ?? istDayPlus(QUOTE_VALID_DAYS)}T00:00:00Z`),
          gstPercent,
          ...totals,
          createdById: v.userId,
          items: { create: this.itemRows(input.items) },
        },
      });
      if (input.addOnRequestId) await this.addOns.linkQuote(tx, input.addOnRequestId, created.id);
      return created;
    });
    return this.detail(v, scopes, r.id);
  }

  private async requireEditable(v: AuthedViewer, scopes: Scope[], id: string, action: QuoteAction) {
    const r = await this.require(v, scopes, id);
    if (!this.full(v, r)) throw Errors.forbidden('Only Admin, the client PM or whoever made this quotation can change it');
    if (!this.can(v, r).includes(action)) throw Errors.invalidState(`This quotation is ${r.status.toLowerCase()}`);
    return r;
  }

  async update(v: AuthedViewer, scopes: Scope[], id: string, input: UpdateQuoteInput) {
    const r = await this.requireEditable(v, scopes, id, 'EDIT');
    const contactId = input.contactId === undefined ? undefined : await this.checkContact(r.clientId, input.contactId);
    const gstPercent = input.gst === undefined ? (r.gstPercent?.toString() ?? null) : input.gst ? QUOTE_GST_PERCENT : null;
    const items = input.items ?? r.items.map((i) => ({ price: i.price.toString() }));
    const totals = quoteTotals(items, gstPercent);
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.quotation.updateMany({
        where: { id, status: 'DRAFT' },
        data: {
          contactId,
          currency: input.currency,
          notes: input.notes === undefined ? undefined : input.notes ? maskBody(input.notes) : null,
          validUntil: input.validUntil ? new Date(`${input.validUntil}T00:00:00Z`) : undefined,
          gstPercent,
          ...totals,
        },
      });
      if (!moved.count) throw Errors.invalidState('This quotation is already sent');
      if (input.items) {
        await tx.quotationItem.deleteMany({ where: { quotationId: id } });
        await tx.quotationItem.createMany({ data: this.itemRows(input.items).map((i) => ({ ...i, quotationId: id })) });
      }
    });
    return this.detail(v, scopes, id);
  }

  // ---- PDF and sending ----

  async contactName(contactId: string | null): Promise<string | null> {
    if (!contactId) return null;
    const c = await this.prisma.contact.findUnique({ where: { id: contactId }, select: { id: true, nameEnc: true, keyId: true } });
    if (!c) return null;
    return this.crypto.decrypt({ ciphertext: c.nameEnc, keyId: c.keyId }, `contact:${c.id}`);
  }

  private async pdfFor(r: QuoteRow) {
    const preparedBy = (await this.directory.names([r.sentById ?? r.createdById])).get(r.sentById ?? r.createdById) ?? null;
    const buf = await buildQuotePdf({
      number: quoteNumber(r.number),
      date: r.sentAt ?? r.createdAt,
      validUntil: r.validUntil,
      companyName: r.client.companyName,
      website: r.client.website,
      contactName: await this.contactName(r.contactId),
      currency: r.currency,
      items: r.items.map((i) => ({ name: i.name, description: i.description, unit: i.unit, price: i.price.toFixed(2), timeline: timelineOf(i.timeline), scope: scopeOf(i.scope) })),
      gstPercent: r.gstPercent?.toString() ?? null,
      subtotal: r.subtotal.toFixed(2),
      tax: r.tax.toFixed(2),
      total: r.total.toFixed(2),
      notes: r.notes,
      // A draft follows Admin's common terms; once sent it keeps the ones it was sent with.
      commonTerms: r.status === 'DRAFT' ? await this.commonTerms() : r.terms === null ? null : linesOf(r.terms),
      preparedBy,
    });
    const fileName = `Quotation ${quoteNumber(r.number)} - ${r.client.companyName.replace(/[^\w .-]+/g, '_').slice(0, 80)}.pdf`;
    return { buffer: Buffer.from(buf), fileName };
  }

  /** The PDF, for Admin, the client's PM and whoever made it (it carries prices and the contact's name). */
  async pdf(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.require(v, scopes, id);
    if (!this.full(v, r)) throw Errors.forbidden('Only Admin, the client PM or whoever made this quotation can open the PDF');
    return this.pdfFor(r);
  }

  /** Emails the PDF, once, to the contact on the quotation, from the shared mailbox. */
  async send(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.requireEditable(v, scopes, id, 'SEND');
    if (!r.contactId) throw Errors.validation('contactId: pick who the quotation goes to first');
    await this.checkContact(r.clientId, r.contactId);
    const terms = await this.commonTerms();
    const gaps = quoteGaps([...r.items.flatMap((i) => scopeTexts(scopeOf(i.scope) ?? { plan: null, included: [], sections: [], clientNeeds: [], terms: [] })), ...terms]);
    if (gaps.length) throw Errors.validation(`Fill in ${gaps.slice(0, 5).join(', ')} before sending`);
    // Claim it first so two clicks never send twice.
    const sentAt = new Date();
    const claimed = await this.prisma.quotation.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'SENT', sentAt, sentById: v.userId, terms } });
    if (!claimed.count) throw Errors.invalidState('This quotation was already sent');
    try {
      const pdf = await this.pdfFor({ ...r, status: 'SENT', sentAt, sentById: v.userId, terms });
      const mail = quoteEmail({ number: quoteNumber(r.number), contactName: await this.contactName(r.contactId), companyName: r.client.companyName });
      const commId = await this.sender.deliver(
        v,
        scopesFor(v.roles, 'inbox.send'),
        { channel: 'EMAIL', mode: 'NEW', clientId: r.clientId, contactIds: [r.contactId], ccContactIds: [], toSender: false, addresses: [], subject: mail.subject, body: mail.body, projectId: null, taskId: null },
        [{ originalname: pdf.fileName, mimetype: 'application/pdf', size: pdf.buffer.length, buffer: pdf.buffer }],
        'quotation',
      );
      await this.prisma.quotation.update({ where: { id }, data: { communicationId: commId } });
    } catch (err) {
      await this.prisma.quotation.update({ where: { id }, data: { status: 'DRAFT', sentAt: null, sentById: null, terms: Prisma.DbNull } });
      throw err;
    }
    return this.detail(v, scopes, id);
  }

  // ---- Closing ----

  async won(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.requireEditable(v, scopes, id, 'WON');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.quotation.updateMany({ where: { id, status: { in: [...OPEN_FOR_CLIENT] } }, data: { status: 'WON', closedAt: now } });
      if (!moved.count) throw Errors.invalidState('This quotation is already closed');
      // The contract starts as a draft for the same contact (PRD 4.9).
      await tx.contract.create({ data: { quotationId: id, clientId: r.clientId, contactId: r.contactId } });
      // A won lead becomes a client.
      await tx.client.updateMany({ where: { id: r.clientId, status: 'LEAD' }, data: { status: 'ACTIVE' } });
    });
    await this.addOns.quoteWon(id, v.userId);
    return this.detail(v, scopes, id);
  }

  /** A quotation won before contracts existed gets its contract now. */
  async makeContract(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.requireEditable(v, scopes, id, 'CONTRACT');
    await this.prisma.contract.createMany({ data: [{ quotationId: id, clientId: r.clientId, contactId: r.contactId }], skipDuplicates: true });
    return this.detail(v, scopes, id);
  }

  async lost(v: AuthedViewer, scopes: Scope[], id: string, reason: string) {
    await this.requireEditable(v, scopes, id, 'LOST');
    const moved = await this.prisma.quotation.updateMany({ where: { id, status: { in: [...OPEN_FOR_CLIENT] } }, data: { status: 'LOST', closedAt: new Date(), lostReason: maskBody(reason) } });
    if (!moved.count) throw Errors.invalidState('This quotation is already closed');
    await this.addOns.quoteLost(id, v.userId, reason);
    return this.detail(v, scopes, id);
  }

  async cancel(v: AuthedViewer, scopes: Scope[], id: string) {
    await this.requireEditable(v, scopes, id, 'CANCEL');
    const moved = await this.prisma.quotation.updateMany({ where: { id, status: { in: ['DRAFT', ...OPEN_FOR_CLIENT] } }, data: { status: 'CANCELLED', closedAt: new Date() } });
    if (!moved.count) throw Errors.invalidState('This quotation is already closed');
    await this.addOns.quoteCancelled(id);
    return this.detail(v, scopes, id);
  }
}
