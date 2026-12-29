// Add-on requests (PRD 4.7, added 28 Dec 2026, asked for by Vedika): when a client needs more than the
// package gives (e.g. the package has 4 blogs and the SEO team needs 2 more to push rankings), anyone on
// the project asks for an add-on. The people Admin ticks "Gets quotation reminders" (Aayushi) are alerted
// and turn it into a quotation, or mark it not needed. When the quotation is won the person who asked is
// told to go ahead; when it is lost they are told the client said no.
import { z } from 'zod';
import type { Department } from './enums';

export const ADD_ON_STATUSES = ['OPEN', 'QUOTED', 'WON', 'DECLINED'] as const;
export type AddOnStatus = (typeof ADD_ON_STATUSES)[number];
export const ADD_ON_STATUS_LABELS: Record<AddOnStatus, string> = {
  OPEN: 'Waiting for sales',
  QUOTED: 'Quotation made',
  WON: 'Approved, go ahead',
  DECLINED: 'Not going ahead',
};

const text = (max: number) => z.string().trim().min(1).max(max);

export const CreateAddOnInput = z.object({
  /** What is needed, e.g. "Blogs". */
  item: text(80),
  quantity: z.coerce.number().int().min(1).max(500),
  /** Why, e.g. "to push rankings for the main keywords". */
  reason: text(500),
});
export type CreateAddOnInput = z.infer<typeof CreateAddOnInput>;

export const DeclineAddOnInput = z.object({ note: z.string().trim().max(300).optional() });
export type DeclineAddOnInput = z.infer<typeof DeclineAddOnInput>;

export const ListAddOnsQuery = z.object({ status: z.enum(ADD_ON_STATUSES).optional() });
export type ListAddOnsQuery = z.infer<typeof ListAddOnsQuery>;

export interface AddOnView {
  id: string;
  projectId: string;
  clientId: string;
  clientName: string;
  department: Department;
  item: string;
  quantity: number;
  reason: string;
  status: AddOnStatus;
  requestedById: string;
  requestedByName: string | null;
  quotationId: string | null;
  quoteNumber: string | null;
  closeNote: string | null;
  closedAt: string | null;
  createdAt: string;
}
