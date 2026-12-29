// The money on one invoice request (PRD 4.11): total = amount before GST + GST; outstanding = total - paid - TDS.
import { Prisma } from '@opshub/db';

type Tx = Prisma.TransactionClient;
export const ZERO = new Prisma.Decimal(0);
export const addUp = (xs: Array<Prisma.Decimal | null>) => xs.reduce<Prisma.Decimal>((a, x) => (x ? a.plus(x) : a), ZERO);

export function sumsOf(r: { amount: Prisma.Decimal; gst: Prisma.Decimal | null; payments: Array<{ amount: Prisma.Decimal; tds: Prisma.Decimal }> }) {
  const total = r.amount.plus(r.gst ?? ZERO);
  const paid = addUp(r.payments.map((p) => p.amount));
  const tds = addUp(r.payments.map((p) => p.tds));
  return { total, paid, tds, outstanding: total.minus(paid).minus(tds) };
}

/** The request with its payments, locked until the transaction ends so two payments cannot cross. */
export async function lockRequest(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "BillingRequest" WHERE "id" = ${id} FOR UPDATE`;
  return tx.billingRequest.findUnique({ where: { id }, include: { payments: true, client: { select: { companyName: true, market: true, pmId: true } }, incentive: { select: { paidOutAt: true } } } });
}

/** Marked paid as a whole: the rest is recorded as one payment, so the tracker agrees. */
export async function payRest(tx: Tx, id: string, receivedOn: Date, recordedById: string) {
  const r = await lockRequest(tx, id);
  if (!r || r.status !== 'INVOICED') return false;
  const { outstanding } = sumsOf(r);
  if (outstanding.gt(0)) await tx.payment.create({ data: { billingRequestId: id, receivedOn, amount: outstanding, recordedById } });
  return true;
}
