// Accounts DTOs (PRD 4.11). Every property names a row in packages/policy fields.ts.
import type { BankDebit, Expense, Payment, Prisma } from '@opshub/db';
import { defineDto, present } from '@opshub/policy';
import { addUp, sumsOf } from './ledger';
import type { DebitState } from '@opshub/shared';

const money = (d: Prisma.Decimal | null) => d?.toFixed(2) ?? null;

export const PaymentDto = defineDto('Payment', {
  id: 'payment.id',
  receivedOn: 'payment.receivedOn',
  amount: 'payment.amount',
  tds: 'payment.tds',
  note: 'payment.note',
  recordedByName: 'payment.recordedByName',
});
export const BillingLedgerDto = defineDto('BillingLedger', {
  gst: 'billingLedger.gst',
  total: 'billingLedger.total',
  paid: 'billingLedger.paid',
  tds: 'billingLedger.tds',
  outstanding: 'billingLedger.outstanding',
  payments: 'billingLedger.payments',
  remark: 'billingLedger.remark',
});

export function presentLedger(
  r: { amount: Prisma.Decimal; gst: Prisma.Decimal | null; accountsRemark: string | null },
  payments: Payment[],
  names: Map<string, string>,
  ctx: { clientPmId: string; requestedById: string; entityId: string },
) {
  const s = sumsOf({ ...r, payments });
  return present(
    BillingLedgerDto,
    {
      gst: money(r.gst),
      total: money(s.total),
      paid: money(s.paid),
      tds: money(s.tds),
      outstanding: money(s.outstanding),
      payments: payments.map((p) =>
        present(PaymentDto, { id: p.id, receivedOn: p.receivedOn, amount: money(p.amount), tds: money(p.tds), note: p.note, recordedByName: p.recordedById ? (names.get(p.recordedById) ?? null) : null }, ctx),
      ),
      remark: r.accountsRemark,
    },
    ctx,
  );
}

export const OutstandingRowDto = defineDto('OutstandingRow', {
  billingRequestId: 'outstanding.billingRequestId',
  clientName: 'outstanding.clientName',
  department: 'outstanding.department',
  packageName: 'outstanding.packageName',
  invoiceNo: 'outstanding.invoiceNo',
  invoiceType: 'outstanding.invoiceType',
  invoicedAt: 'outstanding.invoicedAt',
  daysOpen: 'outstanding.daysOpen',
  currency: 'outstanding.currency',
  taxable: 'outstanding.taxable',
  gst: 'outstanding.gst',
  total: 'outstanding.total',
  paid: 'outstanding.paid',
  tds: 'outstanding.tds',
  outstanding: 'outstanding.outstanding',
  remark: 'outstanding.remark',
});
export const OutstandingTotalDto = defineDto('OutstandingTotal', {
  currency: 'outstanding.currency',
  invoices: 'outstanding.invoices',
  total: 'outstanding.total',
  paid: 'outstanding.paid',
  tds: 'outstanding.tds',
  outstanding: 'outstanding.outstanding',
});
export const OutstandingDto = defineDto('Outstanding', { rows: 'outstanding.rows', totals: 'outstanding.totals' });

export const ExpenseDto = defineDto('Expense', {
  id: 'expense.id',
  paidOn: 'expense.paidOn',
  category: 'expense.category',
  particulars: 'expense.particulars',
  vendor: 'expense.vendor',
  amount: 'expense.amount',
  currency: 'expense.currency',
  operations: 'expense.operations',
  sales: 'expense.sales',
  remarks: 'expense.remarks',
  source: 'expense.source',
  inCash: 'expense.inCash',
  matched: 'expense.matched',
});
export const ExpensesDto = defineDto('Expenses', {
  rows: 'expense.rows',
  total: 'expense.total',
  operations: 'expense.operations',
  sales: 'expense.sales',
  categories: 'expense.categories',
  sources: 'expense.sources',
});
export const presentExpense = (e: Expense) =>
  present(ExpenseDto, {
    id: e.id,
    paidOn: e.paidOn,
    category: e.category,
    particulars: e.particulars,
    vendor: e.vendor,
    amount: money(e.amount),
    currency: e.currency,
    operations: money(e.operations),
    sales: money(e.sales),
    remarks: e.remarks,
    source: e.source,
    inCash: e.inCash,
    matched: e.bankDebitId !== null,
  });

export const BankDebitDto = defineDto('BankDebit', {
  id: 'bankDebit.id',
  debitedOn: 'bankDebit.debitedOn',
  description: 'bankDebit.description',
  account: 'bankDebit.account',
  amount: 'bankDebit.amount',
  currency: 'bankDebit.currency',
  state: 'bankDebit.state',
  difference: 'bankDebit.difference',
  expenses: 'bankDebit.expenses',
});
export type DebitRow = BankDebit & { expenses: Expense[] };
export function debitState(d: DebitRow): DebitState {
  if (d.notExpense) return 'NOT_EXPENSE';
  if (!d.expenses.length) return 'OPEN';
  return addUp(d.expenses.map((e) => e.amount)).equals(d.amount) ? 'MATCHED' : 'DIFFERENCE';
}
export const presentDebit = (d: DebitRow) =>
  present(BankDebitDto, {
    id: d.id,
    debitedOn: d.debitedOn,
    description: d.description,
    account: d.account,
    amount: money(d.amount),
    currency: d.currency,
    state: debitState(d),
    difference: d.notExpense ? '0.00' : money(d.amount.minus(addUp(d.expenses.map((e) => e.amount)))),
    expenses: d.expenses.map(presentExpense),
  });
export const ReconcileDto = defineDto('Reconcile', {
  debits: 'bankDebit.debits',
  openExpenses: 'bankDebit.openExpenses',
  debitTotal: 'bankDebit.debitTotal',
  toCheckTotal: 'bankDebit.toCheckTotal',
  toCheck: 'bankDebit.toCheck',
});
