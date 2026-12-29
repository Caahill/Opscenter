// Sales incentives (PRD 4.10, added 29 Dec 2026, asked for by Vedika): part of the invoice request. Admin
// sets a % per service; the sales person earns it on the invoice amount before GST once the client pays.
import { z } from 'zod';
import { DEPARTMENTS, type BillingStatus, type Department } from './enums';

/** Work out from the invoice request: waiting for the client's payment, ready to pay out, or paid out. */
export const INCENTIVE_STATES = ['EXPECTED', 'READY', 'PAID_OUT'] as const;
export type IncentiveState = (typeof INCENTIVE_STATES)[number];
export const INCENTIVE_STATE_LABELS: Record<IncentiveState, string> = {
  EXPECTED: 'Client has not paid yet',
  READY: 'Ready to pay out',
  PAID_OUT: 'Paid out',
};

const id = z.string().min(1).max(64);
/** Above 0, up to 100, at most 2 decimals. */
export const IncentivePercent = z
  .string()
  .trim()
  .regex(/^\d{1,3}(\.\d{1,2})?$/, 'must be a number like 5 or 7.5')
  .refine((v) => Number(v) > 0 && Number(v) <= 100, { message: 'must be above 0 and up to 100' });

/** The services: every department but the sales and onboarding ones. */
export const INCENTIVE_DEPARTMENTS: Department[] = DEPARTMENTS.filter((d) => d !== 'PRE_SALES' && d !== 'ONBOARDING');
export const IncentiveRateParam = z.enum(DEPARTMENTS);

/** null: no incentive on this service. */
export const SetIncentiveRateInput = z.object({ percent: IncentivePercent.nullable() });
export type SetIncentiveRateInput = z.infer<typeof SetIncentiveRateInput>;

/** Admin corrects one invoice request: who earns it and the %; `userId: null` means no incentive. */
export const SetIncentiveInput = z.object({ userId: id.nullable(), percent: IncentivePercent.nullable() });
export type SetIncentiveInput = z.infer<typeof SetIncentiveInput>;

export const PayOutIncentivesInput = z.object({ ids: z.array(id).min(1).max(200), paidOut: z.boolean() });
export type PayOutIncentivesInput = z.infer<typeof PayOutIncentivesInput>;

export const ListIncentivesQuery = z.object({ state: z.enum(INCENTIVE_STATES).optional(), userId: id.optional() });
export type ListIncentivesQuery = z.infer<typeof ListIncentivesQuery>;

export interface IncentiveRateView {
  department: Department;
  percent: string | null;
}

export interface IncentiveView {
  id: string;
  billingRequestId: string;
  /** The viewer may open that request (a sales person only when they asked for it). */
  canOpen: boolean;
  clientName: string;
  department: Department;
  userId: string;
  userName: string | null;
  /** The invoice amount it is worked out on, before GST. */
  base: string;
  currency: string;
  /** null until Admin sets a % for the service. */
  percent: string | null;
  amount: string | null;
  state: IncentiveState;
  requestStatus: BillingStatus;
  clientPaidAt: string | null;
  paidOutAt: string | null;
  createdAt: string;
}

/** What one person has coming, per currency. */
export interface IncentiveTotalView {
  userId: string;
  userName: string | null;
  currency: string;
  expected: string;
  ready: string;
}

export interface IncentivesView {
  rows: IncentiveView[];
  totals: IncentiveTotalView[];
}
