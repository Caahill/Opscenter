// What Home says about your day, worked out from the numbers the API sent. Plain functions, tested.
import type { MisDayView, MyNudgesView } from './api-types-work';

const DAY_MS = 86_400_000;
export const daysLate = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY_MS);

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const word = (n: number) => WORDS[n] ?? String(n);

/** Working days before today this week that need filling, and how many are complete. */
export function homeWeekLog(days: MisDayView[], today: string) {
  const due = days.filter((d) => d.date < today && d.target > 0);
  return { due: due.length, filled: due.filter((d) => d.minutes >= d.target).length, open: due.filter((d) => d.minutes < d.target) };
}

/** "Here is your day. Two days need filling and two tasks are late." */
export function homeSentence(openDays: number, late: number): string {
  const parts = [
    openDays ? `${word(openDays).toLowerCase()} ${openDays === 1 ? 'day needs' : 'days need'} filling` : null,
    late ? `${word(late).toLowerCase()} ${late === 1 ? 'task is' : 'tasks are'} late` : null,
  ].filter((p): p is string => !!p);
  if (!parts.length) return 'Here is your day. You are up to date.';
  const text = parts.join(' and ');
  return `Here is your day. ${text[0]!.toUpperCase()}${text.slice(1)}.`;
}

/** How late your oldest open task is, in days; 0 when nothing is late. */
export const oldestLate = (n: MyNudgesView) => Math.max(0, ...n.tasks.filter((t) => t.when === 'overdue' && t.dueDate).map((t) => daysLate(t.dueDate!, n.today)));
