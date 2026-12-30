// My tasks, the Loop way (PRD 1.5 team queue): number cards for today, the team queue,
// tabs for To do, Team queue, I assigned and Done, filter chips, and today's notifications.
import {
  dueLabel,
  todayIn,
  type MeView,
  type MisDayView,
  type NotificationListView,
  type TaskSummaryView,
  type TaskView,
  type TeamView,
  type UserView,
  type WorkLogView,
} from '@opshub/shared';
import { Button, Card, CardTitle, EmptyState, PageHeader } from '@opshub/ui';
import { Icon } from '@/components/icons';
import { StatCard } from '@/components/stat-card';
import Link from 'next/link';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { AssignTaskDialog, type ProjectOption } from './assign-task-dialog';
import { hrs } from '@/features/daily-log/hrs';
import { MisPromptHost } from '@/features/daily-log/mis-prompt';
import { TaskCard, type MyTab, type Option } from './task-card';

const TABS: Array<{ id: MyTab; label: string }> = [
  { id: 'todo', label: 'To do' },
  { id: 'queue', label: 'Team queue' },
  { id: 'assigned', label: 'I assigned' },
  { id: 'done', label: 'Done' },
];
type Filter = 'all' | 'overdue' | 'soon' | 'progress' | 'waiting';
/** Red overdue, orange due soon. */
const FILTERS: Array<{ id: Filter; label: string; dot?: string }> = [
  { id: 'all', label: 'All' },
  { id: 'overdue', label: 'Overdue', dot: 'bg-error' },
  { id: 'soon', label: 'Due soon', dot: 'bg-warning' },
  { id: 'progress', label: 'In progress' },
  { id: 'waiting', label: 'Waiting' },
];

function matches(t: TaskView, f: Filter, today: string): boolean {
  const due = dueLabel(t.dueDate, t.statusType, today);
  if (f === 'overdue') return due?.tone === 'overdue';
  if (f === 'soon') return due?.tone === 'soon';
  if (f === 'progress') return t.statusType === 'ACTIVE';
  if (f === 'waiting') return t.statusType === 'WAITING_ON_CLIENT' || t.statusType === 'ON_HOLD';
  return true;
}

/** "SEO" -> "SEO team"; "Web team" stays as it is. */
const teamLabel = (name: string) => (/team$/i.test(name.trim()) ? name : `${name} team`);

