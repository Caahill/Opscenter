// Shared by the Weekly Plan page (server) and its controls (client).
import type { PlanItemView } from '@opshub/shared';
import type { ChipTone } from '@opshub/ui';
import { hrs } from '@/features/daily-log/hrs';
const dayName = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
/** "Thu 10 Dec". */
export const fmtDay = (d: string) => dayName.format(new Date(`${d}T00:00:00.000Z`));

export const STATUS_LABEL: Record<string, string> = { NOT_STARTED: 'To do', ACTIVE: 'In progress', DONE: 'Done', WAITING_ON_CLIENT: 'Waiting on client', ON_HOLD: 'On hold', STOPPED: 'Stopped' };

/** Extra note on a card: hours in the MIS, or "not worked on" once the week is over. */
export function flag(it: PlanItemView, over: boolean): { text: string; tone: ChipTone } | null {
  if (it.state === 'done') return it.minutes ? { text: `${hrs(it.minutes)} in MIS`, tone: 'success' } : null;
  if (it.state === 'wip') return { text: over ? 'Not finished' : it.minutes ? `${hrs(it.minutes)} in MIS` : 'In progress', tone: over ? 'warning' : 'accent' };
  if (it.state === 'missed') return { text: 'Not worked on · no MIS', tone: 'danger' };
  return null;
}

const shortDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** "14 Dec". */
export const fmtShort = (d: string) => shortDay.format(new Date(`${d}T00:00:00.000Z`));
