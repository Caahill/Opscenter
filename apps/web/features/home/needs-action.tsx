import type { MyNudgesView } from '@opshub/shared';
import { hrs } from '@/features/daily-log/hrs';
import { formatDate } from '@/lib/format';

type Tone = 'danger' | 'warning' | 'accent';
interface Action {
  id: string;
  tone: Tone;
  title: string;
  detail: string;
  label: string;
  href: string;
}


/** What the person must do next, worst first: a missed Daily Log, today's log, the week plan, late hand-offs, a waiting queue. */
export function actionsFor(n: MyNudgesView): Action[] {
  const out: Action[] = [];
  if (n.prevMinutes < n.prevGoal) {
    out.push({
      id: 'prev',
      tone: 'danger',
      title: `Daily Log for ${formatDate(n.prevDay)} is not complete`,
      detail: `${hrs(n.prevMinutes)} of ${hrs(n.prevGoal)} logged.`,
      label: 'Fill now',
      href: `/daily-log?day=${n.prevDay}`,
    });
  }
  if (n.workingDay && !n.onLeave && n.todayMinutes < n.todayGoal) {
    out.push({
      id: 'today',
      tone: 'warning',
      title: n.todayMinutes ? `${hrs(n.todayGoal - n.todayMinutes)} left in today's Daily Log` : "Today's Daily Log is empty",
      detail: `${hrs(n.todayMinutes)} of ${hrs(n.todayGoal)} logged so far.`,
      label: 'Log my work',
      href: '/daily-log',
    });
  }
  if (!n.hasPlan) {
    out.push({ id: 'plan', tone: 'warning', title: 'Your week has no plan yet', detail: 'Add your priorities so your team knows what you are on.', label: 'Plan my week', href: '/weekly-plan' });
  }
  // Left out for roles that do not see task titles (HR).
  const stuck = n.stuck ?? [];
  if (stuck.length) {
    const c = stuck.length;
    out.push({ id: 'stuck', tone: 'danger', title: `${c} ${c === 1 ? 'task you gave is' : 'tasks you gave are'} 3 or more days late`, detail: 'Check with the person or move the date.', label: 'See them', href: '/my-tasks?tab=assigned' });
  }
  const queue = n.staleQueues.find((q) => q.mine);
  if (queue) {
    out.push({ id: 'queue', tone: 'accent', title: `${queue.count} ${queue.count === 1 ? 'task is' : 'tasks are'} waiting in the ${queue.teamName} queue`, detail: 'Nobody has taken them for over a day.', label: 'Open team queue', href: '/my-tasks?tab=queue' });
  }
  return out;
}