export default async function MyTasksPage({ searchParams }: { searchParams: Promise<{ tab?: string; filter?: string }> }) {
  const q = await searchParams;
  const tab: MyTab = TABS.some((t) => t.id === q.tab) ? (q.tab as MyTab) : 'todo';
  const filter: Filter = FILTERS.some((f) => f.id === q.filter) ? (q.filter as Filter) : 'all';
  const me = await api<MeView>('/me');
  const canAssign = me.permissions.includes('task.assign');
  const canLog = me.permissions.includes('worklog.write') && !me.roles.includes('ADMIN');
  const today = todayIn(me.timezone);
  const [summary, tasks, alerts, users, teams, projects, misDays, todayLog] = await Promise.all([
    api<TaskSummaryView>('/me/task-summary'),
    api<TaskView[]>(`/me/tasks?view=${tab}`),
    api<NotificationListView>('/notifications').catch(() => ({ unread: 0, items: [] }) as NotificationListView),
    canAssign ? api<UserView[]>('/users').catch(() => [] as UserView[]) : Promise.resolve([] as UserView[]),
    canAssign ? api<TeamView[]>('/teams').catch(() => [] as TeamView[]) : Promise.resolve([] as TeamView[]),
    canAssign ? api<ProjectOption[]>('/task-projects').catch(() => [] as ProjectOption[]) : Promise.resolve([] as ProjectOption[]),
    canLog ? api<MisDayView[]>(`/me/mis/days?from=${today}&to=${today}`).catch(() => [] as MisDayView[]) : Promise.resolve([] as MisDayView[]),
    canLog ? api<WorkLogView[]>(`/me/worklog?from=${today}&to=${today}`).catch(() => [] as WorkLogView[]) : Promise.resolve([] as WorkLogView[]),
  ]);
  const mis = misDays[0];
  const misTarget = mis?.target ?? 0;
  const misMin = mis?.minutes ?? 0;
  const misLeft = Math.max(0, misTarget - misMin);
  const people: Option[] = users.filter((u) => u.active).map((u) => ({ id: u.id, name: u.name })).sort((a, b) => a.name.localeCompare(b.name));
  const teamOptions: Option[] = teams.map((t) => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name));
  const counts = Object.fromEntries(FILTERS.map((f) => [f.id, tasks.filter((t) => matches(t, f.id, today)).length])) as Record<Filter, number>;
  const shown = tab === 'todo' ? tasks.filter((t) => matches(t, filter, today)) : tasks;
  const todays = alerts.items.filter((n) => todayIn(me.timezone, new Date(n.createdAt)) === today).slice(0, 6);
  const dateLine = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: me.timezone }).format(new Date());
  const tabHref = (id: MyTab) => (id === 'todo' ? '/my-tasks' : `/my-tasks?tab=${id}`);
  // Counts come from the task summary already loaded above; Done is counted only when it is the open tab.
  const tabCount: Partial<Record<MyTab, number>> = { todo: summary.todo, queue: summary.queue, assigned: summary.assigned, ...(tab === 'done' ? { done: tasks.length } : {}) };

  return (
    <>
      <PageHeader
        title="My tasks"
        description={
          <>
            {dateLine}
            {me.teamName ? ` · ${me.teamName}` : ''} · Your work, most urgent first. Update the status as you go.
          </>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/my-tasks?tab=queue">
                <Icon name="users" size={16} />
                Team queue
              </Link>
            </Button>
            {canAssign ? <AssignTaskDialog people={people} teams={teamOptions} projects={projects} meId={me.id} meName={me.name} /> : null}
          </>
        }
      />
      <section className={`mb-2 grid gap-2 sm:grid-cols-2 ${canLog && misTarget ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`} aria-label="Your day">
        {canLog && misTarget ? (
          <StatCard
            label={misLeft ? `of ${hrs(misTarget)} logged today, ${hrs(misLeft)} left` : `of ${hrs(misTarget)} logged today`}
            value={hrs(misMin)}
            icon="log"
            color={misLeft ? 'purple' : 'green'}
            href="/daily-log"
            testId="stat-mis"
          />
        ) : null}
        <StatCard label="Overdue" value={summary.overdue} icon="alert" color="red" tone={summary.overdue ? 'error' : undefined} zeroGood href="/my-tasks?filter=overdue" />
        <StatCard label="Due this week" value={summary.dueThisWeek} icon="clock" color="orange" href="/my-tasks" />
        <StatCard label="In team queue" value={summary.queue} icon="users" color="blue" href="/my-tasks?tab=queue" action={summary.queue ? 'Pick one' : undefined} />
      </section>

      {summary.queue > 0 && tab !== 'queue' ? (
        <Link href="/my-tasks?tab=queue" className="mb-2 flex items-center justify-between gap-3 rounded-section bg-leaf-soft px-[22px] py-3.5 text-leaf-ink hover:bg-leaf" data-testid="queue-banner">
          <span>
            <span className="font-semibold">
              {summary.queue} new {summary.queue === 1 ? 'task' : 'tasks'} for {me.teamName ? `the ${teamLabel(me.teamName)}` : 'your team'}
            </span>
            <span className="block text-[14px]">Nobody has taken {summary.queue === 1 ? 'it' : 'them'} yet. Whoever is free can take one.</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-[14px] font-semibold">
            View <Icon name="chevron" size={15} />
          </span>
        </Link>
      ) : null}

      <div className="grid items-start gap-2 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <nav className="mb-2 flex flex-wrap gap-1" aria-label="My tasks tabs">
            {TABS.map((t) => (
              <Link key={t.id} href={tabHref(t.id)} aria-current={tab === t.id ? 'page' : undefined}
                className={`flex min-h-10 items-center gap-2.5 rounded-full px-4 text-[15px] ${tab === t.id ? 'bg-primary font-semibold text-on-primary' : 'bg-canvas hover:bg-surface'}`}>
                {t.label}
                {tabCount[t.id] !== undefined ? (
                  <span className={`tabular-nums ${t.id === 'queue' && tabCount[t.id] && tab !== 'queue' ? 'rounded-full bg-primary px-1.5 text-[13px] font-semibold text-on-primary' : ''}`}>{tabCount[t.id]}</span>
                ) : null}
              </Link>
            ))}
          </nav>

          {tab === 'todo' ? (
            <div className="mb-2 flex flex-wrap gap-2" aria-label="Filter">
              {FILTERS.map((f) => (
                <Link key={f.id} href={f.id === 'all' ? '/my-tasks' : `/my-tasks?filter=${f.id}`} aria-current={filter === f.id ? 'true' : undefined}
                  className={`flex min-h-10 items-center rounded-full border px-3.5 text-[15px] ${filter === f.id ? 'border-primary bg-primary font-semibold text-on-primary' : 'border-border-strong bg-canvas hover:bg-surface'}`}>
                  <span className="inline-flex items-center gap-2">
                    {f.dot ? <i aria-hidden className={`h-2 w-2 rounded-full ${f.dot}`} /> : null}
                    {f.label} <span className="font-semibold tabular-nums">{counts[f.id]}</span>
                  </span>
                </Link>
              ))}
            </div>
          ) : null}

          {shown.length === 0 ? (
            <Card>
              <EmptyState
                title={
                  tab === 'queue' ? 'Nothing waiting in your team queue' : tab === 'assigned' ? 'You have not given anyone a task lately' : tab === 'done' ? 'Nothing finished in the last 30 days' : filter === 'all' ? 'Nothing on your list' : 'No tasks match this filter'
                }
                hint={tab === 'todo' && filter === 'all' ? 'Tasks given to you, and ones you take from the team queue, show up here, most urgent first.' : undefined}
                action={
                  tab === 'todo' && filter !== 'all' ? (
                    <Button asChild variant="outline">
                      <Link href="/my-tasks">Show all my tasks</Link>
                    </Button>
                  ) : tab === 'todo' ? (
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button asChild>
                        <Link href="/my-tasks?tab=queue">Open team queue</Link>
                      </Button>
                      {canLog ? (
                        <Button asChild variant="outline">
                          <Link href="/daily-log">Log my work</Link>
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <Button asChild variant="outline">
                      <Link href="/my-tasks">Back to my list</Link>
                    </Button>
                  )
                }
              />
            </Card>
          ) : (
            <MisPromptHost today={today}>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,350px),1fr))] gap-2">
              {shown.map((t) => (
                <TaskCard key={t.id} task={t} tab={tab} today={today} meId={me.id} meName={me.name.split(' ')[0]} people={people} teams={teamOptions} />
              ))}
            </ul>
            </MisPromptHost>
          )}
        </div>

        <aside className="grid gap-2 md:max-xl:grid-cols-2">
          {canLog ? (
            <Card>
              <div className="mb-4 flex items-center justify-between gap-2">
                <CardTitle className="text-[17.5px] tracking-[-0.02em]">Today&apos;s log</CardTitle>
                <Link href="/daily-log" className="text-[15px] underline underline-offset-4">
                  Open Daily Log
                </Link>
              </div>
              {todayLog.length ? (
                <ul className="mb-4 flex flex-col gap-2" aria-label="Logged today">
                  {todayLog.map((e) => (
                    <li key={e.id} className="flex items-center gap-2 text-[14px]">
                      <i aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${e.statusType === 'DONE' ? 'bg-success' : 'bg-primary'}`} />
                      <span className="min-w-0 flex-1 truncate">
                        {e.clientName ?? 'No client'} - {e.title}
                      </span>
                      <span className="font-semibold tabular-nums">{hrs(e.minutes)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-4 text-[15.5px] text-muted">Nothing logged yet today.</p>
              )}
              {misLeft ? (
                <Link
                  href={`/daily-log?min=${misLeft}#log-form`}
                  className="flex items-center justify-center gap-1 min-h-11 rounded-full bg-surface-alt text-[15px] font-semibold hover:bg-track"
                >
                  + Log the last {hrs(misLeft)}
                </Link>
              ) : null}
            </Card>
          ) : null}
          <Card>
            <CardTitle className="mb-4 text-[17.5px] tracking-[-0.02em]">Today</CardTitle>
            {todays.length === 0 ? (
              <p className="text-[14px] text-muted">No notifications today.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {todays.map((n) => (
                  <li key={n.id} className="text-[15.5px]">
                    {n.link ? (
                      <Link href={n.link} className={`hover:underline ${/overdue/i.test(n.title) ? 'text-error' : ''} ${n.readAt ? '' : 'font-semibold'}`}>
                        {n.title}
                      </Link>
                    ) : (
                      <span className={n.readAt ? '' : 'font-semibold'}>{n.title}</span>
                    )}
                    <span className="block text-[14.5px] text-muted">{formatDateTime(n.createdAt, me.timezone)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/notifications" className="mt-4 block text-[15.5px] font-medium hover:underline">
              All notifications
            </Link>
          </Card>
          <Card className="bg-surface-alt">
            <CardTitle className="mb-2 text-[15.5px] font-medium">Quick tip</CardTitle>
            <p className="text-[15.5px] leading-[1.35]">Change a task&apos;s status as soon as you start it. Then nobody needs to ask you how it is going.</p>
          </Card>
        </aside>
      </div>
    </>
  );
}
