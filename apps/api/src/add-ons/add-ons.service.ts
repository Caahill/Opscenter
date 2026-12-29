// Add-on requests (PRD 4.7, 28 Dec 2026): anyone on a project asks for more than the package gives; the
// people who get quotation reminders (Extra access quote.followup, or the Admins when nobody is ticked)
// are alerted and either turn it into a quotation or mark it not needed. The quotation's outcome is
// passed back to the person who asked (QuotesService calls quoteWon / quoteLost / quoteCancelled).
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@opshub/db';
import { maskBody, present, type Scope } from '@opshub/policy';
import { quoteNumber, type CreateAddOnInput, type ListAddOnsQuery } from '@opshub/shared';
import { DirectoryService } from '../common/directory.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { NotifyService } from '../notifications/notify.service';
import { ScopeService } from '../policy/scopes';
import { PrismaService } from '../prisma/prisma.service';
import { AddOnDto } from './add-ons.dtos';

const INCLUDE = {
  project: { select: { id: true, department: true, clientId: true, client: { select: { companyName: true } } } },
  quotation: { select: { number: true } },
} satisfies Prisma.AddOnRequestInclude;
type Row = Prisma.AddOnRequestGetPayload<{ include: typeof INCLUDE }>;

const plural = (n: number, item: string) => `${n} ${item}`;

