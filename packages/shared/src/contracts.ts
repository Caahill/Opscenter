// Contracts (PRD 4.9, added 29 Dec 2026, asked for by Vedika): a won quotation makes a contract with its
// scope and prices. It is emailed as a PDF with a private link to sign it online; or the client sends it
// back signed and that PDF is uploaded. The invoice request starts from it.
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

/** How long a signing link works, and how long the client can get their copy after signing. */
export const SIGN_LINK_DAYS = 30;
/** Size of the signature box; drawn points are whole numbers inside it. */
export const SIGN_BOX = { w: 600, h: 200 } as const;
/** The secret from the link. Always sent in the body, never in a web address our servers see. */
const token = z.string().regex(/^[\w-]{43}$/);
export const SignLinkInput = z.object({ token });
export type SignLinkInput = z.infer<typeof SignLinkInput>;

const point = z.tuple([z.number().int().min(0).max(SIGN_BOX.w), z.number().int().min(0).max(SIGN_BOX.h)]);
export const SignContractInput = z.object({
  token,
  // The PDF's font has Latin letters only.
  name: z.string().trim().min(2).max(100).regex(/^[\x20-\x7E\xA0-\xFF]+$/, 'Type your name in English letters'),
  jobTitle: z.string().trim().max(100).regex(/^[\x20-\x7E\xA0-\xFF]*$/, 'Type your job title in English letters').optional(),
  agree: z.literal(true),
  /** The drawn signature, one list of points per stroke; null signs with the typed name. */
  strokes: z.array(z.array(point).min(1).max(1500)).min(1).max(80).nullable(),
});
export type SignContractInput = z.infer<typeof SignContractInput>;

/** What the client's signing page gets: this one contract, nothing else. */
export interface SigningView {
  number: string;
  companyName: string;
  services: string[];
  signed: boolean;
  /** YYYY-MM-DD */
  signedOn: string | null;
  linkExpiresAt: string;
}

export const ListContractsQuery = z.object({ clientId: id.optional(), status: z.enum(CONTRACT_STATUSES).optional() });
export type ListContractsQuery = z.infer<typeof ListContractsQuery>;

/**
 * REOPEN puts a sent or cancelled contract back to draft, to correct it and send it again.
 * LINK emails a new signing link; the old one stops working.
 */
export type ContractAction = 'EDIT' | 'SEND' | 'LINK' | 'UPLOAD' | 'INVOICE' | 'REOPEN' | 'CANCEL';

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
  /** The client signed through the link. */
  signedOnline: boolean;
  /** Until when the link to sign works; null when there is none. */
  signLinkExpiresAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** Invoice requests asked for from this contract that the viewer may open. */
  invoices: Array<{ id: string; status: BillingStatus }>;
  can: ContractAction[];
}

/** Contract number as printed: C-0001. */
export const contractNumber = (n: number) => `C-${String(n).padStart(4, '0')}`;

const REGARDS = ['Regards,', 'Team SySpree', 'SySpree Digital Pvt. Limited', 'www.syspree.com'];

/** The private page where the client signs. The secret sits after the #, which browsers never send to a server. */
export const signingUrl = (appUrl: string, secret: string) => `${appUrl.replace(/\/$/, '')}/sign#${secret}`;

/** Email with a fresh signing link, for a contract that is already sent. */
export function signLinkEmail(input: { number: string; contactName: string | null; companyName: string; link: string }): { subject: string; body: string } {
  return {
    subject: `Sign contract ${input.number} from SySpree Digital`,
    body: [
      `Dear ${input.contactName || 'Sir/Madam'},`,
      '',
      `You can read and sign contract ${input.number} for ${input.companyName} online here:`,
      input.link,
      '',
      `No account is needed. The link works for ${SIGN_LINK_DAYS} days and replaces any earlier one. Please do not forward it: anyone who has it can sign.`,
      '',
      'If anything needs to change, just reply and tell us.',
      '',
      ...REGARDS,
    ].join('\n'),
  };
}

/** Email sent with the contract PDF. */
export function contractEmail(input: { number: string; contactName: string | null; companyName: string; link: string }): { subject: string; body: string } {
  return {
    subject: `Contract ${input.number} from SySpree Digital`,
    body: [
      `Dear ${input.contactName || 'Sir/Madam'},`,
      '',
      'Thank you for choosing SySpree Digital.',
      '',
      `Please find attached contract ${input.number} for ${input.companyName}. Kindly check it, then sign it online here:`,
      input.link,
      '',
      `No account is needed. The link works for ${SIGN_LINK_DAYS} days. Please do not forward it: anyone who has it can sign.`,
      '',
      'You can also sign the last page by hand and send the signed PDF back by replying to this email.',
      '',
      'If anything needs to change, just reply and tell us.',
      '',
      ...REGARDS,
    ].join('\n'),
  };
}
