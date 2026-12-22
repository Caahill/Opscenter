// Team dashboard (PRD 1.5 team dashboard, Loop parity): work logged in the chosen week, and where
// assigned tasks stand right now. People cards, all tasks by status, and the Weekly report, which is
// what "Download week" puts in Excel. Team Leaders see their own team; Admin sees everyone.
import {
  addDays,
  lastWorkingDay,
  dayDate,
  mondayOf,
  todayIn,
  ymd,
  type ClientView,
  type DashCountsView,
  type DashPersonView,
  type DashTaskView,
  type MeView,
  type TeamDashView,
  type TeamView,
  type WorkLogView,
} from '@opshub/shared';
import { Button, Card, CardTitle, Chip, EmptyState, Input, NativeSelect, PageHeader, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, type ChipTone } from '@opshub/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api, apiIfAllowed } from '@/lib/api';
import { hrs } from '@/features/daily-log/hrs';

const isDay = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const day = (d: string) => fmt.format(dayDate(d.slice(0, 10)));
const STATUS: Record<string, [string, ChipTone]> = {
  NOT_STARTED: ['To do', 'muted'],
  ACTIVE: ['In progress', 'accent'],
  WAITING_ON_CLIENT: ['Waiting on client', 'warning'],
  ON_HOLD: ['On hold', 'warning'],
  DONE: ['Done', 'success'],
  STOPPED: ['Stopped', 'neutral'],
};
const ORDER = ['ACTIVE', 'NOT_STARTED', 'WAITING_ON_CLIENT', 'ON_HOLD', 'DONE', 'STOPPED'];
const VIEWS = [
  ['people', 'People'],
  ['tasks', 'Tasks'],
  ['report', 'Weekly report'],
] as const;
type View = (typeof VIEWS)[number][0];

function Status({ s }: { s: string }) {
  const [label, tone] = STATUS[s] ?? [s, 'neutral' as ChipTone];
  return <Chip tone={tone}>{label}</Chip>;
}

function Due({ t, today }: { t: DashTaskView; today: string }) {
  if (!t.dueDate) return <span className="text-muted">-</span>;
  if (t.overdue) return <span className="font-medium text-error">{day(t.dueDate)} · overdue</span>;
  if (t.dueDate === today && !['DONE', 'STOPPED'].includes(t.statusType)) return <span className="font-medium text-warning">Today</span>;
  return <span>{day(t.dueDate)}</span>;
}

