// The everyday questions Ops Hub can answer without AI, from live data the person may see. Used by the
// search box at the top and by Ask Ops Hub on Home. Null means it is not one of them.
import { formatPodTime, type CapacityView, type PodNowView } from '@opshub/shared';
import { LOG_DRAFT_KEY, readLogText } from '@/features/daily-log/log-draft';
import { getJson } from '@/lib/client';

export interface AskCan {
  /** May open Capacity. */
  capacity: boolean;
  /** Has a Daily Log and tasks of their own. */
  log: boolean;
}
export type Answer = { go: string } | { text: string; href: string };

async function pods(): Promise<string> {
  const now = await getJson<PodNowView[]>('/pods/now');
  const free = now.filter((p) => p.state === 'FREE' && p.until);
  if (free.length) return `${free.map((p) => `${p.spaceName} is free until ${formatPodTime(p.until!)}`).join('. ')}.`;
  const next = now.filter((p) => p.nextFreeAt).sort((a, b) => a.nextFreeAt!.localeCompare(b.nextFreeAt!))[0];
  if (next) return `No pod is free. ${next.spaceName} is next, at ${formatPodTime(next.nextFreeAt!)}.`;
  return now.some((p) => p.state === 'BOOKED') ? 'No pod is free for the rest of today.' : 'The pods are closed now.';
}

async function whoIsFree(): Promise<string> {
  const c = await getJson<CapacityView>('/capacity');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const people = c.teams
    .flatMap((t) => t.members)
    .map((m) => {
      const d = m.days.find((x) => x.date === today);
      return { name: m.name, free: d ? Math.round((d.availableH - d.assignedH) * 10) / 10 : 0 };
    })
    .filter((m) => m.free > 0)
    .sort((a, b) => b.free - a.free || a.name.localeCompare(b.name));
  if (!people.length) return 'Nobody has free hours today.';
  const more = people.length - 6;
  return `${people.slice(0, 6).map((p) => `${p.name} (${p.free}h)`).join(', ')}${more > 0 ? ` and ${more} more` : ''}.`;
}

/** Which question this is, or null. Cheap, so the search box can check on every key. */
export function askKind(q: string, can: AskCan): 'log' | 'plan' | 'overdue' | 'pods' | 'free' | null {
  if (can.log && readLogText(q)?.minutes) return 'log';
  if (can.log && /^plan (my|the) week/i.test(q.trim())) return 'plan';
  if (can.log && /^(what|which|show).*(overdue|late)\b/i.test(q.trim())) return 'overdue';
  if (/\b(pod|room|conference)s?\b.*\bfree\b|\bfree\b.*\b(pod|room|conference)s?\b/i.test(q)) return 'pods';
  if (can.capacity && /^who.*\b(free|has (room|time))\b/i.test(q.trim())) return 'free';
  return null;
}

export async function ask(q: string, can: AskCan): Promise<Answer | null> {
  const failed = 'That did not load. Try again.';
  switch (askKind(q, can)) {
    case 'log':
      window.sessionStorage.setItem(LOG_DRAFT_KEY, JSON.stringify(readLogText(q)));
      return { go: '/daily-log' };
    case 'plan':
      return { go: '/weekly-plan' };
    case 'overdue':
      return { go: '/my-tasks?filter=overdue' };
    case 'pods':
      return { text: await pods().catch(() => failed), href: '/pods' };
    case 'free':
      return { text: await whoIsFree().catch(() => failed), href: '/capacity' };
    default:
      return null;
  }
}
