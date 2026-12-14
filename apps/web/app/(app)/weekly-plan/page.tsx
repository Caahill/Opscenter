// Weekly Plan (PRD 1.5 weekly plan, Loop parity). Your priorities for the week, a column per working
// day plus "Any day this week". Client priorities are your To do tasks too; status shows on each card.
// Team Leaders and Admin also get a Team view of everyone's plans.
import {
  addDays,
  dayDate,
  mondayOf,
  todayIn,
  ymd,
  type MeView,
  type MisOptionsView,
  type MyPlanView,
  type PlanItemView,
  type TeamPlanPersonView,
  type TeamView,
  type UserView,
} from '@opshub/shared';
import { Card, CardTitle, Chip, EmptyState, PageHeader, type ChipTone } from '@opshub/ui';
import Link from 'next/link';
import { api } from '@/lib/api';
import { hrs } from '@/features/daily-log/hrs';
import { AddPriority, AssignNext, CarryOver, ItemControls, type Opt } from './plan-controls';
import { fmtDay } from './plan-format';

const isDay = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const STATUS: Record<string, string> = { NOT_STARTED: 'To do', ACTIVE: 'In progress', DONE: 'Done', WAITING_ON_CLIENT: 'Waiting on client', ON_HOLD: 'On hold', STOPPED: 'Stopped' };

function flag(it: PlanItemView, over: boolean): { text: string; tone: ChipTone } | null {
  if (it.state === 'done') return { text: it.minutes ? `Done · ${hrs(it.minutes)} in MIS` : 'Done', tone: 'success' };
  if (it.state === 'wip') return { text: over ? 'Not finished' : it.minutes ? `In progress · ${hrs(it.minutes)} in MIS` : 'In progress', tone: over ? 'warning' : 'accent' };
  if (it.state === 'missed') return { text: 'Not worked on · no MIS', tone: 'danger' };
  return null;
}

function Counts({ items }: { items: PlanItemView[] }) {
  const n = (s: PlanItemView['state']) => items.filter((i) => i.state === s).length;
  const total = items.length;
  if (!total) return <Chip tone="muted">No plan yet</Chip>;
  const seg = (k: number, cls: string) => (k ? <i className={`block h-full ${cls}`} style={{ width: `${(k / total) * 100}%` }} /> : null);
  return (
    <span className="flex min-w-48 flex-col gap-1">
      <span className="flex h-2 overflow-hidden rounded-full bg-surface-alt" aria-hidden>
        {seg(n('done'), 'bg-success')}
        {seg(n('wip'), 'bg-warning')}
        {seg(n('missed'), 'bg-error')}
      </span>
      <span className="text-[13px] text-muted">
        {n('done')}/{total} done{n('wip') ? ` · ${n('wip')} in progress` : ''}
        {n('missed') ? ` · ${n('missed')} not worked on` : ''}
      </span>
    </span>
  );
}

function ItemCard({ it, days, over, editable, teams, people, webTeam, canAssign }: { it: PlanItemView; days: string[]; over: boolean; editable: boolean; teams: Opt[]; people: Opt[]; webTeam: Opt | null; canAssign: boolean }) {
  const f = flag(it, over);
  const done = it.statusType === 'DONE';
  return (
    <li className={`flex flex-col gap-2 rounded-xl border p-3 ${it.state === 'missed' ? 'border-error/40' : 'border-border'} ${done ? 'bg-surface-alt/50' : 'bg-canvas'}`} data-testid="plan-item">
      <p className="truncate font-mono text-[11px] uppercase tracking-wide text-muted">{it.clientName ?? 'No client'}</p>
      <p className={`text-[14px] font-medium leading-snug ${done ? 'text-muted line-through' : ''}`}>
        {it.taskId ? (
          <Link href={`/tasks/${it.taskId}`} className="hover:text-link">
            {it.title}
          </Link>
        ) : (
          it.title
        )}
      </p>
      <div className="flex flex-wrap gap-1">
        {!editable ? <Chip tone="muted">{STATUS[it.statusType] ?? it.statusType}</Chip> : null}
        {f ? <Chip tone={f.tone}>{f.text}</Chip> : null}
      </div>
      {it.handoff ? (
        <Link href={`/tasks/${it.handoff.taskId}`} className="text-[13px] text-link hover:underline">
          → {it.handoff.toName} · {it.handoff.waiting ? 'in queue' : (STATUS[it.handoff.statusType] ?? it.handoff.statusType)}
        </Link>
      ) : editable && done && it.projectId && canAssign ? (
        <AssignNext item={it} teams={teams} people={people} defaultTeamId={webTeam?.id ?? ''} defaultLabel={webTeam ? `Assign to ${webTeam.name.replace(/\s*team$/i, '')}` : 'Assign next step'} />
      ) : null}
      <ItemControls item={it} days={days} editable={editable} />
    </li>
  );
}

