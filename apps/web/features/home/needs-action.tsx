import type { MyNudgesView } from '@opshub/shared';
import { Button, Card, Chip, Label } from '@opshub/ui';
import Link from 'next/link';
import { hrs } from '@/features/daily-log/hrs';
import { formatDate } from '@/lib/format';
import { Icon, type IconName } from '@/components/icons';

type Tone = 'danger' | 'warning' | 'accent';
interface Action {
  id: string;
  tone: Tone;
  title: string;
  detail: string;
  label: string;
  href: string;
}

const SQUARE: Record<Tone, string> = { danger: 'bg-error/10 text-error', warning: 'bg-[#fff4e5] text-[#c2410c]', accent: 'bg-[#e8f3ff] text-link' };
const ICON: Record<string, IconName> = { prev: 'log', today: 'log', plan: 'week', stuck: 'alert', queue: 'users' };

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

export function NeedsAction({ n, className = 'mb-6' }: { n: MyNudgesView; className?: string }) {
  const actions = actionsFor(n);
  if (!actions.length) {
    return (
      <Card className={`flex items-center gap-3 border-success/40 bg-success/5 ${className}`} data-testid="needs-action">
        <Chip tone="success">All clear</Chip>
        <p className="text-[14.5px]">Your Daily Log and week plan are up to date.</p>
      </Card>
    );
  }
  return (
    <Card className={className} aria-labelledby="needs-action-title" data-testid="needs-action">
      <div className="flex items-center gap-2">
        <Label id="needs-action-title">Needs your action</Label>
        <Chip tone={actions.some((a) => a.tone === 'danger') ? 'danger' : 'warning'}>{actions.length}</Chip>
      </div>
      <ul className="mt-3 divide-y divide-border/60">
        {actions.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-1 last:pb-0">
            <span aria-hidden className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${SQUARE[a.tone]}`}>
              <Icon name={ICON[a.id] ?? 'alert'} size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{a.title}</p>
              <p className="text-[13.5px] text-muted">{a.detail}</p>
            </div>
            <Button asChild size="sm" variant={a.tone === 'danger' ? 'primary' : 'secondary'}>
              <Link href={a.href}>{a.label}</Link>
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
