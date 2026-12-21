// Client report reminders (added 18 Dec 2026): each project can send the client a weekly or a
// monthly report on a set day; the PM and the project's team are reminded until it is marked sent.
import { z } from 'zod';

export const REPORT_FREQUENCIES = ['WEEKLY', 'MONTHLY'] as const;
export type ReportFrequency = (typeof REPORT_FREQUENCIES)[number];
export const REPORT_FREQUENCY_LABELS: Record<ReportFrequency, string> = { WEEKLY: 'Weekly report', MONTHLY: 'Monthly report' };
export const WEEKDAY_LABELS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export const MarkReportSentInput = z.object({ due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
export type MarkReportSentInput = z.infer<typeof MarkReportSentInput>;

const DAY = 86_400_000;
const toTime = (ymd: string) => Date.parse(`${ymd}T00:00:00.000Z`);
const toYmd = (t: number) => new Date(t).toISOString().slice(0, 10);

/** The due date of the period that contains `ymd` or comes next on or after it. */
function dueOnOrAfter(freq: ReportFrequency, day: number, ymd: string): string {
  const t = toTime(ymd);
  if (freq === 'WEEKLY') {
    const dow = ((new Date(t).getUTCDay() + 6) % 7) + 1; // 1 = Monday
    const ahead = (day - dow + 7) % 7;
    return toYmd(t + ahead * DAY);
  }
  const d = new Date(t);
  const inMonth = (y: number, m: number) => {
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return Date.UTC(y, m, Math.min(day, last));
  };
  const thisMonth = inMonth(d.getUTCFullYear(), d.getUTCMonth());
  return toYmd(thisMonth >= t ? thisMonth : inMonth(d.getUTCFullYear(), d.getUTCMonth() + 1));
}

/** The due date just before `ymd` (strictly earlier), or empty when none in reach. */
function latestBefore(freq: ReportFrequency, day: number, ymd: string): string {
  let probe = toYmd(toTime(ymd) - (freq === 'WEEKLY' ? 7 : 32) * DAY);
  let last = '';
  for (let i = 0; i < 4; i++) {
    const due = dueOnOrAfter(freq, day, probe);
    if (due >= ymd) break;
    last = due;
    probe = toYmd(toTime(due) + DAY);
  }
  return last;
}

export interface ReportStatus {
  /** The next report not marked sent yet, on or after today. */
  due: string;
  daysLeft: number;
  /** The report before it, when it was never marked sent (missed). */
  missed: string | null;
}

/**
 * Where a project's report stands today. `sentFor` is the due date last marked sent: a report
 * marked sent early moves the next due date on to the following period.
 */
export function reportStatus(freq: ReportFrequency, day: number, today: string, sentFor: string | null): ReportStatus {
  let due = dueOnOrAfter(freq, day, today);
  if (sentFor && sentFor >= due) due = dueOnOrAfter(freq, day, toYmd(toTime(sentFor) + DAY));
  const prev = latestBefore(freq, day, today);
  const missed = prev && (!sentFor || sentFor < prev) ? prev : null;
  return { due, daysLeft: Math.round((toTime(due) - toTime(today)) / DAY), missed };
}

/** Valid day for the frequency: 1-7 (Monday-Sunday) weekly, 1-31 monthly (short months use their last day). */
export const validReportDay = (freq: ReportFrequency, day: number) => Number.isInteger(day) && day >= 1 && day <= (freq === 'WEEKLY' ? 7 : 31);
