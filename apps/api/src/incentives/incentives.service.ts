// Sales incentives (PRD 4.10): Admin sets a % per service. An invoice request for a sale is credited to its
// sales person with the % of that day; it is ready to pay out once the client has paid, and Accounts marks
// it paid out. Ops Hub only keeps the record, it moves no money.
import { Injectable } from '@nestjs/common';
import { Prisma } from '@opshub/db';
import { present, type Scope } from '@opshub/policy';
import {
  INCENTIVE_DEPARTMENTS,
  type Department,
  type ListIncentivesQuery,
  type PayOutIncentivesInput,
  type SetIncentiveInput,
  type SetIncentiveRateInput,
} from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { AckDto } from '../policy/dtos';
import { PrismaService } from '../prisma/prisma.service';
import { SalesTeamService } from '../sales-team/sales-team.service';
import { INCENTIVE_INCLUDE, IncentiveTotalDto, IncentivesDto, incentiveAmount, presentIncentive, presentRate, seesAll, stateOf } from './incentives.dto';

type Tx = Prisma.TransactionClient;
const LIVE: Prisma.IncentiveWhereInput = { billingRequest: { status: { not: 'CANCELLED' } } };

@Injectable()
export class IncentivesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesTeamService,
    private readonly audit: AuditService,
  ) {}

  // ---- Rates (Admin) ----

  async rates() {
    const rows = new Map((await this.prisma.incentiveRate.findMany()).map((r) => [r.department, r.percent]));
    return INCENTIVE_DEPARTMENTS.map((d) => presentRate(d, rows.get(d) ?? null));
  }

  /** For invoice requests from now on; ones still without a % get it too. */
  async setRate(v: AuthedViewer, department: Department, input: SetIncentiveRateInput) {
    if (!INCENTIVE_DEPARTMENTS.includes(department)) throw Errors.validation('department: this is not a service');
    const { percent } = input;
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.incentiveRate.findUnique({ where: { department } });
      if (percent === null) await tx.incentiveRate.deleteMany({ where: { department } });
      else {
        await tx.incentiveRate.upsert({ where: { department }, update: { percent }, create: { department, percent } });
        await tx.incentive.updateMany({ where: { percent: null, paidOutAt: null, billingRequest: { project: { department } } }, data: { percent } });
      }
      await this.audit.record(v.userId, 'INCENTIVE_RATE_CHANGE', 'IncentiveRate', department, { from: before?.percent.toString() ?? null, to: percent }, tx);
    });
    return this.rates();
  }

  // ---- Crediting an invoice request ----

  /**
   * Called when an invoice for a sale is asked for. The first of these who is in the sales team earns it:
   * whoever made the contract's quotation, the client's sales person, whoever asked. Nobody: no incentive.
   */
  async credit(tx: Tx, request: { id: string; department: Department; raisedById: string }, client: { salesOwnerId: string | null }, quotedById: string | null) {
    const userId = await this.sales.firstSalesPerson([quotedById, client.salesOwnerId, request.raisedById]);
    if (!userId) return;
    const rate = await tx.incentiveRate.findUnique({ where: { department: request.department } });
    await tx.incentive.create({ data: { billingRequestId: request.id, userId, percent: rate?.percent ?? null } });
  }

  /** The incentive on one invoice request, for Admin, Accounts and the sales person; null for others. */
  async forRequest(v: AuthedViewer, billingRequestId: string) {
    const r = await this.prisma.incentive.findFirst({ where: { billingRequestId, ...(seesAll(v) ? {} : { userId: v.userId }) }, include: INCENTIVE_INCLUDE });
    return r ? presentIncentive(v, r) : null;
  }

  /** Admin corrects who earns it or the %, until it is paid out. */
  async setForRequest(v: AuthedViewer, billingRequestId: string, input: SetIncentiveInput) {
    const request = await this.prisma.billingRequest.findUnique({ where: { id: billingRequestId }, select: { status: true, incentive: true } });
    if (!request) throw Errors.notFound('Billing request');
    if (request.status === 'CANCELLED') throw Errors.invalidState('This request is cancelled');
    const before = request.incentive;
    if (before?.paidOutAt) throw Errors.invalidState('This incentive is already paid out');
    if (input.userId && input.userId !== before?.userId && !(await this.sales.firstSalesPerson([input.userId]))) throw Errors.validation('userId: pick someone in the sales team');
    await this.prisma.$transaction(async (tx) => {
      // Never touches one that Accounts paid out a moment ago.
      if (before) {
        const where = { id: before.id, paidOutAt: null };
        const moved = input.userId ? await tx.incentive.updateMany({ where, data: { userId: input.userId, percent: input.percent } }) : await tx.incentive.deleteMany({ where });
        if (!moved.count) throw Errors.invalidState('This incentive is already paid out');
      } else if (input.userId) await tx.incentive.create({ data: { billingRequestId, userId: input.userId, percent: input.percent } });
      await this.audit.record(
        v.userId,
        'INCENTIVE_CHANGE',
        'BillingRequest',
        billingRequestId,
        { from: before ? { userId: before.userId, percent: before.percent?.toString() ?? null } : null, to: input.userId ? input : null },
        tx,
      );
    });
    return present(AckDto, { ok: true });
  }

  // ---- The list ----

  /** Everyone's for Admin and Accounts, your own in the sales team. */
  private where(v: AuthedViewer, scopes: Scope[]): Prisma.IncentiveWhereInput {
    if (scopes.includes('ALL') || scopes.includes('BILLING')) return LIVE;
    return { AND: [LIVE, { userId: v.userId }] };
  }

  async list(v: AuthedViewer, scopes: Scope[], q: ListIncentivesQuery) {
    const mine: Prisma.IncentiveWhereInput = { AND: [this.where(v, scopes), q.userId ? { userId: q.userId } : {}] };
    const state: Prisma.IncentiveWhereInput =
      q.state === 'PAID_OUT'
        ? { paidOutAt: { not: null } }
        : q.state === 'READY'
          ? { paidOutAt: null, billingRequest: { status: 'PAID' } }
          : q.state === 'EXPECTED'
            ? { paidOutAt: null, billingRequest: { status: { not: 'PAID' } } }
            : {};
    const [rows, open] = await Promise.all([
      this.prisma.incentive.findMany({ where: { AND: [mine, state] }, include: INCENTIVE_INCLUDE, orderBy: { createdAt: 'desc' }, take: 500 }),
      // Totals cover everything not paid out, whatever part of the list is open.
      this.prisma.incentive.findMany({ where: { AND: [mine, { paidOutAt: null, percent: { not: null } }] }, include: INCENTIVE_INCLUDE }),
    ]);
    const totals = new Map<string, { userId: string; userName: string; currency: string; expected: Prisma.Decimal; ready: Prisma.Decimal }>();
    for (const r of open) {
      const key = `${r.userId}:${r.billingRequest.currency}`;
      const t = totals.get(key) ?? { userId: r.userId, userName: r.user.name, currency: r.billingRequest.currency, expected: new Prisma.Decimal(0), ready: new Prisma.Decimal(0) };
      const part = stateOf(r) === 'READY' ? 'ready' : 'expected';
      t[part] = t[part].plus(incentiveAmount(r.billingRequest.amount, r.percent)!);
      totals.set(key, t);
    }
    return present(IncentivesDto, {
      rows: rows.map((r) => presentIncentive(v, r)),
      totals: [...totals.values()]
        .sort((a, b) => a.userName.localeCompare(b.userName) || a.currency.localeCompare(b.currency))
        .map((t) => present(IncentiveTotalDto, { ...t, expected: t.expected.toFixed(2), ready: t.ready.toFixed(2) }, { requestedById: t.userId, entityId: t.userId })),
    });
  }

  /** Accounts or Admin records that these were paid to the sales person, or takes that back. All or none. */
  async payOut(v: AuthedViewer, scopes: Scope[], input: PayOutIncentivesInput) {
    const ids = [...new Set(input.ids)];
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.incentive.updateMany({
        where: { id: { in: ids }, ...(input.paidOut ? { paidOutAt: null, percent: { not: null }, billingRequest: { status: 'PAID' } } : { paidOutAt: { not: null } }) },
        data: input.paidOut ? { paidOutAt: new Date(), paidOutById: v.userId } : { paidOutAt: null, paidOutById: null },
      });
      if (moved.count !== ids.length) throw Errors.invalidState(input.paidOut ? 'Some of these are not ready to pay out. Refresh and try again.' : 'Some of these are not paid out. Refresh and try again.');
      for (const id of ids) await this.audit.record(v.userId, input.paidOut ? 'INCENTIVE_PAID_OUT' : 'INCENTIVE_PAY_OUT_UNDONE', 'Incentive', id, {}, tx);
    });
    return this.list(v, scopes, {});
  }
}
