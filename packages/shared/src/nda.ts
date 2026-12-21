// NDA requests (added 21 Dec 2026, asked for by Vedika): the client's PM or the director asks for an
// NDA, the person who makes NDAs (Extra access "Makes NDAs") uploads the PDF, whoever asked approves
// it, and it is emailed with the PDF to the client contact they picked.
import { z } from 'zod';

export const NDA_STATUSES = ['REQUESTED', 'AWAITING_APPROVAL', 'SENT', 'CANCELLED'] as const;
export type NdaStatus = (typeof NDA_STATUSES)[number];
export const NDA_STATUS_LABELS: Record<NdaStatus, string> = {
  REQUESTED: 'Being made',
  AWAITING_APPROVAL: 'Waiting for approval',
  SENT: 'Sent to client',
  CANCELLED: 'Cancelled',
};

const id = z.string().min(1).max(64);

export const CreateNdaInput = z.object({
  /** The client contact it is emailed to (compose by contact id, AGENTS.md rule 6). */
  contactId: id,
  /** What the NDA maker needs to know: parties, term, anything special. */
  note: z.string().trim().max(2000).optional(),
});
export type CreateNdaInput = z.infer<typeof CreateNdaInput>;

export const NdaChangesInput = z.object({ note: z.string().trim().min(1).max(2000) });
export type NdaChangesInput = z.infer<typeof NdaChangesInput>;

export const ListNdasQuery = z.object({ clientId: id.optional(), status: z.enum(NDA_STATUSES).optional() });
export type ListNdasQuery = z.infer<typeof ListNdasQuery>;

export type NdaAction = 'UPLOAD' | 'APPROVE' | 'CHANGES' | 'CANCEL';

export interface NdaView {
  id: string;
  clientId: string;
  clientName: string;
  /** Safe label of the contact it goes to, e.g. "Decision maker". */
  contactLabel: string | null;
  note: string | null;
  status: NdaStatus;
  requestedById: string;
  requestedByName: string | null;
  fileName: string | null;
  uploadedAt: string | null;
  uploadedByName: string | null;
  changeNote: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  sentAt: string | null;
  createdAt: string;
  can: NdaAction[];
}