@Injectable()
export class AddOnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly directory: DirectoryService,
    private readonly notify: NotifyService,
  ) {}

  /** People who handle add-ons: those Admin ticked "Gets quotation reminders", or the Admins when nobody is. */
  async handlerIds(): Promise<string[]> {
    const ticked = await this.prisma.user.findMany({ where: { active: true, extraAccess: { has: 'quote.followup' } }, select: { id: true } });
    if (ticked.length) return ticked.map((u) => u.id);
    return (await this.prisma.user.findMany({ where: { active: true, roles: { has: 'ADMIN' } }, select: { id: true } })).map((u) => u.id);
  }

  private async present(rows: Row[]) {
    const names = await this.directory.names(rows.map((r) => r.requestedById));
    return rows.map((r) =>
      present(AddOnDto, {
        id: r.id,
        projectId: r.projectId,
        clientId: r.project.clientId,
        clientName: r.project.client.companyName,
        department: r.project.department,
        item: r.item,
        quantity: r.quantity,
        reason: r.reason,
        status: r.status,
        requestedById: r.requestedById,
        requestedByName: names.get(r.requestedById) ?? null,
        quotationId: r.quotationId,
        quoteNumber: r.quotation ? quoteNumber(r.quotation.number) : null,
        closeNote: r.closeNote,
        closedAt: r.closedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      }),
    );
  }

  /** The project, if it is inside the viewer's scope for asking (404 otherwise, without saying it exists). */
  private async project(v: AuthedViewer, scopes: Scope[], projectId: string) {
    const p = await this.prisma.project.findFirst({
      where: { AND: [{ id: projectId }, await this.scopes.projectWhere(v, scopes)] },
      select: { id: true, department: true, client: { select: { companyName: true } } },
    });
    if (!p) throw Errors.notFound('Project');
    return p;
  }

  async forProject(v: AuthedViewer, scopes: Scope[], projectId: string) {
    await this.project(v, scopes, projectId);
    const rows = await this.prisma.addOnRequest.findMany({ where: { projectId }, include: INCLUDE, orderBy: { createdAt: 'desc' }, take: 100 });
    return this.present(rows);
  }

  async create(v: AuthedViewer, scopes: Scope[], projectId: string, parse: (raw: unknown) => CreateAddOnInput, raw: unknown) {
    const p = await this.project(v, scopes, projectId);
    const input = parse(raw);
    const row = await this.prisma.addOnRequest.create({
      data: { projectId, item: input.item, quantity: input.quantity, reason: maskBody(input.reason), requestedById: v.userId },
      include: INCLUDE,
    });
    await this.notify.notify(
      await this.handlerIds(),
      {
        kind: 'ADD_ON',
        title: `Add-on asked for: ${p.client.companyName} - ${plural(row.quantity, row.item)}`,
        body: `${v.name} asked: ${row.reason}`,
        link: '/quotes#add-ons',
        dedupeKey: `add-on:${row.id}`,
      },
      v.userId,
    );
    return (await this.present([row]))[0]!;
  }

  /** Every add-on request, for the people who handle them (addon.handle is ALL only). */
  async list(scopes: Scope[], q: ListAddOnsQuery) {
    if (!scopes.includes('ALL')) throw Errors.forbidden();
    const rows = await this.prisma.addOnRequest.findMany({
      where: q.status ? { status: q.status } : { status: { in: ['OPEN', 'QUOTED'] } },
      include: INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    return this.present(rows);
  }

  async detail(scopes: Scope[], id: string) {
    if (!scopes.includes('ALL')) throw Errors.forbidden();
    const row = await this.prisma.addOnRequest.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw Errors.notFound('Add-on request');
    return (await this.present([row]))[0]!;
  }

  async decline(v: AuthedViewer, scopes: Scope[], id: string, note: string | undefined) {
    if (!scopes.includes('ALL')) throw Errors.forbidden();
    const moved = await this.prisma.addOnRequest.updateMany({
      where: { id, status: 'OPEN' },
      data: { status: 'DECLINED', closeNote: note ? maskBody(note) : null, closedById: v.userId, closedAt: new Date() },
    });
    if (!moved.count) {
      if (!(await this.prisma.addOnRequest.findUnique({ where: { id }, select: { id: true } }))) throw Errors.notFound('Add-on request');
      throw Errors.invalidState('Only an open add-on request can be marked not needed');
    }
    const row = await this.prisma.addOnRequest.findUniqueOrThrow({ where: { id }, include: INCLUDE });
    await this.tellRequester(row, 'Add-on not needed', `${v.name} marked it not needed${row.closeNote ? `: ${row.closeNote}` : '.'}`, v.userId);
    return (await this.present([row]))[0]!;
  }

  // ---- Called by QuotesService ----

  /** Checks the add-on can be quoted for this client; returns its id for linking. */
  async checkQuotable(tx: Prisma.TransactionClient, id: string, clientId: string) {
    const row = await tx.addOnRequest.findUnique({ where: { id }, select: { status: true, project: { select: { clientId: true } } } });
    if (!row) throw Errors.notFound('Add-on request');
    if (row.project.clientId !== clientId) throw Errors.validation('addOnRequestId: this add-on is for another client');
    if (row.status !== 'OPEN') throw Errors.invalidState('This add-on request already has a quotation or is closed');
  }

  async linkQuote(tx: Prisma.TransactionClient, id: string, quotationId: string) {
    const moved = await tx.addOnRequest.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'QUOTED', quotationId } });
    if (!moved.count) throw Errors.invalidState('This add-on request already has a quotation or is closed');
  }

  async quoteWon(quotationId: string, actorId: string) {
    const row = await this.closeForQuote(quotationId, { status: 'WON', closedById: actorId, closedAt: new Date() });
    if (row) await this.tellRequester(row, 'Add-on approved, go ahead', `The client accepted ${quoteNumber(row.quotation!.number)}. You can start on it.`, actorId);
  }

  async quoteLost(quotationId: string, actorId: string, reason: string) {
    const row = await this.closeForQuote(quotationId, { status: 'DECLINED', closeNote: maskBody(reason), closedById: actorId, closedAt: new Date() });
    if (row) await this.tellRequester(row, 'Add-on not going ahead', `The client said no to ${quoteNumber(row.quotation!.number)}: ${row.closeNote ?? ''}`, actorId);
  }

  /** A cancelled quotation puts the request back in the open list so it can be quoted again. */
  async quoteCancelled(quotationId: string) {
    await this.prisma.addOnRequest.updateMany({ where: { quotationId, status: 'QUOTED' }, data: { status: 'OPEN', quotationId: null } });
  }

  private async closeForQuote(quotationId: string, data: Prisma.AddOnRequestUpdateManyMutationInput) {
    const moved = await this.prisma.addOnRequest.updateMany({ where: { quotationId, status: 'QUOTED' }, data });
    if (!moved.count) return null;
    return this.prisma.addOnRequest.findUnique({ where: { quotationId }, include: INCLUDE });
  }

  private async tellRequester(row: Row, what: string, body: string, actorId: string) {
    await this.notify.notify(
      [row.requestedById],
      {
        kind: 'ADD_ON',
        title: `${what}: ${row.project.client.companyName} - ${plural(row.quantity, row.item)}`,
        body,
        link: `/projects/${row.projectId}#add-ons`,
        dedupeKey: `add-on-result:${row.id}`,
      },
      actorId,
    );
  }
}