export default async function WeeklyPlanPage({ searchParams }: { searchParams: Promise<{ week?: string; view?: string; team?: string }> }) {
  const q = await searchParams;
  const me = await api<MeView>('/me');
  const today = todayIn(me.timezone);
  const thisWeek = mondayOf(today);
  const week = isDay(q.week) ? mondayOf(q.week) : thisWeek;
  const canTeam = me.permissions.includes('mis.read');
  const canAssign = me.permissions.includes('task.assign');
  const view = canTeam && q.view === 'team' ? 'team' : 'mine';
  const link = (p: Record<string, string>) => `/weekly-plan?${new URLSearchParams({ week, ...(view === 'team' ? { view } : {}), ...p }).toString()}`;
  const prev = ymd(addDays(dayDate(week), -7));
  const next = ymd(addDays(dayDate(week), 7));

  const head = (
    <PageHeader
      title="Weekly Plan"
      description={view === 'team' ? 'Who is working on what this week. Open a person to see their plan.' : 'Your priorities for the week. Pick the day for each one; a priority with a client becomes your To do.'}
      actions={
        canTeam ? (
          <div className="flex rounded-md border border-border text-[14px]" role="group" aria-label="Whose plan">
            <Link href={`/weekly-plan?week=${week}`} className={`px-3 py-1.5 ${view === 'mine' ? 'bg-primary text-on-primary' : ''}`} aria-current={view === 'mine' ? 'page' : undefined}>
              My plan
            </Link>
            <Link href={`/weekly-plan?week=${week}&view=team`} className={`px-3 py-1.5 ${view === 'team' ? 'bg-primary text-on-primary' : ''}`} aria-current={view === 'team' ? 'page' : undefined}>
              Team
            </Link>
          </div>
        ) : null
      }
    />
  );
  const weekBar = (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-[18px] font-semibold">
        {week === thisWeek ? 'This week' : week === ymd(addDays(dayDate(thisWeek), 7)) ? 'Next week' : `Week of ${fmtDay(week)}`}
        <span className="ml-2 text-[14px] font-normal text-muted">
          {fmtDay(week)} to {fmtDay(ymd(addDays(dayDate(week), 5)))}
        </span>
      </h2>
      <div className="flex gap-3 text-[14px]">
        <Link className="text-link hover:underline" href={link({ week: prev })}>
          ← Previous week
        </Link>
        {week !== thisWeek ? (
          <Link className="text-link hover:underline" href={link({ week: thisWeek })}>
            This week
          </Link>
        ) : null}
        <Link className="text-link hover:underline" href={link({ week: next })}>
          Next week →
        </Link>
      </div>
    </div>
  );

  if (view === 'team') {
    const allTeams = await api<TeamView[]>('/teams').catch(() => [] as TeamView[]);
    const isAdmin = me.roles.includes('ADMIN');
    const teams = allTeams.filter((t) => isAdmin || t.leaderId === me.id || t.id === me.teamId).sort((a, b) => a.name.localeCompare(b.name));
    const teamId = teams.some((t) => t.id === q.team) ? q.team! : '';
    const people = await api<TeamPlanPersonView[]>(`/plans?week=${week}${teamId ? `&teamId=${teamId}` : ''}`);
    const groups = [...new Set(people.map((p) => p.teamName ?? 'No team'))].sort();
    const planned = people.filter((p) => p.items.length).length;
    const over = today > ymd(addDays(dayDate(week), 5));
    return (
      <div className="mx-auto max-w-6xl">
        {head}
        {weekBar}
        <div className="mb-4 flex flex-wrap items-center gap-2 text-[14px]">
          <span className="text-muted">
            {planned} of {people.length} have a plan.
          </span>
          {teams.length > 1 ? (
            <>
              <Link href={link({ team: '' })} className={`rounded-full border px-3 py-1 ${teamId ? 'border-border' : 'border-primary bg-primary text-on-primary'}`}>
                All teams
              </Link>
              {teams.map((t) => (
                <Link key={t.id} href={link({ team: t.id })} className={`rounded-full border px-3 py-1 ${teamId === t.id ? 'border-primary bg-primary text-on-primary' : 'border-border'}`}>
                  {t.name}
                </Link>
              ))}
            </>
          ) : null}
        </div>
        {groups.map((g) => {
          const inTeam = people.filter((p) => (p.teamName ?? 'No team') === g);
          return (
            <Card key={g} className="mb-4 p-4">
              <CardTitle className="mb-2">
                {g} <span className="text-[14px] font-normal text-muted">· {inTeam.filter((p) => p.items.length).length} of {inTeam.length} planned</span>
              </CardTitle>
              <ul className="divide-y divide-surface-alt">
                {inTeam.map((p) => (
                  <li key={p.userId} data-testid="plan-person">
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 py-3">
                        <span className="font-medium">
                          {p.name}
                          {p.userId === me.id ? <span className="text-muted"> (you)</span> : null}
                        </span>
                        <Counts items={p.items} />
                      </summary>
                      {p.items.length ? (
                        <ul className="grid gap-2 pb-4 sm:grid-cols-2 lg:grid-cols-3">
                          {p.items.map((it) => (
                            <li key={it.id} className="rounded-lg border border-border p-3 text-[14px]">
                              <p className="font-mono text-[11px] uppercase tracking-wide text-muted">
                                {it.day ? fmtDay(it.day) : 'Any day'} · {it.clientName ?? 'No client'}
                              </p>
                              <p className="font-medium">{it.title}</p>
                              <p className="mt-1 flex flex-wrap gap-1">
                                <Chip tone="muted">{STATUS[it.statusType] ?? it.statusType}</Chip>
                                {flag(it, over) ? <Chip tone={flag(it, over)!.tone}>{flag(it, over)!.text}</Chip> : null}
                                {it.handoff ? <Chip tone="accent">→ {it.handoff.toName}</Chip> : null}
                              </p>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="pb-4 text-[14px] text-muted">No plan yet for this week.</p>
                      )}
                    </details>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
        {!people.length ? <EmptyState title="Nobody here" hint="Pick another team." /> : null}
      </div>
    );
  }

  const [plan, options, users, teams] = await Promise.all([
    api<MyPlanView>(`/me/plan?week=${week}`),
    api<MisOptionsView>('/me/mis/options'),
    canAssign ? api<UserView[]>('/users').catch(() => [] as UserView[]) : Promise.resolve([] as UserView[]),
    canAssign ? api<TeamView[]>('/teams').catch(() => [] as TeamView[]) : Promise.resolve([] as TeamView[]),
  ]);
  const past = plan.lastDay < today;
  const over = past;
  const people: Opt[] = users.filter((u) => u.active && u.id !== me.id).map((u) => ({ id: u.id, name: u.name })).sort((a, b) => a.name.localeCompare(b.name));
  const teamOpts: Opt[] = teams.map((t) => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name));
  // Loop hands finished work to the Web team; a Web person hands it to anyone.
  const web = teams.find((t) => t.department === 'WEB_DEV' && t.id !== me.teamId);
  const webTeam = web ? { id: web.id, name: web.name } : null;
  const done = plan.items.filter((i) => i.statusType === 'DONE').length;
  const pct = plan.items.length ? Math.round((done / plan.items.length) * 100) : 0;
  const clients = new Set(plan.items.map((i) => i.clientName).filter(Boolean)).size;
  const daysPlanned = plan.days.filter((d) => plan.items.some((i) => i.day === d)).length;
  const card = (it: PlanItemView) => <ItemCard key={it.id} it={it} days={plan.days} over={over} editable={!past} teams={teamOpts} people={people} webTeam={webTeam} canAssign={canAssign} />;
  const anyDay = plan.items.filter((i) => !i.day);

  return (
    <div className="mx-auto max-w-[90rem]">
      {head}
      {weekBar}

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        {[
          [plan.items.length, plan.items.length === 1 ? 'priority' : 'priorities'],
          [clients, clients === 1 ? 'client' : 'clients'],
          [`${daysPlanned}/${plan.days.length}`, 'days planned'],
          [`${pct}%`, `done (${done} of ${plan.items.length})`],
        ].map(([n, l]) => (
          <Card key={String(l)} className="p-4">
            <p className="text-[24px] font-semibold tabular-nums">{n}</p>
            <p className="text-[13px] text-muted">{l}</p>
          </Card>
        ))}
      </div>

      {plan.leftLastWeek || plan.dueNotPlanned ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-link/30 bg-pale-blue px-4 py-3 text-[14px]">
          {plan.leftLastWeek && !past ? (
            <>
              <span>
                {plan.leftLastWeek} {plan.leftLastWeek === 1 ? 'priority' : 'priorities'} from last week not done.
              </span>
              <CarryOver weekOf={plan.weekOf} count={plan.leftLastWeek} />
            </>
          ) : null}
          {plan.dueNotPlanned ? (
            <Link href="/my-tasks" className="text-link hover:underline">
              {plan.dueNotPlanned} of your tasks due by {fmtDay(plan.lastDay)} are not in this plan
            </Link>
          ) : null}
        </div>
      ) : null}

      {!past ? (
        <Card className="mb-6 p-5">
          <CardTitle className="mb-3">Add a priority</CardTitle>
          <AddPriority weekOf={plan.weekOf} days={plan.days} projects={options.projects ?? []} />
        </Card>
      ) : (
        <p className="mb-4 text-[14px] text-muted">This week is over. You can look at it, but not change it.</p>
      )}

      <section aria-label="Your week" className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        {plan.days.map((d) => {
          const list = plan.items.filter((i) => i.day === d);
          return (
            <div key={d} className={`flex flex-col gap-2 rounded-xl border p-2 ${d === today ? 'border-primary' : 'border-border'} bg-surface`} data-testid="plan-day">
              <p className="flex items-baseline justify-between px-1 text-[14px] font-semibold">
                <span>{d === today ? 'Today' : fmtDay(d)}</span>
                {list.length ? <span className="text-[12px] font-normal text-muted">{list.length}</span> : null}
              </p>
              {list.length ? <ul className="flex flex-col gap-2">{list.map(card)}</ul> : <p className="px-1 py-4 text-center text-[13px] text-muted">Free day</p>}
            </div>
          );
        })}
      </section>

      <section aria-label="Any day this week" className="mt-4 rounded-xl border border-dashed border-border p-3">
        <p className="mb-2 text-[14px] font-semibold">Any day this week</p>
        {anyDay.length ? <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{anyDay.map(card)}</ul> : <p className="text-[13px] text-muted">Priorities without a day show here. They are due on {fmtDay(plan.lastDay)}.</p>}
      </section>
    </div>
  );
}
