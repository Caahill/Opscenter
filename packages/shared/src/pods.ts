// Pods (PRD 9, 29 Dec 2026): the office spaces (Conference Room, Pod 1, Pod 2) used for interviews and
// meetings. Times are stored in UTC and shown in India time. India has no daylight saving, so an India
// wall time is always UTC+05:30.
import { z } from 'zod';
import { dayDate } from './capacity';
import { istDayOf } from './social';

export const POD_TIMEZONE = 'Asia/Kolkata';
/** Office holidays for the pods are the India office's (Holiday.location). */
export const POD_LOCATION = 'IN';
export const POD_OPEN = '09:30';
export const POD_CLOSE = '18:30';
/** Bookings start and end on a quarter hour. */
export const POD_STEP_MIN = 15;
export const POD_MAX_MIN = 9 * 60;
export const POD_LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240] as const;

export const POD_KINDS = ['INTERVIEW', 'MEETING'] as const;
export type PodKind = (typeof POD_KINDS)[number];
export const POD_KIND_LABELS: Record<PodKind, string> = { INTERVIEW: 'Interview', MEETING: 'Meeting' };

const IST_MS = 330 * 60_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** The UTC instant of an India date (YYYY-MM-DD) and time (HH:mm). */
export const istAt = (day: string, hhmm: string): Date => new Date(`${day}T${hhmm}:00+05:30`);
/** The India time of an instant, HH:mm. */
export const istTimeOf = (d: Date): string => new Date(d.getTime() + IST_MS).toISOString().slice(11, 16);
/** Minutes since India midnight. */
export const istMinutes = (d: Date): number => Math.floor((d.getTime() + IST_MS) / 60_000) % 1440;
/** "3:00 PM" in India time. */
export function formatPodTime(d: Date | string): string {
  const m = istMinutes(typeof d === 'string' ? new Date(d) : d);
  const h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m % 60)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Monday to Friday. Office holidays are checked separately. */
export const isPodWeekday = (day: string): boolean => {
  const w = dayDate(day).getUTCDay();
  return w >= 1 && w <= 5;
};
export const podDayBounds = (day: string) => ({ opens: istAt(day, POD_OPEN), closes: istAt(day, POD_CLOSE) });

/** The weekday n working days (Mon to Fri) after or before day; n = 0 gives day itself if it is a weekday, else the next one. */
export function shiftPodDay(day: string, n: number): string {
  let d = dayDate(day);
  const step = n < 0 ? -1 : 1;
  const ymdOf = (x: Date) => x.toISOString().slice(0, 10);
  if (n === 0) {
    while (!isPodWeekday(ymdOf(d))) d = new Date(d.getTime() + 86_400_000);
    return ymdOf(d);
  }
  let left = Math.abs(n);
  while (left > 0) {
    d = new Date(d.getTime() + step * 86_400_000);
    if (isPodWeekday(ymdOf(d))) left--;
  }
  return ymdOf(d);
}

/**
 * Why a booking from startsAt to endsAt cannot be made, or null when the window is fine: one India
 * weekday, inside office hours, on quarter hours. Office holidays and clashes are checked by the API.
 */
export function podWindowProblem(startsAt: Date, endsAt: Date): string | null {
  if (!(endsAt.getTime() > startsAt.getTime())) return 'The end must be after the start';
  const day = istDayOf(startsAt);
  if (istDayOf(new Date(endsAt.getTime() - 1)) !== day) return 'A booking must start and end on the same day';
  if (!isPodWeekday(day)) return 'Pods can be booked Monday to Friday only';
  const { opens, closes } = podDayBounds(day);
  if (startsAt < opens || endsAt > closes) return `Pods can be booked from ${formatPodTime(opens)} to ${formatPodTime(closes)} India time`;
  if (istMinutes(startsAt) % POD_STEP_MIN || istMinutes(endsAt) % POD_STEP_MIN || startsAt.getUTCSeconds() || endsAt.getUTCSeconds() || startsAt.getUTCMilliseconds() || endsAt.getUTCMilliseconds())
    return 'Pick times on the quarter hour';
  return null;
}

interface Span {
  startsAt: Date;
  endsAt: Date;
}

/** The free stretches between bookings inside [from, to). Bookings may come in any order. */
export function freeGaps(bookings: Span[], from: Date, to: Date): Span[] {
  const sorted = [...bookings].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const out: Span[] = [];
  let cursor = from;
  for (const b of sorted) {
    if (b.endsAt <= cursor) continue;
    if (b.startsAt >= to) break;
    if (b.startsAt > cursor) out.push({ startsAt: cursor, endsAt: b.startsAt });
    if (b.endsAt > cursor) cursor = b.endsAt;
  }
  if (cursor < to) out.push({ startsAt: cursor, endsAt: to });
  return out;
}

