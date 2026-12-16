// Content Tracker helpers (PRD 1.5): counting, next step and days with the client, as in Loop.
import { CONTENT_STEP_KEYS, CONTENT_STEPS, type ContentItemView, type ContentStep } from '@opshub/shared';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
export const shortMonth = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1]!;
export function shiftMonth(ym: string, by: number) {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

export const isDone = (r: ContentItemView) => !!r.steps.completed;
/** The first step not ticked yet; null once Done is ticked. */
export const nextStep = (r: ContentItemView): ContentStep | null => (isDone(r) ? null : (CONTENT_STEP_KEYS.find((k) => !r.steps[k]) ?? null));
export const stepInfo = (k: ContentStep) => CONTENT_STEPS.find((s) => s.key === k)!;
/** Units for the target: a blog is one, pages count each page. */
export const units = (r: ContentItemView) => (r.kind === 'BLOG' ? 1 : r.qty);
export const doneUnits = (r: ContentItemView) => (isDone(r) ? units(r) : r.kind === 'BLOG' ? 0 : r.done);

const DAY = 86_400_000;
/** Days with the client: since Images was ticked, while Approval is the next step. */
export function waitingDays(r: ContentItemView, now = Date.now()) {
  if (nextStep(r) !== 'approval' || !r.steps.images) return 0;
  return Math.floor((now - Date.parse(r.steps.images)) / DAY);
}
export const isLate = (r: ContentItemView, today: string) => !isDone(r) && !r.hold && !!r.dueDate && r.dueDate < today;

export function tally(rows: ContentItemView[]) {
  const live = rows.filter((r) => !r.hold);
  const target = live.reduce((n, r) => n + units(r), 0);
  const done = live.reduce((n, r) => n + doneUnits(r), 0);
  return { target, done, pending: target - done, hold: rows.length - live.length };
}

const fmt = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
export const dayMonth = (iso: string) => fmt.format(new Date(`${iso}T00:00:00Z`));
