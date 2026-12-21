// Social Media Tracker (PRD 1.5): each post moves through the Social Media team's flow, one step at a
// time. Client approvals wait on the client; the designer makes it, the reviewer checks it.
import { z } from 'zod';

export const SOCIAL_STEPS = [
  { key: 'CONTENT_PLAN', label: 'Content plan' },
  { key: 'CHECKLIST', label: 'Checklist' },
  { key: 'PLAN_APPROVAL', label: 'Plan approval (client)' },
  { key: 'DESIGN', label: 'Design' },
  { key: 'INTERNAL_REVIEW', label: 'Internal review' },
  { key: 'CREATIVE_APPROVAL', label: 'Creative approval (client)' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'POSTED', label: 'Scheduled / Posted' },
] as const;
export type SocialStep = (typeof SOCIAL_STEPS)[number]['key'];
export const SOCIAL_STEP_KEYS = SOCIAL_STEPS.map((s) => s.key) as [SocialStep, ...SocialStep[]];
export const SOCIAL_STEP_LABELS = Object.fromEntries(SOCIAL_STEPS.map((s) => [s.key, s.label])) as Record<SocialStep, string>;

/** Steps waiting on the client. */
export const SOCIAL_CLIENT_STEPS: readonly SocialStep[] = ['PLAN_APPROVAL', 'CREATIVE_APPROVAL'];

/**
 * Where a post may go from each step. Forward is the next step; "back" is a send-back with a note:
 * the client asks for plan changes (back to Content plan), the reviewer sends the design back to the
 * designer, and the client asks for creative changes (back to Internal review, decided by the team).
 */
export const SOCIAL_MOVES: Record<SocialStep, { next: SocialStep | null; nextLabel: string | null; back: SocialStep | null; backLabel: string | null }> = {
  CONTENT_PLAN: { next: 'CHECKLIST', nextLabel: 'Plan ready', back: null, backLabel: null },
  CHECKLIST: { next: 'PLAN_APPROVAL', nextLabel: 'Send plan to client', back: 'CONTENT_PLAN', backLabel: 'Back to plan' },
  PLAN_APPROVAL: { next: 'DESIGN', nextLabel: 'Client approved plan', back: 'CONTENT_PLAN', backLabel: 'Client asked for changes' },
  DESIGN: { next: 'INTERNAL_REVIEW', nextLabel: 'Send for review', back: null, backLabel: null },
  INTERNAL_REVIEW: { next: 'CREATIVE_APPROVAL', nextLabel: 'Send to client', back: 'DESIGN', backLabel: 'Send back to design' },
  CREATIVE_APPROVAL: { next: 'APPROVED', nextLabel: 'Client approved', back: 'INTERNAL_REVIEW', backLabel: 'Client asked for changes' },
  APPROVED: { next: 'POSTED', nextLabel: 'Scheduled / posted', back: null, backLabel: null },
  POSTED: { next: null, nextLabel: null, back: 'APPROVED', backLabel: 'Not posted yet' },
};

/**
 * Planning window (decided by Vedika on 21 Dec 2026): a month's posts are planned in the month
 * before, from the 15th to its last day, so January posts run 15 to 31 December. By the last day
 * every post is client-approved and scheduled.
 */
export const SOCIAL_PLAN_START_DAY = 15;
export function socialWindow(month: string): { start: string; deadline: string } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  const mm = String(pm).padStart(2, '0');
  return { start: `${py}-${mm}-${String(SOCIAL_PLAN_START_DAY).padStart(2, '0')}`, deadline: `${py}-${mm}-${String(last).padStart(2, '0')}` };
}

/** The IST calendar day of an instant, as YYYY-MM-DD. */
export const istDayOf = (iso: string | Date) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);

/**
 * late: not scheduled yet and past its due date (or the window's last day when it has none).
 * scheduleToday: the client approved it, so it is scheduled the same day; scheduleLate when that day passed.
 */
