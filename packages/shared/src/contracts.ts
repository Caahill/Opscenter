// Contracts (PRD 4.9, added 29 Dec 2026, asked for by Vedika): a won quotation makes a contract with its
// scope and prices. It is emailed as a PDF, the client sends it back signed, the signed PDF is uploaded,
// and the invoice request starts from it.
import { z } from 'zod';
import { QuoteSection } from './quotes';
import type { BillingStatus } from './enums';

export const CONTRACT_STATUSES = ['DRAFT', 'SENT', 'SIGNED', 'CANCELLED'] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];
export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  DRAFT: 'Draft',
  SENT: 'Waiting for signature',
  SIGNED: 'Signed',
  CANCELLED: 'Cancelled',
};

const id = z.string().min(1).max(64);
const day = z.string().date();

/** Drafts only. `clauses: null` goes back to the standard contract terms. */
export const UpdateContractInput = z
  .object({
    contactId: id.nullable().optional(),
    startsOn: day.nullable().optional(),
    months: z.number().int().min(1).max(120).nullable().optional(),
    clauses: z.array(QuoteSection).max(40).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type UpdateContractInput = z.infer<typeof UpdateContractInput>;

/** Sent with the signed PDF (multipart `file`). */
export const SignedContractInput = z.object({ signedOn: day });
export type SignedContractInput = z.infer<typeof SignedContractInput>;

export const CancelContractInput = z.object({ reason: z.string().trim().min(1).max(500) });
export type CancelContractInput = z.infer<typeof CancelContractInput>;

export const ListContractsQuery = z.object({ clientId: id.optional(), status: z.enum(CONTRACT_STATUSES).optional() });
export type ListContractsQuery = z.infer<typeof ListContractsQuery>;

/** REOPEN puts a sent or cancelled contract back to draft, to correct it and send it again. */
export type ContractAction = 'EDIT' | 'SEND' | 'UPLOAD' | 'INVOICE' | 'REOPEN' | 'CANCEL';

export interface ContractView {
  id: string;
  /** C-0001 */
  number: string;
  clientId: string;
  clientName: string;
  quotationId: string;
  quotationNumber: string;
  services: string[];
  contactId: string | null;
  /** Safe label of the contact it goes to, e.g. "Decision maker". */
  contactLabel: string | null;
  /** The client's contacts with an email, to pick from on a draft; empty otherwise. */
  contacts: Array<{ id: string; label: string }>;
  status: ContractStatus;
  startsOn: string | null;
  months: number | null;
  clauses: QuoteSection[];
  /** The terms were changed for this contract, so later changes to the standard terms do not reach it. */
  ownClauses: boolean;
  currency: string;
  gstPercent: string | null;
  /** Admin, the client's PM and whoever made the quotation. */
  subtotal?: string;
  tax?: string;
  total?: string;
  madeByName: string | null;
  createdAt: string;
  sentAt: string | null;
  sentByName: string | null;
  signedOn: string | null;
  signedAt: string | null;
  signedUploadedByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** Invoice requests asked for from this contract that the viewer may open. */
  invoices: Array<{ id: string; status: BillingStatus }>;
  can: ContractAction[];
}

/** Contract number as printed: C-0001. */
export const contractNumber = (n: number) => `C-${String(n).padStart(4, '0')}`;

/** Email sent with the contract PDF. */
export function contractEmail(input: { number: string; contactName: string | null; companyName: string }): { subject: string; body: string } {
  return {
    subject: `Contract ${input.number} from SySpree Digital`,
    body: [
      `Dear ${input.contactName || 'Sir/Madam'},`,
      '',
      'Thank you for choosing SySpree Digital.',
      '',
      `Please find attached contract ${input.number} for ${input.companyName}. Kindly check it, sign the last page and send the signed PDF back by replying to this email.`,
      '',
      'If anything needs to change, just reply and tell us.',
      '',
      'Regards,',
      'Team SySpree',
      'SySpree Digital Pvt. Limited',
      'www.syspree.com',
    ].join('\n'),
  };
}