function TaskTable({ tasks, today, showTo }: { tasks: DashTaskView[]; today: string; showTo?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {showTo ? <TableHead>Assigned to</TableHead> : null}
          <TableHead>Client</TableHead>
          <TableHead>Task</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Assigned by</TableHead>
          <TableHead>Due</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tasks.map((t) => (
          <TableRow key={t.id}>
            {showTo ? <TableCell>{t.assigneeName ?? (t.queueName ? `${t.queueName} queue` : 'Unassigned')}</TableCell> : null}
            <TableCell className="text-muted">{t.clientName ?? ''}</TableCell>
            <TableCell>
              <Link href={`/tasks/${t.id}`} className="font-medium hover:text-link">
                {t.title}
              </Link>
              {t.updates.length ? <p className="mt-0.5 text-[12px] text-muted">{t.updates.join(' · ')}</p> : null}
            </TableCell>
            <TableCell>
              <Status s={t.statusType} />
            </TableCell>
            <TableCell className="text-muted">{t.givenByName ?? ''}</TableCell>
            <TableCell className="whitespace-nowrap">
              <Due t={t} today={today} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function LogTable({ logs, withPerson }: { logs: WorkLogView[]; withPerson?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          {withPerson ? <TableHead>Person</TableHead> : null}
          <TableHead>Client</TableHead>
          <TableHead>Work</TableHead>
          <TableHead>Activity</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Time</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {logs.map((l) => (
          <TableRow key={l.id}>
            <TableCell className="whitespace-nowrap">{fmtDay.format(dayDate(l.date))}</TableCell>
            {withPerson ? <TableCell>{l.userName}</TableCell> : null}
            <TableCell className="text-muted">{l.clientName ?? 'No client'}</TableCell>
            <TableCell>
              {l.title}
              {l.notes ? <p className="text-[12px] text-muted">{l.notes}</p> : null}
            </TableCell>
            <TableCell className="text-muted">{l.activityName ?? ''}</TableCell>
            <TableCell>
              <Status s={l.statusType} />
            </TableCell>
            <TableCell className="text-right tabular-nums">{l.minutes ? hrs(l.minutes) : '-'}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Stat({ n, label, tone }: { n: string | number; label: string; tone?: string }) {
  return (
    <span className="flex flex-col">
      <b className={`text-[15px] tabular-nums ${tone ?? ''}`}>{n}</b>
      <span className="text-[12px] text-muted">{label}</span>
    </span>
  );
}

function PersonStats({ c }: { c: DashCountsView }) {
  return (
    <div className="flex flex-wrap gap-5">
      <Stat n={hrs(c.minutes)} label="logged" />
      <Stat n={c.entries} label={c.entries === 1 ? 'entry' : 'entries'} />
      <Stat n={c.open} label="open tasks" />
      <Stat n={c.progress} label="in progress" tone="text-link" />
      <Stat n={c.finished} label="done this week" tone="text-success" />
      {c.overdue ? <Stat n={c.overdue} label="overdue" tone="text-error" /> : null}
    </div>
  );
}

const AVATAR = ['bg-[#2563eb]', 'bg-[#7c3aed]', 'bg-[#16a34a]', 'bg-[#c2410c]', 'bg-[#0891b2]', 'bg-[#be123c]', 'bg-[#a16207]', 'bg-[#4f46e5]'];
const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0);

function PersonCard({ p, today, href }: { p: DashPersonView; today: string; href: string }) {
  const c = p.counts;
  const pct = p.todayGoal ? Math.min(100, Math.round((p.todayMinutes / p.todayGoal) * 100)) : 0;
  const mis: [string, ChipTone] | null = p.onLeave
    ? ['On leave', 'muted']
    : !p.todayGoal
      ? null
      : p.todayMinutes >= p.todayGoal
        ? [p.todayGoal < 480 ? 'Half day' : 'Full day', 'success']
        : p.todayMinutes
          ? ['Logging', 'accent']
          : ['Not logged', 'danger'];
  return (
    <Link href={href} className="flex flex-col gap-3 rounded-xl border border-border bg-canvas p-4 hover:border-primary" data-testid="dash-person">
      <span className="flex items-start justify-between gap-2">
        <span className="flex items-center gap-3">
          <span aria-hidden className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold text-white ${AVATAR[hash(p.userId) % AVATAR.length]}`}>
            {p.name
              .split(/\s+/)
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()}
          </span>
          <span>
            <b className="block">{p.name}</b>
            <span className="text-[13px] text-muted">{p.teamName ?? 'No team'}</span>
          </span>
        </span>
        {mis ? <Chip tone={mis[1]}>{mis[0]}</Chip> : null}
      </span>
      {!p.onLeave && p.todayGoal ? (
        <span className="grid gap-1 text-[13px]">
          <span className="flex justify-between">
            <span className="text-muted">Today&apos;s MIS</span>
            <b className="tabular-nums">
              {hrs(p.todayMinutes)} of {hrs(p.todayGoal)}
            </b>
          </span>
          <span className="h-1.5 overflow-hidden rounded-full bg-surface-alt" aria-hidden>
            <i className={`block h-full ${pct >= 100 ? 'bg-success' : 'bg-link'}`} style={{ width: `${pct}%` }} />
          </span>
        </span>
      ) : null}
      <span className="text-[14px]">
        {p.onLeave ? (
          <span className="text-muted">On leave today</span>
        ) : p.now ? (
          <>
            <span className="text-muted">{p.now.kind === 'task' ? 'Working on' : 'Last logged'}</span> {p.now.title}
            {p.now.clientName ? <span className="text-muted"> · {p.now.clientName}</span> : null}
            {p.now.kind === 'log' && p.now.date ? <span className="text-muted"> ({p.now.date === today ? 'today' : day(p.now.date)})</span> : null}
          </>
        ) : (
          <span className="text-muted">Nothing logged this week and no open tasks</span>
        )}
      </span>
      <span className="flex gap-4 text-[13px]">
        <span>
          <b>{hrs(c.minutes)}</b> logged this week
        </span>
        <span>
          <b>{c.entries}</b> {c.entries === 1 ? 'entry' : 'entries'}
        </span>
      </span>
      <span className="flex flex-wrap gap-4 border-t border-surface-alt pt-2 text-[13px]">
        {c.open || c.overdue || c.finished ? (
          <>
            <span>
              <b>{c.open}</b> open
            </span>
            {c.overdue ? (
              <span>
                <b className="text-error">{c.overdue}</b> overdue
              </span>
            ) : null}
            {c.finished ? (
              <span>
                <b className="text-success">{c.finished}</b> finished
              </span>
            ) : null}
          </>
        ) : (
          <span className="text-muted">No assigned tasks</span>
        )}
      </span>
    </Link>
  );
}

export default async function TeamDashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('mis.read')) redirect('/');
  const today = todayIn(me.timezone);
  const thisWeek = mondayOf(today);
  const week = isDay(q.week) ? mondayOf(q.week) : thisWeek;
  const end = lastWorkingDay(week);
  const view: View = VIEWS.some(([v]) => v === q.view) ? (q.view as View) : 'people';
  const isAdmin = me.roles.includes('ADMIN');

  const [allTeams, clients] = await Promise.all([api<TeamView[]>('/teams').catch(() => [] as TeamView[]), apiIfAllowed<ClientView[]>('/clients').then((c) => c ?? []).catch(() => [] as ClientView[])]);
  const teams = allTeams.filter((t) => isAdmin || t.leaderId === me.id || t.id === me.teamId || me.extraTeamIds.includes(t.id)).sort((a, b) => a.name.localeCompare(b.name));
  const teamId = teams.some((t) => t.id === q.team) ? q.team! : '';
  const clientId = clients.some((c) => c.id === q.client) ? q.client! : '';
  const personId = q.person ?? '';
  const search = (q.q ?? '').trim().slice(0, 100);
  const status = ORDER.includes(q.status ?? '') ? q.status! : '';

  const filters = { ...(teamId ? { teamId } : {}), ...(personId ? { userId: personId } : {}), ...(clientId ? { clientId } : {}) };
  const d = await api<TeamDashView>(`/team-dashboard?${new URLSearchParams({ week, ...filters }).toString()}`);
  const exportUrl = `/api/v1/team-dashboard/export?${new URLSearchParams({ week, ...filters }).toString()}`;
  const state = { week, view, team: teamId, person: personId, client: clientId, q: search, status };
  const link = (p: Partial<typeof state>) => {
    const s = { ...state, ...p };
    const out = new URLSearchParams();
    if (s.week !== thisWeek) out.set('week', s.week);
    if (s.view !== 'people') out.set('view', s.view);
    if (s.team) out.set('team', s.team);
    if (s.person) out.set('person', s.person);
    if (s.client) out.set('client', s.client);
    if (s.q) out.set('q', s.q);
    if (s.status) out.set('status', s.status);
    const qs = out.toString();
    return `/team-dashboard${qs ? `?${qs}` : ''}`;
  };
  const person = d.people.find((p) => p.userId === personId);
  const c = d.counts;
  const chips = [
    teamId ? { label: `Team: ${teams.find((t) => t.id === teamId)?.name ?? ''}`, href: link({ team: '', person: '' }) } : null,
    person ? { label: `Person: ${person.name}`, href: link({ person: '' }) } : null,
    clientId ? { label: `Client: ${clients.find((x) => x.id === clientId)?.companyName ?? ''}`, href: link({ client: '' }) } : null,
    search ? { label: `Search: ${search}`, href: link({ q: '' }) } : null,
    status ? { label: `Status: ${STATUS[status]?.[0] ?? status}`, href: link({ status: '' }) } : null,
  ].filter((x): x is { label: string; href: string } => !!x);

  // Search and Status narrow what is shown; the API already sent all of it for these filters.
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (...parts: Array<string | null | undefined>) => words.every((w) => parts.join(' ').toLowerCase().includes(w));
  const taskOk = (t: DashTaskView) => (!status || t.statusType === status) && (!words.length || hit(t.title, t.clientName, t.assigneeName, t.queueName));
  const people = d.people
    .map((p) => (words.length && hit(p.name, p.teamName) ? { ...p, tasks: p.tasks.filter((t) => !status || t.statusType === status) } : { ...p, tasks: p.tasks.filter(taskOk), logs: words.length ? p.logs.filter((l) => hit(l.title, l.clientName)) : p.logs }))
    .filter((p) => (!words.length && !status) || p.tasks.length || (words.length && hit(p.name, p.teamName)) || (!status && p.logs.length));
  const allTasks = people.flatMap((p) => p.tasks);
  const busy = people.filter((p) => p.tasks.length || p.logs.length);
  const idle = people.filter((p) => !p.tasks.length && !p.logs.length);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Team dashboard"
        description="Work logged in the chosen week, and where assigned tasks stand right now."
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-border bg-canvas text-[14px]">
            <Link aria-label="Previous week" href={link({ week: ymd(addDays(dayDate(week), -7)) })} className="px-2.5 py-2 hover:bg-surface-alt">
              ‹
            </Link>
            <span className="px-2 font-medium">
              {week === thisWeek ? 'This week · ' : ''}
              {day(week)} - {day(end)}
            </span>
            {week < thisWeek ? (
              <Link aria-label="Next week" href={link({ week: ymd(addDays(dayDate(week), 7)) })} className="px-2.5 py-2 hover:bg-surface-alt">
                ›
              </Link>
            ) : (
              <span className="px-2.5 py-2 text-muted/50">›</span>
            )}
          </div>
          <a href={exportUrl} download className="inline-flex min-h-9 items-center rounded-md bg-primary px-4 text-[14px] font-medium text-on-primary hover:opacity-90" title="An Excel file with a summary, one sheet per team and, with a team or person picked, one sheet per person. Same data as the Weekly report.">
            ↓ Download week
          </a>
          </div>
        }
      />

      <form className="mb-3 flex flex-wrap items-end gap-3" aria-label="Filter the dashboard">
        {week !== thisWeek ? <input type="hidden" name="week" value={week} /> : null}
        {view !== 'people' ? <input type="hidden" name="view" value={view} /> : null}
        <Input
          name="q"
          type="search"
          defaultValue={search}
          aria-label="Search task, client, person"
          placeholder="Search task, client, person..."
          className="w-64"
        />
        {teams.length > 1 ? (
          <NativeSelect name="team" aria-label="Team" defaultValue={teamId} wrapperClassName="w-48">
            <option value="">Team: All</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </NativeSelect>
        ) : null}
        <NativeSelect name="person" aria-label="Person" defaultValue={personId} wrapperClassName="w-52">
          <option value="">{teamId ? 'Everyone in the team' : 'Person: Everyone'}</option>
          {[...d.people]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
              </option>
            ))}
        </NativeSelect>
        {clients.length ? (
          <NativeSelect name="client" aria-label="Client" defaultValue={clientId} wrapperClassName="w-56">
            <option value="">Client: All</option>
            {[...clients]
              .filter((x) => x.companyName)
              .sort((a, b) => (a.companyName ?? '').localeCompare(b.companyName ?? ''))
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.companyName}
                </option>
              ))}
          </NativeSelect>
        ) : null}
        <NativeSelect name="status" aria-label="Status" defaultValue={status} wrapperClassName="w-44">
          <option value="">Status: All</option>
          {ORDER.map((x) => (
            <option key={x} value={x}>
              {STATUS[x]![0]}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" variant="outline">
          Show
        </Button>
      </form>
      {chips.length ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-[14px]">
          <span className="text-muted">Showing only</span>
          {chips.map((x) => (
            <Link key={x.label} href={x.href} className="rounded-full border border-primary px-3 py-0.5 hover:bg-surface-alt" title="Remove this filter">
              {x.label} ×
            </Link>
          ))}
          <Link href={link({ team: '', person: '', client: '', q: '', status: '' })} className="text-link hover:underline">
            Back to everyone
          </Link>
        </div>
      ) : null}

      <Card className="mb-6 grid grid-cols-2 gap-4 p-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          [hrs(c.minutes), 'Hours logged', `${c.entries} log ${c.entries === 1 ? 'entry' : 'entries'} this week`, ''],
          [c.open, 'Open tasks', 'assigned, not done', ''],
          [c.progress, 'In progress', 'open tasks being worked on', 'text-link'],
          [c.waiting, 'Waiting', 'on the client or on hold', 'text-warning'],
          [c.finished, 'Done this week', 'tasks finished', 'text-success'],
          [c.overdue, 'Overdue', 'past due, not done', c.overdue ? 'text-error' : ''],
        ].map(([n, label, hint, tone]) => (
          <div key={String(label)}>
            <p className="text-[13px] text-muted">{label}</p>
            <p className={`text-[24px] font-semibold tabular-nums ${tone}`}>{n}</p>
            <p className="text-[12px] text-muted">{hint}</p>
          </div>
        ))}
      </Card>

      {d.teams.length ? (
        <section aria-label="By team" className="mb-6">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-[18px] font-semibold">By team</h2>
            {teamId ? (
              <Link href={link({ team: '', person: '' })} className="text-[14px] text-link hover:underline">
                All teams
              </Link>
            ) : (
              <span className="text-[13px] text-muted">Click a team to see only its work</span>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {d.teams.map((t) => {
              const n = Math.max(1, t.counts.open + t.counts.finished);
              const w = (x: number) => `${Math.round((x / n) * 100)}%`;
              return (
                <Link
                  key={t.teamId}
                  href={link({ team: t.teamId, person: '' })}
                  className={`flex flex-col gap-2 rounded-xl border p-4 ${teamId === t.teamId ? 'border-primary' : teamId ? 'border-border opacity-60' : 'border-border'} hover:border-primary`}
                  data-testid="dash-team"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <b>{t.name}</b>
                    {t.queued ? <Chip tone="accent">{t.queued} in queue</Chip> : null}
                    {t.counts.overdue ? <Chip tone="danger">{t.counts.overdue} overdue</Chip> : null}
                  </span>
                  <span className="text-[14px]">
                    <b>{hrs(t.counts.minutes)}</b> logged this week
                  </span>
                  <span className="flex h-2 overflow-hidden rounded-full bg-surface-alt" role="img" aria-label={`${t.counts.finished} done this week, ${t.counts.progress} in progress, ${t.counts.waiting} waiting, ${t.counts.open} open`}>
                    <i className="block h-full bg-success" style={{ width: w(t.counts.finished) }} />
                    <i className="block h-full bg-link" style={{ width: w(t.counts.progress) }} />
                    <i className="block h-full bg-warning" style={{ width: w(t.counts.waiting) }} />
                  </span>
                  <span className="flex flex-wrap gap-3 text-[13px] text-muted">
                    <span>
                      <b className="text-success">{t.counts.finished}</b> done
                    </span>
                    <span>
                      <b className="text-link">{t.counts.progress}</b> in progress
                    </span>
                    <span>
                      <b>{t.counts.open}</b> open
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <section aria-label="Details">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold">{view === 'people' ? 'People' : view === 'tasks' ? (person ? `${person.name}'s tasks` : 'All tasks') : 'Weekly report'}</h2>
            <p className="text-[13px] text-muted">
              {view === 'people'
                ? 'Open tasks, today’s MIS and this week’s log, overdue first. Click a person to see their tasks.'
                : view === 'tasks'
                  ? 'Grouped by status. Done shows tasks finished this week.'
                  : 'Each person’s tasks and work log for the week, the same as the Download week file.'}
            </p>
          </div>
          <div className="flex rounded-md border border-border text-[14px]" role="group" aria-label="View">
            {VIEWS.map(([v, label]) => (
              <Link key={v} href={link({ view: v })} className={`px-3 py-1.5 ${view === v ? 'bg-primary text-on-primary' : ''}`} aria-current={view === v ? 'page' : undefined}>
                {label}
                {v === 'report' ? <span className="ml-1 opacity-70">{c.entries}</span> : null}
              </Link>
            ))}
          </div>
        </div>

        {!people.length ? <EmptyState title="Nobody matches these filters" hint="Pick another team or person." /> : null}

        {view === 'people' && people.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {people.map((p) => (
              <PersonCard key={p.userId} p={p} today={d.today} href={link({ person: p.userId, view: p.tasks.some((t) => !['DONE', 'STOPPED'].includes(t.statusType)) ? 'tasks' : 'report' })} />
            ))}
          </div>
        ) : null}

        {view === 'tasks' && people.length ? (
          allTasks.length ? (
            <div className="grid gap-4">
              {ORDER.filter((x) => !status || x === status).map((s) => {
                const list = allTasks.filter((t) => t.statusType === s && (s !== 'DONE' || (t.completedAt && t.completedAt.slice(0, 10) >= week)));
                return list.length ? (
                  <Card key={s} className="p-4">
                    <CardTitle className="mb-2 flex items-center gap-2">
                      <Status s={s} /> <span className="text-[14px] font-normal text-muted">{list.length}</span>
                    </CardTitle>
                    <TaskTable tasks={list} today={d.today} showTo={!person} />
                  </Card>
                ) : null;
              })}
            </div>
          ) : (
            <EmptyState title="No tasks" hint="Nothing matches these filters." />
          )
        ) : null}

        {view === 'report' && people.length ? (
          <div className="grid gap-4">
            {busy.map((p) => (
              <Card key={p.userId} className="p-4" data-testid="dash-report">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <b className="text-[16px]">{p.name}</b>
                    <p className="text-[13px] text-muted">{p.teamName ?? 'No team'}</p>
                  </div>
                  <PersonStats c={p.counts} />
                </div>
                {p.tasks.length ? (
                  <div className="mb-4">
                    <h3 className="mb-1 text-[14px] font-semibold">
                      Tasks given to {p.name} <span className="font-normal text-muted">· {p.tasks.length}</span>
                    </h3>
                    <TaskTable tasks={p.tasks} today={d.today} />
                  </div>
                ) : null}
                <h3 className="mb-1 text-[14px] font-semibold">
                  Work logged <span className="font-normal text-muted">· {p.logs.length}{p.counts.minutes ? `, ${hrs(p.counts.minutes)} in total` : ''}</span>
                </h3>
                {p.logs.length ? <LogTable logs={p.logs} /> : <p className="text-[14px] text-muted">Nothing logged this week.</p>}
              </Card>
            ))}
            {!busy.length ? <EmptyState title="Nothing this week" hint="No tasks or log entries match these filters." /> : null}
            {d.gaveOut.length ? (
              <Card className="p-4">
                <CardTitle className="mb-2">
                  Tasks {teams.find((t) => t.id === teamId)?.name ?? 'this team'} gave to other teams <span className="text-[14px] font-normal text-muted">· {d.gaveOut.length}</span>
                </CardTitle>
                <TaskTable tasks={d.gaveOut} today={d.today} showTo />
              </Card>
            ) : null}
            {idle.length ? <p className="text-[13px] text-muted">Nothing logged and no tasks this week: {idle.map((p) => p.name).join(', ')}</p> : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
