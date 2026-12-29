// Incentive DTOs (PRD 4.10). Every property names a row in packages/policy fields.ts ('incentive.*').
import { Prisma } from '@opshub/db';
import { defineDto, present } from '@opshub/policy';
import type { Department, IncentiveState } from '@opshub/shared';
import type { AuthedViewer } from '../common/request';

export const INCENTIVE_INCLUDE = {
  billingRequest: { select: { id: true, raisedById: true, amount: true, currency: true, status: true, paidAt: true, client: { select: { companyName: true } }, project: { select: { department: true } } } },
  user: { select: { name: true } },
} satisfies Prisma.IncentiveInclude;
export type IncentiveRow = Prisma.IncentiveGetPayload<{ include: typeof INCENTIVE_INCLUDE }>;

export const IncentiveDto = defineDto('Incentive', {
  id: 'incentive.id',
  billingRequestId: 'incentive.billingRequestId',
  canOpen: 'incentive.canOpen',
  clientName: 'incentive.clientName',
  department: 'incentive.department',
  userId: 'incentive.userId',
  userName: 'incentive.userName',
  base: 'incentive.base',
  currency: 'incentive.currency',
  percent: 'incentive.percent',
  amount: 'incentive.amount',
  state: 'incentive.state',
  requestStatus: 'incentive.requestStatus',
  clientPaidAt: 'incentive.clientPaidAt',
  paidOutAt: 'incentive.paidOutAt',
  createdAt: 'incentive.createdAt',
});
export const IncentiveTotalDto = defineDto('IncentiveTotal', {
  userId: 'incentive.userId',
  userName: 'incentive.userName',
  currency: 'incentive.currency',
  expected: 'incentive.expected',
  ready: 'incentive.ready',
});
export const IncentivesDto = defineDto('Incentives', { rows: 'incentive.rows', totals: 'incentive.totals' });
export const IncentiveRateDto = defineDto('IncentiveRate', { department: 'incentiveRate.department', percent: 'incentiveRate.percent' });

export const presentRate = (department: Department, percent: Prisma.Decimal | null) => present(IncentiveRateDto, { department, percent: percent === null ? null : percent.toString() });

export const stateOf = (r: Pick<IncentiveRow, 'paidOutAt'> & { billingRequest: Pick<IncentiveRow['billingRequest'], 'status'> }): IncentiveState =>
  r.paidOutAt ? 'PAID_OUT' : r.billingRequest.status === 'PAID' ? 'READY' : 'EXPECTED';

/** Invoice amount before GST times the %, rounded to 2 places (Decimal, never float). */
export const incentiveAmount = (base: Prisma.Decimal, percent: Prisma.Decimal | null) => (percent === null ? null : base.times(percent).dividedBy(100).toDecimalPlaces(2));

export const seesAll = (v: AuthedViewer) => v.roles.includes('ADMIN') || v.roles.includes('ACCOUNTS');

export function presentIncentive(v: AuthedViewer, r: IncentiveRow) {
  const q = r.billingRequest;
  return present(
    IncentiveDto,
    {
      id: r.id,
      billingRequestId: q.id,
      canOpen: seesAll(v) || q.raisedById === v.userId,
      clientName: q.client.companyName,
      department: q.project.department,
      userId: r.userId,
      userName: r.user.name,
      base: q.amount.toFixed(2),
      currency: q.currency,
      percent: r.percent === null ? null : r.percent.toString(),
      amount: incentiveAmount(q.amount, r.percent)?.toFixed(2) ?? null,
      state: stateOf(r),
      requestStatus: q.status,
      clientPaidAt: q.paidAt,
      paidOutAt: r.paidOutAt,
      createdAt: r.createdAt,
    },
    // Amounts: Admin, Accounts and the sales person whose incentive it is.
    { requestedById: r.userId, entityId: r.id },
  );
}