export type PodNowState = 'FREE' | 'BOOKED' | 'CLOSED';
export interface PodNow {
  state: PodNowState;
  /** FREE: free until the next booking or closing time. BOOKED: the current booking's end. */
  until: Date | null;
  /** BOOKED: the end of the run of back-to-back bookings, or null when booked until closing time. */
  nextFreeAt: Date | null;
}

/** What one space is doing at `now`, given that day's live bookings. `open` is false on weekends and holidays. */
export function podNow(bookings: Span[], now: Date, opens: Date, closes: Date, open: boolean): PodNow {
  if (!open || now < opens || now >= closes) return { state: 'CLOSED', until: null, nextFreeAt: null };
  const sorted = [...bookings].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const current = sorted.find((b) => b.startsAt <= now && now < b.endsAt);
  if (!current) {
    const next = sorted.find((b) => b.startsAt > now && b.startsAt < closes);
    return { state: 'FREE', until: next ? next.startsAt : closes, nextFreeAt: null };
  }
  const gap = freeGaps(sorted, now, closes)[0];
  return { state: 'BOOKED', until: current.endsAt, nextFreeAt: gap ? gap.startsAt : null };
}

/** "Free until 3:00 PM", "Booked until 3:00 PM, next free at 3:30 PM", "Closed". */
export function podNowText(n: { state: PodNowState; until: string | Date | null; nextFreeAt: string | Date | null }): string {
  if (n.state === 'CLOSED' || !n.until) return 'Closed now';
  if (n.state === 'FREE') return `Free until ${formatPodTime(n.until)}`;
  return n.nextFreeAt ? `Booked until ${formatPodTime(n.until)}, next free at ${formatPodTime(n.nextFreeAt)}` : `Booked until ${formatPodTime(n.until)}, not free again today`;
}

// ---- Inputs ----

const id = z.string().min(1).max(64);
const day = z.string().date();
const at = z.string().datetime({ offset: true });
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'use HH:mm');
const some = <T extends z.ZodRawShape>(shape: T) => z.object(shape).partial().refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export const podMinutes = z.coerce.number().int().min(POD_STEP_MIN).max(POD_MAX_MIN).multipleOf(POD_STEP_MIN);

export const PodDayQuery = z.object({ date: day });
export type PodDayQuery = z.infer<typeof PodDayQuery>;
/** Find a free pod: date, start (India time) and length. `except` leaves out one booking, or an interview's booking, when moving it. */
export const PodFreeQuery = z.object({ date: day, start: hhmm, minutes: podMinutes, except: id.optional() });
export type PodFreeQuery = z.infer<typeof PodFreeQuery>;

export const CreatePodBookingInput = z.object({ spaceId: id, kind: z.enum(POD_KINDS), startsAt: at, endsAt: at });
export type CreatePodBookingInput = z.infer<typeof CreatePodBookingInput>;
export const UpdatePodBookingInput = some({ spaceId: id, kind: z.enum(POD_KINDS), startsAt: at, endsAt: at });
export type UpdatePodBookingInput = z.infer<typeof UpdatePodBookingInput>;

const spaceName = z.string().trim().min(1).max(60);
export const CreatePodSpaceInput = z.object({ name: spaceName });
export type CreatePodSpaceInput = z.infer<typeof CreatePodSpaceInput>;
export const UpdatePodSpaceInput = some({ name: spaceName, active: z.boolean(), sortOrder: z.number().int().min(0).max(1000) });
export type UpdatePodSpaceInput = z.infer<typeof UpdatePodSpaceInput>;

// ---- Views ----

export interface PodSpaceView {
  id: string;
  name: string;
  active: boolean;
  sortOrder: number;
}

export interface PodBookingView {
  id: string;
  spaceId: string;
  spaceName: string;
  startsAt: string;
  endsAt: string;
  kind: PodKind;
  bookedById: string;
  bookedByName: string | null;
  /** Booked from HR Recruitment for an interview; its time changes only with the interview. */
  fromInterview: boolean;
  /** HR and Admin only. */
  interviewId?: string | null;
  /** HR and Admin only. */
  candidateName?: string | null;
  /** The viewer booked it, or is an Admin. */
  canChange: boolean;
}

export interface PodDayView {
  date: string;
  /** Monday to Friday and not an office holiday. */
  open: boolean;
  holiday: string | null;
  opens: string;
  closes: string;
  spaces: PodSpaceView[];
  bookings: PodBookingView[];
}

export interface PodNowView {
  spaceId: string;
  spaceName: string;
  state: PodNowState;
  until: string | null;
  nextFreeAt: string | null;
  /** The viewer asked to be told when it is free. */
  watching: boolean;
}

export interface PodFreeView {
  date: string;
  startsAt: string;
  endsAt: string;
  /** Why nothing can be booked then (weekend, holiday, outside hours), or null. */
  closedReason: string | null;
  spaces: PodSpaceView[];
}

/** Sent to everyone when a booking changes, with the India dates it touched. */
export interface PodsChangedView {
  dates: string[];
}