export function socialFlags(p: { month: string; step: SocialStep; dueDate: string | null; stepAt: string }, today: string) {
  const finish = p.dueDate ?? socialWindow(p.month).deadline;
  const open = p.step !== 'POSTED';
  return {
    finish,
    late: open && today > finish,
    scheduleToday: p.step === 'APPROVED',
    scheduleLate: p.step === 'APPROVED' && istDayOf(p.stepAt) < today,
  };
}

/** When each person hears about their Social Media posts (Settings, or the tracker). */
export const SOCIAL_REMIND_DAYS = [0, 1, 2, 3] as const;
export const SocialReminderInput = z.object({
  hour: z.number().int().min(7).max(21).nullable(),
  days: z.number().int().min(0).max(3),
});
export type SocialReminderInput = z.infer<typeof SocialReminderInput>;
export interface SocialReminderView {
  /** Hour of the day (IST) for the daily reminder; null means off. */
  hour: number | null;
  /** How many days before the due date posts start showing in it. */
  days: number;
}

export const SOCIAL_KINDS = ['STATIC', 'CAROUSEL', 'REEL', 'STORY', 'OTHER'] as const;
export type SocialKind = (typeof SOCIAL_KINDS)[number];
export const SOCIAL_KIND_LABELS: Record<SocialKind, string> = { STATIC: 'Static', CAROUSEL: 'Carousel', REEL: 'Reel', STORY: 'Story', OTHER: 'Other' };

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month: use YYYY-MM');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD');
const ref = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().max(max);

export const SocialMonthQuery = z.object({ month: month.optional() });
export type SocialMonthQuery = z.infer<typeof SocialMonthQuery>;

const fields = {
  title: text(200).min(1, 'title: required'),
  kind: z.enum(SOCIAL_KINDS),
  designerId: ref.nullable().optional(),
  reviewerId: ref.nullable().optional(),
  dueDate: day.nullable().optional(),
  postOn: day.nullable().optional(),
  link: z.string().trim().url().max(500).nullable().optional().or(z.literal('').transform(() => null)),
  note: text(1000).nullable().optional(),
  /** What the client asked for (usually on WhatsApp): a topic, a date, a change. */
  clientRequest: text(500).nullable().optional(),
};

export const CreateSocialPostInput = z.object({ month, clientId: ref, ...fields, kind: z.enum(SOCIAL_KINDS).optional() });
export type CreateSocialPostInput = z.infer<typeof CreateSocialPostInput>;

export const UpdateSocialPostInput = z
  .object({ clientId: ref, ...fields })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type UpdateSocialPostInput = z.infer<typeof UpdateSocialPostInput>;

/** Move one step: `next`, or `back` with a note saying what to change. */
export const SocialMoveInput = z
  .object({ to: z.enum(SOCIAL_STEP_KEYS), note: text(500).optional() })
  .strict();
export type SocialMoveInput = z.infer<typeof SocialMoveInput>;

export const SocialReportInput = z.object({ clientId: ref, month, sent: z.boolean() });
export type SocialReportInput = z.infer<typeof SocialReportInput>;

export interface SocialMoveView {
  from: SocialStep;
  to: SocialStep;
  at: string;
  byName: string | null;
  note: string | null;
}

export interface SocialPostView {
  id: string;
  month: string;
  clientId: string;
  clientName: string;
  title: string;
  kind: SocialKind;
  step: SocialStep;
  stepAt: string;
  designerId: string | null;
  designerName: string | null;
  reviewerId: string | null;
  reviewerName: string | null;
  dueDate: string | null;
  postOn: string | null;
  link: string | null;
  note: string | null;
  clientRequest: string | null;
  clientRequestAt: string | null;
  /** Every move, newest last. */
  history: SocialMoveView[];
}

export interface SocialReportView {
  clientId: string;
  sentAt: string;
  sentByName: string | null;
}

export interface SocialMonthView {
  month: string;
  /** This month's posts, plus earlier months' posts not yet posted. */
  posts: SocialPostView[];
  reports: SocialReportView[];
  clients: Array<{ id: string; name: string }>;
  people: Array<{ id: string; name: string }>;
}
