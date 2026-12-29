// Phase 1E response shapes. Amounts reach the client's PM, Admin and Accounts only; nobody here
// ever receives the project value.
import type { BillingReason, BillingStatus, Department, StatusType } from './enums';
import type { BillingLedgerView } from './accounts';
import type { IncentiveView } from './incentives';
import type { ContactView } from './api-types-work';

export interface BillingTaskView {
  id: string;
  title: string;
  statusType: StatusType;
  billableConfirmed: boolean;
}

export interface BillingMessageView {
  id: string;
  authorId: string;
  authorName: string | null;
  body: string;
  createdAt: string;
}

export interface BillingRequestView {
  id: string;
  clientId: string;
  clientName: string;
  projectId: string;
  department: Department;
  packageName: string | null;
  reason: BillingReason;
  description: string;
  amount?: string;
  currency: string;
  status: BillingStatus;
  invoiceNo: string | null;
  invoiceType: 'PROFORMA' | 'TAX' | null;
  invoicedAt: string | null;
  paidAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  raisedById: string;
  raisedByName: string | null;
  pmName: string | null;
  /** The invoice PDF Accounts uploaded, waiting for or past the requester's approval. */
  invoiceFileName: string | null;
  invoiceUploadedAt: string | null;
  invoiceUploadedByName: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  /** When the invoice was emailed to the client's billing contact. */
  sentAt: string | null;
  taskCount: number;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BillingRequestDetailView extends BillingRequestView {
  tasks: BillingTaskView[];
  messages: BillingMessageView[];
  /** The client's billing contact (Accounts sees it in full; PRD OQ4 default). */
  billingContact: ContactView | null;
  /** What Accounts needs to make the invoice, from the client and its service (22 Dec 2026). */
  invoiceDetails: InvoiceDetailsView;
  /** The sales person's incentive (PRD 4.10): Admin, Accounts and that person; null for others or when there is none. */
  incentive: IncentiveView | null;
  /** GST, payments and what is left (PRD 4.11). */
  ledger: BillingLedgerView;
  /**
   * What the viewer may do: PROCESS and UPLOAD (Accounts, Admin); APPROVE (the person who asked, or Admin,
   * while it waits for approval); EDIT and CANCEL (the person who asked or the client's PM, while Requested).
   */
  can: string[];
}

export interface InvoiceDetailsView {
  companyName: string;
  /** Admin, the client's PM, whoever asked and Accounts. */
  billingAddress?: string | null;
  taxId?: string | null;
  market: string;
  website: string | null;
  salesPersonName: string | null;
  packageName: string | null;
  packageDetails: string | null;
  duration: string | null;
  /** Payment terms (PAYMENT_TERMS or older free text). */
  paymentTerms?: string | null;
}

/** Clients and projects someone may raise a billing request on (Pre-Sales: every active client). */
export interface BillingOptionsView {
  /** value and currency pre-fill the amount; only for Admin and the client's own PM. */
  clients: Array<{ id: string; name: string; projects: Array<{ id: string; department: Department; packageName: string | null; value?: string | null; currency?: string }> }>;
}

export interface RenewalView {
  projectId: string;
  clientId: string;
  clientName: string;
  department: Department;
  packageName: string | null;
  type: string;
  endDate: string;
  daysLeft: number;
  pmId: string;
  pmName: string | null;
  currency: string;
  /** The renewal already billed for this term, if any. */
  billingRequestId: string | null;
}

/** Task billing state for the task page: the request that bills it, for those who may see billing. */
export interface TaskBillingView {
  requestId: string;
  status: BillingStatus;
}
