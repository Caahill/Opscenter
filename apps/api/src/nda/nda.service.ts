// NDA requests (21 Dec 2026): the client's PM or Admin asks for an NDA for one client contact; the
// NDA maker (Extra access "Makes NDAs", or Admin) uploads the PDF; whoever asked (or Admin) approves
// it, and only then is it emailed with the PDF to that contact. Same shape as invoice approval (PRD 4.4).
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@opshub/db';
import { maskBody, scopesFor, type Scope } from '@opshub/policy';
import type { CreateNdaInput, ListNdasQuery, NdaAction } from '@opshub/shared';
import { DirectoryService } from '../common/directory.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { SendService } from '../inbox/send.service';
import { NotifyService } from '../notifications/notify.service';
import { ScopeService } from '../policy/scopes';
import { PrismaService } from '../prisma/prisma.service';
import type { IncomingFile } from '../projects/projects.service';
import { StorageService } from '../storage/storage.service';
import { NDA_INCLUDE, presentNda, type NdaRow } from './nda.dto';

@Injectable()
export class NdaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly directory: DirectoryService,
    private readonly notify: NotifyService,
    private readonly storage: StorageService,
    private readonly sender: SendService,
  ) {}

  /** Rows the viewer may see, in SQL: all (Admin, NDA makers), or their own clients and own requests. */
  private where(v: AuthedViewer, scopes: Scope[]): Prisma.NdaRequestWhereInput {
    if (scopes.includes('ALL')) return {};
    if (scopes.includes('OWN_CLIENTS')) return { OR: [{ client: { pmId: v.userId } }, { requestedById: v.userId }] };
    return { id: '__none__' };
  }

  private maker(v: AuthedViewer) {
    return scopesFor(v.roles, 'nda.make', undefined, v.extraAccess).length > 0;
  }

  private approver(v: AuthedViewer, r: NdaRow) {
    return r.requestedById === v.userId || v.roles.includes('ADMIN');
  }

  private can(v: AuthedViewer, r: NdaRow): NdaAction[] {
    const out: NdaAction[] = [];
    if (this.maker(v) && (r.status === 'REQUESTED' || r.status === 'AWAITING_APPROVAL')) out.push('UPLOAD');
    if (this.approver(v, r) && r.status === 'AWAITING_APPROVAL') out.push('APPROVE', 'CHANGES');
    if (this.approver(v, r) && (r.status === 'REQUESTED' || r.status === 'AWAITING_APPROVAL')) out.push('CANCEL');
    return out;
  }

  private async present(v: AuthedViewer, rows: NdaRow[]) {
    const names = await this.directory.names(rows.flatMap((r) => [r.requestedById, r.uploadedById, r.approvedById].filter((x): x is string => Boolean(x))));
    return rows.map((r) => presentNda(r, names, this.can(v, r)));
  }

  private async require(v: AuthedViewer, scopes: Scope[], id: string): Promise<NdaRow> {
    const r = await this.prisma.ndaRequest.findFirst({ where: { AND: [{ id }, this.where(v, scopes)] }, include: NDA_INCLUDE });
    if (!r) throw Errors.notFound('NDA request');
    return r;
  }

  async list(v: AuthedViewer, scopes: Scope[], q: ListNdasQuery) {
    const rows = await this.prisma.ndaRequest.findMany({
      where: { AND: [this.where(v, scopes), q.clientId ? { clientId: q.clientId } : {}, q.status ? { status: q.status } : {}] },
      include: NDA_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    return this.present(v, rows);
  }

  async detail(v: AuthedViewer, scopes: Scope[], id: string) {
    return (await this.present(v, [await this.require(v, scopes, id)]))[0]!;
  }

  /** People who make NDAs: those Admin ticked "Makes NDAs", or Admin when nobody is. */
  private async makerIds(): Promise<string[]> {
    const ticked = await this.prisma.user.findMany({ where: { active: true, extraAccess: { has: 'nda.make' } }, select: { id: true } });
    if (ticked.length) return ticked.map((u) => u.id);
    return (await this.prisma.user.findMany({ where: { active: true, roles: { has: 'ADMIN' } }, select: { id: true } })).map((u) => u.id);
  }

  async create(v: AuthedViewer, scopes: Scope[], clientId: string, input: CreateNdaInput) {
    const client = await this.scopes.requireClient(v, scopes, clientId);
    const contact = await this.prisma.contact.findFirst({ where: { id: input.contactId, clientId: client.id }, select: { id: true, emailEnc: true } });
    if (!contact) throw Errors.validation("contactId: pick one of this client's contacts");
    if (!contact.emailEnc) throw Errors.validation('contactId: this contact has no email. Add one first.');
    const r = await this.prisma.ndaRequest.create({
      data: { clientId: client.id, contactId: contact.id, note: input.note ? maskBody(input.note) : null, requestedById: v.userId },
      include: NDA_INCLUDE,
    });
    const who = (await this.directory.names([v.userId])).get(v.userId) ?? 'Someone';
    await this.notify.notify(await this.makerIds(), { kind: 'NDA', title: `NDA needed: ${client.companyName}`, body: `${who} asked for an NDA. Make it and upload the PDF.`, link: `/ndas/${r.id}` }, v.userId);
    return this.detail(v, scopesFor(v.roles, 'nda.read', undefined, v.extraAccess), r.id);
  }

  /** The NDA maker uploads the PDF (or a corrected one); whoever asked is asked to approve it. */
  async upload(v: AuthedViewer, scopes: Scope[], id: string, file: IncomingFile | undefined) {
    const r = await this.require(v, scopes, id);
    if (!this.maker(v)) throw Errors.forbidden('Only the person who makes NDAs uploads them');
    if (r.status !== 'REQUESTED' && r.status !== 'AWAITING_APPROVAL') throw Errors.invalidState('This NDA is already sent or cancelled');
    if (!file?.buffer?.length) throw Errors.validation('file: attach the NDA PDF');
    if (file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') throw Errors.validation('file: the NDA must be a PDF');
    const key = `ndas/${id}/${randomUUID()}.pdf`;
    await this.storage.put(key, file.buffer, 'application/pdf');
    const fileName = `NDA - ${r.client.companyName.replace(/[^\w .-]+/g, '_').slice(0, 80)}.pdf`;
    const moved = await this.prisma.ndaRequest.updateMany({
      where: { id, status: { in: ['REQUESTED', 'AWAITING_APPROVAL'] } },
      data: { status: 'AWAITING_APPROVAL', fileKey: key, fileName, uploadedById: v.userId, uploadedAt: new Date() },
    });
    if (!moved.count) throw Errors.invalidState('This NDA is already sent or cancelled');
    await this.notify.notify(
      [r.requestedById],
      { kind: 'NDA', title: `NDA ready for your approval: ${r.client.companyName}`, body: 'Check it and approve, and it is emailed to the client.', link: `/ndas/${id}` },
      v.userId,
    );
    return this.detail(v, scopes, id);
  }

  async file(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.require(v, scopes, id);
    if (!r.fileKey) throw Errors.notFound('NDA file');
    return this.storage.download(r.fileKey, r.fileName ?? 'NDA.pdf');
  }

  /** Whoever asked (or Admin) approves: the NDA is emailed, once, to the contact picked on the request. */
  async approve(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.require(v, scopes, id);
    if (!this.approver(v, r)) throw Errors.forbidden('Only the person who asked for this NDA approves it');
    if (r.status !== 'AWAITING_APPROVAL' || !r.fileKey) throw Errors.invalidState('There is no NDA waiting for approval');
    // Claim it first so two clicks never send twice.
    const claimed = await this.prisma.ndaRequest.updateMany({ where: { id, status: 'AWAITING_APPROVAL', approvedAt: null }, data: { approvedAt: new Date(), approvedById: v.userId } });
    if (!claimed.count) throw Errors.invalidState('This NDA was already approved');
    try {
      const pdf = await this.storage.read(r.fileKey);
      const fileName = r.fileName ?? 'NDA.pdf';
      const commId = await this.sender.deliver(
        v,
        scopesFor(v.roles, 'inbox.send'),
        {
          channel: 'EMAIL',
          mode: 'NEW',
          clientId: r.clientId,
          contactIds: [r.contactId],
          ccContactIds: [],
          toSender: false,
          addresses: [],
          subject: 'Non-Disclosure Agreement from SySpree Digital',
          body: 'Hello,\n\nPlease find attached our Non-Disclosure Agreement. Kindly review and sign it, and send it back to us.\n\nIf you have any questions, just reply to this email.\n\nThanks,\nSySpree Digital',
          projectId: null,
          taskId: null,
        },
        [{ originalname: fileName, mimetype: 'application/pdf', size: pdf.length, buffer: pdf }],
      );
      await this.prisma.ndaRequest.update({ where: { id }, data: { status: 'SENT', sentAt: new Date(), communicationId: commId } });
    } catch (err) {
      await this.prisma.ndaRequest.update({ where: { id }, data: { approvedAt: null, approvedById: null } });
      throw err;
    }
    const who = (await this.directory.names([v.userId])).get(v.userId) ?? 'The requester';
    await this.notify.notify(
      [r.uploadedById],
      { kind: 'NDA', title: `NDA sent: ${r.client.companyName}`, body: `${who} approved it and it was emailed to the client.`, link: `/ndas/${id}` },
      v.userId,
    );
    return this.detail(v, scopes, id);
  }

  /** Whoever asked sends it back to the NDA maker with what to change. */
  async changes(v: AuthedViewer, scopes: Scope[], id: string, note: string) {
    const r = await this.require(v, scopes, id);
    if (!this.approver(v, r)) throw Errors.forbidden('Only the person who asked for this NDA sends it back');
    const moved = await this.prisma.ndaRequest.updateMany({ where: { id, status: 'AWAITING_APPROVAL' }, data: { status: 'REQUESTED', changeNote: maskBody(note) } });
    if (!moved.count) throw Errors.invalidState('There is no NDA waiting for approval');
    await this.notify.notify(
      [r.uploadedById ?? null, ...(r.uploadedById ? [] : await this.makerIds())],
      { kind: 'NDA', title: `NDA needs changes: ${r.client.companyName}`, body: maskBody(note), link: `/ndas/${id}` },
      v.userId,
    );
    return this.detail(v, scopes, id);
  }

  async cancel(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.require(v, scopes, id);
    if (!this.approver(v, r)) throw Errors.forbidden('Only the person who asked for this NDA cancels it');
    const moved = await this.prisma.ndaRequest.updateMany({ where: { id, status: { in: ['REQUESTED', 'AWAITING_APPROVAL'] } }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
    if (!moved.count) throw Errors.invalidState('This NDA is already sent or cancelled');
    return this.detail(v, scopes, id);
  }
}
