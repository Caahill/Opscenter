// Accounts module (PRD 4.11, added 29 Dec 2026, asked for by Vedika): client payments and what is
// outstanding, office expenses, and matching bank debits to those expenses. Accounts and Admin only.
import { z } from 'zod';
import type { Department } from './enums';
import type { InvoiceType } from './schemas-billing';

const id = z.string().min(1).max(64);
const Money = z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/, 'must be an amount like 1200 or 1200.50');
const Above0 = Money.refine((v) => Number(v) > 0, { message: 'must be more than 0' });
/** Today in India: money cannot have moved on a later day. */
export const indiaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const pastDay = z.string().date().refine((d) => d <= indiaToday() && d >= '2015-01-01', { message: 'must be a day up to today' });
const note = (max: number) => z.string().trim().max(max).transform((v) => v || null).nullable();

/** Suggested on invoices to clients in India; Accounts can change it. */
export const GST_PERCENT = 18;

export const RecordPaymentInput = z
  .object({ receivedOn: pastDay, amount: Money, tds: Money.default('0'), note: note(300).default(null), gst: Money.optional() })
  .refine((v) => Number(v.amount) + Number(v.tds) > 0, { message: 'amount: enter what the client paid or the TDS' });
export type RecordPaymentInput = z.infer<typeof RecordPaymentInput>;

export const UpdateLedgerInput = z.object({ gst: Money.nullable().optional(), remark: note(500).optional() });
export type UpdateLedgerInput = z.infer<typeof UpdateLedgerInput>;

export const OUTSTANDING_REGIONS = ['DOMESTIC', 'INTERNATIONAL'] as const;
export type OutstandingRegion = (typeof OUTSTANDING_REGIONS)[number];
export const ListOutstandingQuery = z.object({ region: z.enum(OUTSTANDING_REGIONS).default('DOMESTIC') });
export type ListOutstandingQuery = z.infer<typeof ListOutstandingQuery>;

export const MonthQuery = z.object({ month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'must be a month like 2026-12') });
export type MonthQuery = z.infer<typeof MonthQuery>;

export const SaveExpenseInput = z
  .object({
    paidOn: pastDay,
    category: z.string().trim().min(1).max(80),
    particulars: z.string().trim().min(1).max(300),
    vendor: note(120).default(null),
    amount: Above0,
    operations: Money.nullable().default(null),
    sales: Money.nullable().default(null),
    remarks: note(500).default(null),
    source: note(80).default(null),
    /** Paid in cash: there is no bank debit to match. */
    inCash: z.boolean().default(false),
  })
  .refine((v) => Math.round((Number(v.operations ?? 0) + Number(v.sales ?? 0)) * 100) <= Math.round(Number(v.amount) * 100), {
    message: 'operations: Operations and Sales together are more than the amount paid',
  });
export type SaveExpenseInput = z.infer<typeof SaveExpenseInput>;

export const SaveBankDebitInput = z.object({ debitedOn: pastDay, description: z.string().trim().min(1).max(300), account: note(80).default(null), amount: Above0 });
export type SaveBankDebitInput = z.infer<typeof SaveBankDebitInput>;

/** Which expenses a debit paid for, or that it is not an expense (a transfer between own accounts). */
export const MatchDebitInput = z
  .object({ expenseIds: z.array(id).max(100).default([]), notExpense: z.boolean().default(false) })
  .refine((v) => !(v.notExpense && v.expenseIds.length), { message: 'notExpense: a debit with expenses is an expense' });
export type MatchDebitInput = z.infer<typeof MatchDebitInput>;

export interface PaymentView {
  id: string;
  receivedOn: string;
  amount: string;
  tds: string;
  note: string | null;
  recordedByName: string | null;
}

/** Money on one invoice request. Total is the amount before GST plus GST. */
export interface BillingLedgerView {
  /** null until Accounts enters it. */
  gst?: string | null;
  total?: string;
  paid?: string;
  tds?: string;
  outstanding?: string;
  payments?: PaymentView[];
  /** Accounts and Admin only. */
  remark?: string | null;
}

export interface OutstandingRowView {
  billingRequestId: string;
  clientName: string;
  department: Department;
  packageName: string | null;
  invoiceNo: string | null;
  invoiceType: InvoiceType | null;
  invoicedAt: string | null;
  /** Whole days since the invoice date. */
  daysOpen: number;
  currency: string;
  taxable: string;
  gst: string | null;
  total: string;
  paid: string;
  tds: string;
  outstanding: string;
  remark: string | null;
}
export interface OutstandingTotalView {
  currency: string;
  invoices: number;
  total: string;
  paid: string;
  tds: string;
  outstanding: string;
}
export interface OutstandingView {
  rows: OutstandingRowView[];
  totals: OutstandingTotalView[];
}

export interface ExpenseView {
  id: string;
  paidOn: string;
  category: string;
  particulars: string;
  vendor: string | null;
  amount: string;
  currency: string;
  operations: string | null;
  sales: string | null;
  remarks: string | null;
  source: string | null;
  inCash: boolean;
  matched: boolean;
}
export interface ExpensesView {
  rows: ExpenseView[];
  total: string;
  operations: string;
  sales: string;
  /** Used before, to pick from. */
  categories: string[];
  sources: string[];
}

export const DEBIT_STATES = ['OPEN', 'DIFFERENCE', 'MATCHED', 'NOT_EXPENSE'] as const;
export type DebitState = (typeof DEBIT_STATES)[number];
export const DEBIT_STATE_LABELS: Record<DebitState, string> = { OPEN: 'Not matched', DIFFERENCE: 'Amounts differ', MATCHED: 'Matched', NOT_EXPENSE: 'Not an expense' };

export interface BankDebitView {
  id: string;
  debitedOn: string;
  description: string;
  account: string | null;
  amount: string;
  currency: string;
  state: DebitState;
  /** Debit minus its expenses. */
  difference: string;
  expenses: ExpenseView[];
}
export interface ReconcileView {
  debits: BankDebitView[];
  /** Expenses around this month with no bank debit yet. */
  openExpenses: ExpenseView[];
  debitTotal: string;
  /** Debits still to match or with a difference. */
  toCheckTotal: string;
  toCheck: number;
}
