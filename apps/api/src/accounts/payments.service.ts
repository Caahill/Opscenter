// Client payments and the outstanding tracker (PRD 4.11). Part payments and TDS are recorded on an invoice
// request; when nothing is left the request becomes Paid. Ops Hub only keeps the record, it moves no money.
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@opshub/db';
import { maskBody, present } from '@opshub/policy';
import type { ListOutstandingQuery, RecordPaymentInput, UpdateLedgerInput } from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import { ActivityService } from '../common/activity.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { NotifyService } from '../notifications/notify.service';
import { AckDto } from '../policy/dtos';
import { PrismaService } from '../prisma/prisma.service';
import { OutstandingDto, OutstandingRowDto, OutstandingTotalDto } from './accounts.dto';
import { ZERO, lockRequest, sumsOf } from './ledger';

type Tx = Prisma.TransactionClient;
type Locked = NonNullable<Awaited<ReturnType<typeof lockRequest>>>;
const date = (s: string) => new Date(`${s}T00:00:00.000Z`);
const DAY_MS = 86_400_000;

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly activity: ActivityService,
    private readonly notify: NotifyService,
  ) {}

  /** Like the rest of invoicing: Accounts, or Admin except on a request Admin raised. */
  private async locked(tx: Tx, v: AuthedViewer, id: string): Promise<Locked> {
    const r = await lockRequest(tx, id);
    if (!r) throw Errors.notFound('Billing request');
    if (!v.roles.includes('ACCOUNTS') && r.raisedById === v.userId) throw Errors.forbidden('You asked for this invoice, so Accounts records its payments');
    return r;
  }

  async record(v: AuthedViewer, id: string, input: RecordPaymentInput) {
    const paid = await this.prisma.$transaction(async (tx) => {
      const r = await this.locked(tx, v, id);
      if (r.status !== 'INVOICED') throw Errors.invalidState('Payments are recorded on a sent invoice that is not fully paid');
      const gst = input.gst ?? r.gst;
      if (gst === null && r.client.market === 'IN') throw Errors.validation('gst: enter the GST on this invoice first, 0 if there is none');
      const next = { amount: r.amount, gst: gst === null ? null : ZERO.plus(gst), payments: [...r.payments, { amount: ZERO.plus(input.amount), tds: ZERO.plus(input.tds) }] };
      const { outstanding } = sumsOf(next);
      if (outstanding.lt(0)) throw Errors.validation('amount: this is more than what is outstanding');
      await tx.payment.create({ data: { billingRequestId: id, receivedOn: date(input.receivedOn), amount: input.amount, tds: input.tds, note: input.note === null ? null : maskBody(input.note), recordedById: v.userId } });
      if (input.gst !== undefined) await tx.billingRequest.update({ where: { id }, data: { gst: input.gst } });
      return outstanding.isZero() ? this.close(tx, v, r, date(input.receivedOn)) : null;
    });
    if (paid) await this.tellPaid(v, paid);
    return present(AckDto, { ok: true });
  }

  private async close(tx: Tx, v: AuthedViewer, r: Locked, paidAt: Date) {
    await tx.billingRequest.update({ where: { id: r.id }, data: { status: 'PAID', paidAt } });
    await this.activity.log({ kind: 'BILLING_STATUS', actorId: v.userId, projectId: r.projectId, from: { status: 'INVOICED' }, to: { status: 'PAID', billingRequestId: r.id } }, tx);
    return r;
  }

  private async tellPaid(v: AuthedViewer, r: Locked) {
    await this.notify.notify([...new Set([r.client.pmId, r.raisedById])], { kind: 'BILLING', title: `${r.client.companyName} billing request paid`, link: `/billing/${r.id}` }, v.userId);
  }

  /** Recorded by mistake. A paid request goes back to Invoiced, unless its incentive was already paid out. */
  async remove(v: AuthedViewer, id: string, paymentId: string) {
    await this.prisma.$transaction(async (tx) => {
      const r = await this.locked(tx, v, id);
      if (!r.payments.some((p) => p.id === paymentId)) throw Errors.notFound('Payment');
      if (r.status !== 'INVOICED' && r.status !== 'PAID') throw Errors.invalidState('This request is cancelled');
      if (r.incentive?.paidOutAt) throw Errors.invalidState('The sales incentive on this invoice is already paid out. Undo that first.');
      await tx.payment.delete({ where: { id: paymentId } });
      if (r.status === 'PAID') {
        await tx.billingRequest.update({ where: { id }, data: { status: 'INVOICED', paidAt: null } });
        await this.activity.log({ kind: 'BILLING_STATUS', actorId: v.userId, projectId: r.projectId, from: { status: 'PAID' }, to: { status: 'INVOICED', billingRequestId: id } }, tx);
      }
      await this.audit.record(v.userId, 'PAYMENT_DELETED', 'BillingRequest', id, { paymentId }, tx);
    });
    return present(AckDto, { ok: true });
  }

  /** GST until it is paid, and the remark in the tracker. */
  async updateLedger(v: AuthedViewer, id: string, input: UpdateLedgerInput) {
    const paid = await this.prisma.$transaction(async (tx) => {
      const r = await this.locked(tx, v, id);
      if (input.remark !== undefined) await tx.billingRequest.update({ where: { id }, data: { accountsRemark: input.remark === null ? null : maskBody(input.remark) } });
      if (input.gst === undefined) return null;
      if (r.status === 'PAID' || r.status === 'CANCELLED') throw Errors.invalidState('GST cannot change on a paid or cancelled request');
      const { outstanding } = sumsOf({ ...r, gst: input.gst === null ? null : ZERO.plus(input.gst) });
      if (outstanding.lt(0)) throw Errors.validation('gst: the client has already paid more than this total');
      await tx.billingRequest.update({ where: { id }, data: { gst: input.gst } });
      // A lower GST can mean nothing is left to pay.
      const last = r.payments.map((p) => p.receivedOn).sort((a, b) => b.getTime() - a.getTime())[0];
      return r.status === 'INVOICED' && last && outstanding.isZero() ? this.close(tx, v, r, last) : null;
    });
    if (paid) await this.tellPaid(v, paid);
    return present(AckDto, { ok: true });
  }

  /** Sent invoices with money still to come, oldest first; clients in India or everywhere else. */
  async outstanding(q: ListOutstandingQuery) {
    const rows = await this.prisma.billingRequest.findMany({
      where: { status: 'INVOICED', client: { market: q.region === 'DOMESTIC' ? 'IN' : { not: 'IN' } } },
      include: { payments: true, client: { select: { companyName: true } }, project: { select: { department: true, package: { select: { name: true } } } } },
      orderBy: [{ invoicedAt: 'asc' }, { createdAt: 'asc' }],
    });
    const totals = new Map<string, { invoices: number; total: Prisma.Decimal; paid: Prisma.Decimal; tds: Prisma.Decimal; outstanding: Prisma.Decimal }>();
    const views = rows.map((r) => {
      const s = sumsOf(r);
      const t = totals.get(r.currency) ?? { invoices: 0, total: ZERO, paid: ZERO, tds: ZERO, outstanding: ZERO };
      totals.set(r.currency, { invoices: t.invoices + 1, total: t.total.plus(s.total), paid: t.paid.plus(s.paid), tds: t.tds.plus(s.tds), outstanding: t.outstanding.plus(s.outstanding) });
      return present(OutstandingRowDto, {
        billingRequestId: r.id,
        clientName: r.client.companyName,
        department: r.project.department,
        packageName: r.project.package?.name ?? null,
        invoiceNo: r.invoiceNo,
        invoiceType: r.invoiceType,
        invoicedAt: r.invoicedAt,
        daysOpen: r.invoicedAt ? Math.max(0, Math.floor((Date.now() - r.invoicedAt.getTime()) / DAY_MS)) : 0,
        currency: r.currency,
        taxable: r.amount.toFixed(2),
        gst: r.gst?.toFixed(2) ?? null,
        total: s.total.toFixed(2),
        paid: s.paid.toFixed(2),
        tds: s.tds.toFixed(2),
        outstanding: s.outstanding.toFixed(2),
        remark: r.accountsRemark,
      });
    });
    return present(OutstandingDto, {
      rows: views,
      totals: [...totals].map(([currency, t]) =>
        present(OutstandingTotalDto, { currency, invoices: t.invoices, total: t.total.toFixed(2), paid: t.paid.toFixed(2), tds: t.tds.toFixed(2), outstanding: t.outstanding.toFixed(2) }),
      ),
    });
  }
}
