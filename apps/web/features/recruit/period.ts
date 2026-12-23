// Recruitment filters live in the address, so a view can be bookmarked or shared inside HR.
import { DEFAULT_TIMEZONE, todayIn } from '@opshub/shared';

export type Search = Record<string, string | undefined>;

/** The whole month: interviews already booked for later this month count too. */
export function monthOf(today: string): { from: string; to: string } {
  const [y, m] = today.split('-').map(Number);
  return { from: `${today.slice(0, 7)}-01`, to: new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10) };
}

/** This month until someone picks another period; period=all means no dates. */
export function periodOf(s: Search): { from: string; to: string } {
  const today = todayIn(DEFAULT_TIMEZONE);
  if (s.period === 'all') return { from: '', to: '' };
  if (s.from || s.to) return { from: s.from ?? '', to: s.to ?? '' };
  return monthOf(today);
}

export function toQuery(values: Search): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v) q.set(k, v);
  return q.toString();
}
