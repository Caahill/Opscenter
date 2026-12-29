// Phase 1E inputs: billable flags, billing requests, Accounts processing and renewals.
import { z } from 'zod';
import { BILLING_REASONS, BILLING_STATUSES } from './enums';

const id = z.string().min(1).max(64);
const day = z.string().date();
const Money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, 'must be an amount like 1200 or 1200.50');

/** TechSpec decision 4: INR by default, per request for the markets SySpree bills in. */
export const CURRENCIES = ['INR', 'AED', 'SAR', 'AUD', 'GBP', 'CAD', 'USD', 'NZD'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const MARKET_CURRENCY: Record<string, Currency> = { IN: 'INR', AE: 'AED', SA: 'SAR', AU: 'AUD', UK: 'GBP', CA: 'CAD', US: 'USD', NZ: 'NZD' };

export const BILLING_REASON_LABELS: Record<(typeof BILLING_REASONS)[number], string> = {
  ADDITIONAL_TASK: 'Additional work',
  RENEWAL: 'Renewal',
  NEW_PACKAGE: 'New package',
};

export const BILLING_STATUS_LABELS: Record<(typeof BILLING_STATUSES)[number], string> = {
  REQUESTED: 'Requested',
  AWAITING_APPROVAL: 'Waiting for approval',
  APPROVED: 'Approved, ready to send',
  INVOICED: 'Invoiced',
  PAID: 'Paid',
  CANCELLED: 'Cancelled',
};

export const FlagBillableInput = z.object({ note: z.string().trim().max(500).optional() });
export type FlagBillableInput = z.infer<typeof FlagBillableInput>;

export const ConfirmBillableInput = z.object({ decision: z.enum(['CONFIRM', 'REJECT']) });
export type ConfirmBillableInput = z.infer<typeof ConfirmBillableInput>;

export const INVOICE_TYPES = ['PROFORMA', 'TAX'] as const;
export type InvoiceType = (typeof INVOICE_TYPES)[number];
export const INVOICE_TYPE_LABELS: Record<InvoiceType, string> = { PROFORMA: 'Proforma invoice', TAX: 'Tax invoice' };

/** Contract length on a service (Project.duration), for the invoice. */
export const DURATIONS = ['MONTHLY', 'THREE_MONTHS', 'SIX_MONTHS', 'TWELVE_MONTHS'] as const;
export type Duration = (typeof DURATIONS)[number];
export const DURATION_LABELS: Record<Duration, string> = { MONTHLY: 'Monthly', THREE_MONTHS: '3 months', SIX_MONTHS: '6 months', TWELVE_MONTHS: '12 months' };

/** Payment terms on a service (Project.billingCycle), for the invoice. Older free text shows as typed. */
export const PAYMENT_TERMS = ['ONE_TIME', 'MONTHLY', 'QUARTERLY', 'YEARLY'] as const;
export type PaymentTerms = (typeof PAYMENT_TERMS)[number];
export const PAYMENT_TERMS_LABELS: Record<PaymentTerms, string> = { ONE_TIME: 'One time', MONTHLY: 'Monthly', QUARTERLY: 'Quarterly', YEARLY: 'Yearly' };
export const paymentTermsLabel = (v: string | null | undefined) => (v ? (PAYMENT_TERMS_LABELS[v as PaymentTerms] ?? v) : null);

/** SySpree's signature on invoice emails Accounts sends (Accounts' own wording, 22 Dec 2026). */
export const ACCOUNTS_SIGNATURE = `Thanks & Regards,
TEAM Accounts

SySpree Digital Pvt. Limited
SySpree Digital PTE. Limited
India | Singapore

Email: accounts@syspreedigital.com
Phone: 022 4604 8068
MSME Regn: UDYAM-MH-33-0171059
1101-B, 11th Floor, Dev Corpora, 'A' wing,
Eastern Express Highway, Cadbury Junction,
Thane (W), 400601 Maharashtra, India.
www.syspree.com`;

/** The email Accounts sends with an approved invoice. Proforma wording is Accounts' own. */
export function invoiceEmail(input: { invoiceType: InvoiceType; invoiceNo: string | null; contactName: string | null; service: string }) {
  const hello = `Hello${input.contactName ? ` ${input.contactName}` : ''},`;
  const subject = `${INVOICE_TYPE_LABELS[input.invoiceType]}${input.invoiceNo ? ` ${input.invoiceNo}` : ''} - SySpree Digital`;
  const body =
    input.invoiceType === 'PROFORMA'
      ? `${hello}

Please find attached the Proforma Invoice for the ${input.service} services.

Kindly process the payment at your earliest convenience. Once the payment is complete, please share the receipt or a screenshot for our records, and we will share the Tax Invoice.

If you require any clarification, please let us know.

${ACCOUNTS_SIGNATURE}`
      : `${hello}

Please find attached the Tax Invoice for the ${input.service} services.

Thank you for your payment. Please keep this invoice for your records.

If you require any clarification, please let us know.

${ACCOUNTS_SIGNATURE}`;
  return { subject, body };
}

export const CreateBillingRequestInput = z
  .object({
    projectId: id,
    reason: z.enum(BILLING_REASONS),
    description: z.string().trim().min(1).max(2000),
    amount: Money,
    currency: z.enum(CURRENCIES).optional(),
    /** The invoice the requester asks Accounts for: Proforma or Tax (default Tax). */
    invoiceType: z.enum(INVOICE_TYPES).default('TAX'),
    /** Tasks this request bills; listing a flagged task confirms it. */
    taskIds: z.array(id).max(50).default([]),
    /** The signed contract it is asked for from (PRD 4.9). */
    contractId: id.optional(),
  })
  .refine((v) => v.reason !== 'ADDITIONAL_TASK' || v.taskIds.length > 0, { message: 'taskIds: list the additional work being billed' })
  .refine((v) => v.reason !== 'RENEWAL', { message: 'reason: renewals are raised from the renewal (Renew)' });
export type CreateBillingRequestInput = z.infer<typeof CreateBillingRequestInput>;

/**
 * One PATCH for both sides (TechSpec 9.4). Accounts moves the status and records invoice details;
 * the PM edits or cancels while it is still Requested. The service checks who may do what.
 */
export const UpdateBillingRequestInput = z
  .object({
    status: z.enum(['INVOICED', 'PAID', 'CANCELLED']).optional(),
    invoiceNo: z.string().trim().min(1).max(60).optional(),
    invoicedAt: day.optional(),
    paidAt: day.optional(),
    cancelReason: z.string().trim().min(1).max(500).optional(),
    description: z.string().trim().min(1).max(2000).optional(),
    amount: Money.optional(),
    currency: z.enum(CURRENCIES).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' })
  .refine((v) => v.status !== 'INVOICED' || v.invoiceNo, { message: 'invoiceNo: needed to mark it invoiced' })
  .refine((v) => v.status !== 'CANCELLED' || v.cancelReason, { message: 'cancelReason: say why it is cancelled' });
export type UpdateBillingRequestInput = z.infer<typeof UpdateBillingRequestInput>;

/** Accounts uploads the invoice PDF (multipart `file`); it then waits for the requester's approval. */
export const UploadInvoiceInput = z.object({
  invoiceNo: z.string().trim().min(1).max(60),
  /** Only for older requests that did not say; otherwise the type the requester asked for is used. */
  invoiceType: z.enum(INVOICE_TYPES).optional(),
  invoicedAt: day.optional(),
});
export type UploadInvoiceInput = z.infer<typeof UploadInvoiceInput>;

/** The requester sends the invoice back to Accounts with what to change. */
export const InvoiceChangesInput = z.object({ note: z.string().trim().min(1).max(2000) });
export type InvoiceChangesInput = z.infer<typeof InvoiceChangesInput>;

export const ListBillingQuery = z.object({
  status: z.enum(BILLING_STATUSES).optional(),
  clientId: id.optional(),
  projectId: id.optional(),
});
export type ListBillingQuery = z.infer<typeof ListBillingQuery>;

export const BillingMessageInput = z.object({ body: z.string().trim().min(1).max(4000) });
export type BillingMessageInput = z.infer<typeof BillingMessageInput>;

/** PRD 4.3: the PM renews (raising a billing request and extending the term) or closes. */
export const RenewalDecisionInput = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('RENEW'),
    newEndDate: day,
    amount: Money,
    currency: z.enum(CURRENCIES).optional(),
    description: z.string().trim().max(2000).optional(),
  }),
  z.object({ decision: z.literal('CLOSE') }),
]);
export type RenewalDecisionInput = z.infer<typeof RenewalDecisionInput>;

export const ListRenewalsQuery = z.object({
  /** Days ahead; overdue renewals are always included. */
  within: z.coerce.number().int().min(1).max(365).default(30),
});
export type ListRenewalsQuery = z.infer<typeof ListRenewalsQuery>;
