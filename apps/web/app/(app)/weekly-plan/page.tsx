// Weekly Plan (PRD 1.5 weekly plan, Loop parity). Your priorities for the week, a column per working
// day plus "Any day this week". Client priorities are your To do tasks too; status shows on each card.
// Team Leaders and Admin also get a Team view of everyone's plans.
import {
  addDays,
  lastWorkingDay,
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
import { Avatar, buttonVariants, Card, Chip, EmptyState, Label, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { Icon } from '@/components/icons';
import { api } from '@/lib/api';
import { PlanBoard } from './plan-board';
import { CarryOver, type Opt } from './plan-controls';
import { STATUS_LABEL as STATUS, flag, fmtDay, fmtShort } from './plan-format';
import { ProgressRing } from '@/features/daily-log/progress-ring';

const isDay = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
function Counts({ items }: { items: PlanItemView[] }) {
  const n = (s: PlanItemView['state']) => items.filter((i) => i.state === s).length;
  const total = items.length;
  if (!total) return <Chip tone="muted">No plan yet</Chip>;
  const seg = (k: number, cls: string) => (k ? <i className={`block h-full ${cls}`} style={{ width: `${(k / total) * 100}%` }} /> : null);
  return (
    <span className="flex min-w-48 flex-col gap-1">
      <span className="flex h-2 overflow-hidden rounded-full bg-track" aria-hidden>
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

export default async function WeeklyPlanPage({ searchParams }: { searchParams: Promise<{ week?: string; view?: string; team?: string; month?: string }> }) {
  const q = await searchParams;
  const me = await api<MeView>('/me');
  const today = todayIn(me.timezone);
  const thisWeek = mondayOf(today);
  const week = isDay(q.week) ? mondayOf(q.week) : thisWeek;
  const canTeam = me.permissions.includes('mis.read');
  const canAssign = me.permissions.includes('task.assign');
  const view = canTeam && q.view === 'team' ? 'team' : q.view === 'month' ? 'month' : 'mine';
  const link = (p: Record<string, string>) => `/weekly-plan?${new URLSearchParams({ week, ...(view === 'team' ? { view } : {}), ...p }).toString()}`;
  const prev = ymd(addDays(dayDate(week), -7));
  const next = ymd(addDays(dayDate(week), 7));

  const pill = (on: boolean) => `inline-flex min-h-10 items-center rounded-full px-[13px] text-[15px] font-semibold ${on ? 'bg-primary text-on-primary' : 'text-muted hover:text-body'}`;
  const arrow = 'text-[15.5px] hover:underline';

  const head = (
    <PageHeader
      title="Weekly Plan"
      description={view === 'team' ? 'Who is working on what this week. Open a person to see their plan.' : view === 'month' ? 'Your whole month at a glance, from your weekly plans and the MIS. Open a week to change it.' : 'Your priorities for the week. Pick the day for each one; a priority with a client becomes your To do.'}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {view !== 'team' ? (
            <nav aria-label="Plan view" className="flex">
              <Link href={`/weekly-plan?week=${week}`} aria-current={view === 'mine' ? 'page' : undefined} className={pill(view === 'mine')}>
                Week
              </Link>
              <Link href={`/weekly-plan?view=month&month=${week.slice(0, 7)}`} aria-current={view === 'month' ? 'page' : undefined} className={pill(view === 'month')}>
                Month
              </Link>
            </nav>
          ) : null}
        {canTeam ? (
          <div className="flex rounded-full bg-card" role="group" aria-label="Whose plan">
            <Link href={`/weekly-plan?week=${week}`} className={pill(view === 'mine')} aria-current={view === 'mine' ? 'page' : undefined}>
              My plan
            </Link>
            <Link href={`/weekly-plan?week=${week}&view=team`} className={pill(view === 'team')} aria-current={view === 'team' ? 'page' : undefined}>
              Team
            </Link>
          </div>
        ) : null}
        </div>
      }
    />
  );
  const weekBar = (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="px-1 font-display text-[24px] font-medium tracking-[-0.04em]">
        {week === thisWeek ? 'This week' : week === ymd(addDays(dayDate(thisWeek), 7)) ? 'Next week' : `Week of ${fmtDay(week)}`}
        <span className="ml-2 text-subtle">
          {fmtDay(week)} to {fmtDay(lastWorkingDay(week))}
        </span>
      </h2>
      <div className="flex flex-wrap gap-4">
        <Link className={arrow} href={link({ week: prev })}>
          ← Previous week
        </Link>
        {week !== thisWeek ? (
          <Link className={arrow} href={link({ week: thisWeek })}>
            This week
          </Link>
        ) : null}
        <Link className={arrow} href={link({ week: next })}>
          Next week →
        </Link>
      </div>
    </div>
  );

  if (view === 'team') {
    const allTeams = await api<TeamView[]>('/teams').catch(() => [] as TeamView[]);
    const isAdmin = me.roles.includes('ADMIN');
    const teams = allTeams.filter((t) => isAdmin || t.leaderId === me.id || t.id === me.teamId || me.extraTeamIds.includes(t.id)).sort((a, b) => a.name.localeCompare(b.name));
    const teamId = teams.some((t) => t.id === q.team) ? q.team! : '';
    const people = await api<TeamPlanPersonView[]>(`/plans?week=${week}${teamId ? `&teamId=${teamId}` : ''}`);
    const groups = [...new Set(people.map((p) => p.teamName ?? 'No team'))].sort();
    const planned = people.filter((p) => p.items.length).length;
    const over = today > lastWorkingDay(week);
    return (
      <>
        {head}
        {weekBar}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="px-1 text-[15.5px] text-muted">
            {planned} of {people.length} have a plan.
          </span>
          {teams.length > 1 ? (
            <>
              <Link href={link({ team: '' })} className={buttonVariants({ variant: teamId ? 'outline' : 'default', size: 'sm' })}>
                All teams
              </Link>
              {teams.map((t) => (
                <Link key={t.id} href={link({ team: t.id })} className={buttonVariants({ variant: teamId === t.id ? 'default' : 'outline', size: 'sm' })}>
                  {t.name}
                </Link>
              ))}
            </>
          ) : null}
        </div>
        {groups.map((g) => {
          const inTeam = people.filter((p) => (p.teamName ?? 'No team') === g);
          return (
            <Card key={g} className="mb-2">
              <Label className="mb-2">
                {g} <span className="font-normal text-subtle">· {inTeam.filter((p) => p.items.length).length} of {inTeam.length} planned</span>
              </Label>
              <ul className="divide-y divide-border">
                {inTeam.map((p) => (
                  <li key={p.userId} data-testid="plan-person">
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 py-3">
                        <span className="flex items-center gap-3 font-semibold">
                          <Avatar name={p.name} />
                          <span>
                            {p.name}
                            {p.userId === me.id ? <span className="font-normal text-muted"> (you)</span> : null}
                          </span>
                        </span>
                        <Counts items={p.items} />
                      </summary>
                      {p.items.length ? (
                        <ul className="grid gap-2 pb-4 sm:grid-cols-2 lg:grid-cols-3">
                          {p.items.map((it) => (
                            <li key={it.id} className="rounded-xl bg-surface p-4 text-[15px]">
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
      </>
    );
  }

  if (view === 'month') {
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? '') ? q.month! : today.slice(0, 7);
    const [y, mo] = month.split('-').map(Number) as [number, number];
    const first = ymd(new Date(Date.UTC(y, mo - 1, 1)));
    const last = ymd(new Date(Date.UTC(y, mo, 0)));
    const mondays: string[] = [];
    for (let m = mondayOf(first); m <= last; m = ymd(addDays(dayDate(m), 7))) mondays.push(m);
    const plans = await Promise.all(mondays.map((m) => api<MyPlanView>(`/me/plan?week=${m}`)));
    const inMonth = (it: PlanItemView, p: MyPlanView) => (it.day ? it.day >= first && it.day <= last : p.lastDay >= first && p.weekOf <= last);
    const all = plans.flatMap((p) => p.items.filter((it) => inMonth(it, p)));
    const n = (f: (i: PlanItemView) => boolean) => all.filter(f).length;
    const doneN = n((i) => i.state === 'done');
    const notDone = n((i) => i.state === 'missed' || (i.state === 'wip' && i.day !== null && i.day < today));
    const clients = new Set(all.map((i) => i.clientName).filter(Boolean)).size;
    const pctAll = all.length ? Math.round((doneN / all.length) * 100) : 0;
    const shift = (by: number) => ymd(new Date(Date.UTC(y, mo - 1 + by, 1))).slice(0, 7);
    const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(dayDate(first));
    const kind = (it: PlanItemView, over: boolean) =>
      it.state === 'done' ? 'done' : it.state === 'missed' ? 'missed' : it.state === 'wip' ? (over ? 'unfinished' : 'wip') : 'planned';
    const LOOK: Record<string, { label: string; dot: string; card: string }> = {
      missed: { label: 'Not worked on', dot: 'bg-error-solid', card: 'bg-error-soft' },
      unfinished: { label: 'Not finished', dot: 'bg-warning', card: 'bg-warning-soft' },
      wip: { label: 'In progress', dot: 'bg-primary', card: 'bg-surface-alt' },
      planned: { label: 'Planned', dot: 'bg-border-strong', card: 'bg-canvas' },
      done: { label: 'Done', dot: 'bg-success', card: 'bg-leaf-soft' },
    };
    const order = ['missed', 'unfinished', 'wip', 'planned', 'done'];
    const short = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
    return (
      <>
        {head}
        <div className="mb-4 flex flex-wrap items-center justify-end gap-3">
          <div className="flex min-h-[41px] items-center rounded-xl bg-canvas px-2 text-[15.5px]">
            <Link aria-label="Previous month" href={`/weekly-plan?view=month&month=${shift(-1)}`} className="rounded-sm px-2.5 py-2 hover:bg-surface-alt">
              <Icon name="chevron" size={14} className="rotate-180" />
            </Link>
            <span className="px-2 font-medium">
              {month === today.slice(0, 7) ? 'This month · ' : ''}
              {monthLabel}
            </span>
            <Link aria-label="Next month" href={`/weekly-plan?view=month&month=${shift(1)}`} className="rounded-sm px-2.5 py-2 hover:bg-surface-alt">
              <Icon name="chevron" size={14} />
            </Link>
          </div>
        </div>
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[17px] font-semibold tracking-[-0.02em]">
                {me.name} <span className="font-normal text-muted">(you)</span>
              </p>
              <p className="text-[13px] text-muted">
                {monthLabel} · {mondays.length} weeks
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                [all.length, 'planned', ''],
                [doneN, 'done', 'text-success'],
                [notDone, 'not done', notDone ? 'text-error' : ''],
                [clients, 'clients', ''],
                [`${pctAll}%`, 'done', ''],
              ].map(([v, l, c], i) => (
                <span key={i} className="min-w-20 rounded-lg bg-surface px-4 py-2 text-center">
                  <span className={`block font-display text-[18px] font-semibold tabular-nums ${c}`}>{v}</span>
                  <span className="block text-[12px] text-muted">{l}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
            <span className="flex flex-wrap gap-3">
              {order.map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5">
                  <i aria-hidden className={`size-2.5 rounded-full ${LOOK[k]!.dot}`} />
                  {LOOK[k]!.label}
                </span>
              ))}
            </span>
            <span>Not done items are shown first in each week.</span>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {plans.map((p, wi) => {
              const items = p.items.filter((it) => inMonth(it, p));
              const over = p.lastDay < today;
              const done = items.filter((i) => i.state === 'done').length;
              const sorted = (list: PlanItemView[]) => [...list].sort((a, b) => order.indexOf(kind(a, over)) - order.indexOf(kind(b, over)));
              const inDays = p.days.filter((d) => d >= first && d <= last);
              const anyDay = items.filter((i) => !i.day);
              return (
                <section key={p.weekOf} aria-label={`Week ${wi + 1}`} className="min-w-0 rounded-section bg-surface">
                  <div className="flex flex-wrap items-center gap-4 border-b border-track px-5 py-3">
                    <p className="min-w-28">
                      <span className="block text-[14px] font-semibold">Week {wi + 1}</span>
                      <span className="text-[12px] text-muted">
                        {fmtShort(inDays[0] ?? p.weekOf)} - {fmtShort(inDays[inDays.length - 1] ?? p.lastDay)}
                      </span>
                    </p>
                    {items.length ? (
                      <span className="flex items-center gap-2 text-[13px] text-muted">
                        <span className="h-1.5 w-40 overflow-hidden rounded-full bg-track">
                          <span className="block h-full bg-success" style={{ width: `${(done / items.length) * 100}%` }} />
                        </span>
                        {done} of {items.length} done
                      </span>
                    ) : (
                      <span className="text-[13px] text-muted">Not planned</span>
                    )}
                    <Link href={`/weekly-plan?week=${p.weekOf}`} className={`${buttonVariants({ variant: 'outline', size: 'sm' })} ml-auto`}>
                      Open week
                    </Link>
                  </div>
                  <div className="relative overflow-x-auto">
                  <div className="grid min-w-[640px] gap-3 px-5 py-4" style={{ gridTemplateColumns: `repeat(${p.days.length}, minmax(0, 1fr))` }}>
                    {p.days.map((d) => {
                      const out = d < first || d > last;
                      const list = sorted(items.filter((i) => i.day === d));
                      return (
                        <div key={d} className={out ? 'opacity-40' : ''}>
                          <p className="mb-1.5 font-mono text-[11px] font-medium tracking-wide text-muted uppercase">
                            {d === today ? 'Today' : short.format(dayDate(d))} <span className="text-body">{Number(d.slice(8))}</span>
                          </p>
                          {list.length ? (
                            <ul className="grid gap-1.5">
                              {list.map((it) => (
                                <li key={it.id} className={`rounded-md px-3 py-2 ${LOOK[kind(it, over)]!.card}`}>
                                  <p className="truncate text-[12px] text-muted">{it.clientName ?? 'No client'}</p>
                                  <p className="text-[13px] leading-snug">{it.title}</p>
                                  {it.state === 'done' ? <p className="mt-0.5 text-[12px] font-bold text-leaf-ink">✓ Done</p> : null}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-[13px] text-muted">-</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  </div>
                  {anyDay.length ? (
                    <p className="border-t border-track px-5 py-2.5 text-[14px] text-muted">
                      Any day: {sorted(anyDay).map((i) => `${i.title}${i.state === 'done' ? ' ✓' : ''}`).join(' · ')}
                    </p>
                  ) : null}
                </section>
              );
            })}
          </div>
        </Card>
      </>
    );
  }

  const nextWeek = ymd(addDays(dayDate(thisWeek), 7));
  const [plan, options, users, teams, nowPlan, nextPlan] = await Promise.all([
    api<MyPlanView>(`/me/plan?week=${week}`),
    api<MisOptionsView>('/me/mis/options'),
    canAssign ? api<UserView[]>('/users').catch(() => [] as UserView[]) : Promise.resolve([] as UserView[]),
    canAssign ? api<TeamView[]>('/teams').catch(() => [] as TeamView[]) : Promise.resolve([] as TeamView[]),
    week === thisWeek ? null : api<MyPlanView>(`/me/plan?week=${thisWeek}`).catch(() => null),
    week === nextWeek ? null : api<MyPlanView>(`/me/plan?week=${nextWeek}`).catch(() => null),
  ]);
  const past = plan.lastDay < today;
  const people: Opt[] = users.filter((u) => u.active && u.id !== me.id).map((u) => ({ id: u.id, name: u.name })).sort((a, b) => a.name.localeCompare(b.name));
  const teamOpts: Opt[] = teams.map((t) => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name));
  // Loop hands finished work to the Web team; a Web person hands it to anyone.
  const web = teams.find((t) => t.department === 'WEB_DEV' && t.id !== me.teamId && !me.extraTeamIds.includes(t.id));
  const webTeam = web ? { id: web.id, name: web.name } : null;
  const done = plan.items.filter((i) => i.statusType === 'DONE').length;
  const pct = plan.items.length ? Math.round((done / plan.items.length) * 100) : 0;
  const clients = new Set(plan.items.map((i) => i.clientName).filter(Boolean)).size;
  const planned = (p: MyPlanView) => p.days.filter((d) => p.items.some((i) => i.day === d)).length;
  const range = (p: MyPlanView) => `${fmtShort(p.weekOf)} - ${fmtShort(p.days[p.days.length - 1] ?? p.lastDay)}`;
  const nowP = week === thisWeek ? plan : nowPlan;
  const nextP = week === nextWeek ? plan : nextPlan;

  const tab = (href: string, on: boolean, kicker: string, p: MyPlanView | null) => (
    <Link
      href={href}
      aria-current={on ? 'page' : undefined}
      className={`min-h-[90px] w-full rounded-section px-5 py-[15px] sm:w-[206px] ${on ? 'bg-night text-on-primary' : 'bg-card hover:bg-canvas'}`}
    >
      <span className={`block font-mono text-[12px] uppercase ${on ? 'font-bold text-leaf' : 'text-muted'}`}>{kicker}</span>
      {p ? (
        <>
          <span className="mt-0.5 block text-[16.5px] font-bold tracking-[-0.01em]">{range(p)}</span>
          <span className={`block text-[15px] ${on ? 'text-white/85' : 'text-muted'}`}>{planned(p) ? `${planned(p)} of ${p.days.length} days planned` : 'Not planned yet'}</span>
        </>
      ) : null}
    </Link>
  );

  return (
    <>
      {head}
      <div className="mb-2 flex flex-wrap items-center gap-x-3.5 gap-y-2">
        {tab(link({ week: thisWeek }), week === thisWeek, 'Now · this week', nowP)}
        {tab(link({ week: nextWeek }), week === nextWeek, 'Plan ahead · next week', nextP)}
        {week !== thisWeek && week !== nextWeek ? (
          <span className="min-h-[90px] w-full rounded-section bg-night px-5 py-[15px] text-on-primary sm:w-[206px]">
            <span className="block font-mono text-[12px] font-bold text-leaf uppercase">Week of</span>
            <span className="mt-0.5 block text-[16.5px] font-bold tracking-[-0.01em]">{range(plan)}</span>
          </span>
        ) : null}
        <form action="/weekly-plan" className="flex items-center min-h-[41px] gap-2.5 rounded-lg bg-canvas px-4 text-[15.5px]">
          <label htmlFor="pick-week" className="text-muted">
            Pick a week
          </label>
          <input id="pick-week" name="week" type="date" defaultValue={week} className="min-w-0 bg-transparent text-[15.5px]" />
          <button type="submit" className="font-medium hover:underline">
            Go
          </button>
        </form>
        <Link className={`ml-auto ${arrow}`} href={link({ week: prev })}>
          ← Previous week
        </Link>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Avatar name={me.name} size={44} />
            <div>
              <p className="text-[17px] font-semibold tracking-[-0.02em]">
                {me.name} <span className="font-normal text-muted">(you)</span>
              </p>
              <p className="text-[15.5px] text-muted">
                {plan.items.length ? `${plan.items.length} ${plan.items.length === 1 ? 'priority' : 'priorities'} this week` : 'No plan yet for this week'}
                {plan.dueNotPlanned ? (
                  <>
                    {' · '}
                    <Link href="/my-tasks" className="text-link hover:underline">
                      {plan.dueNotPlanned} assigned {plan.dueNotPlanned === 1 ? 'task' : 'tasks'} due this week not planned
                    </Link>
                  </>
                ) : null}
              </p>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-3">
            <ProgressRing value={pct} size={72} stroke={7} barClassName="text-success" label={`${done} of ${plan.items.length} priorities done`}>
              <span className="text-[16px] font-semibold tabular-nums">{pct}%</span>
            </ProgressRing>
            <div>
              <p className="text-[15.5px] font-semibold tracking-[-0.01em]">
                {plan.items.length
                  ? `${done} of ${plan.items.length} ${plan.items.length === 1 ? 'priority' : 'priorities'} done`
                  : past
                    ? 'Nothing was planned this week.'
                    : 'Your week is empty. Add your first priority.'}
              </p>
              <p className="text-[15px] text-muted">
                {plan.items.length ? 'Tick a priority when it is done.' : 'Add 3 to 5 priorities. A priority with a client also goes to your To do list.'}
              </p>
            </div>
          </div>
        </div>
        <div className="mt-[17px] mb-[18px] border-b border-border pb-[18px]">
          <div className="flex flex-wrap gap-x-[22px] gap-y-3" role="group" aria-label="This week in numbers">
            {(
              [
                ['target', plan.items.length, plan.items.length === 1 ? 'priority' : 'priorities', 'bg-primary text-on-primary'],
                ['clients', clients, clients === 1 ? 'client' : 'clients', 'bg-primary text-on-primary'],
                ['calendar', `${planned(plan)}/${plan.days.length}`, 'days planned', 'bg-warning-soft text-warning-ink'],
              ] as const
            ).map(([icon, value, label, tint]) => (
              <div key={label} className="flex items-center gap-2.5">
                <span aria-hidden className={`flex size-9 items-center justify-center rounded-md ${tint}`}>
                  <Icon name={icon === 'target' ? 'progress' : icon} size={17} />
                </span>
                <span>
                  <span className="block text-[17px] leading-tight font-bold tabular-nums">{value}</span>
                  <span className="block text-[14.5px] leading-tight text-muted">{label}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {plan.leftLastWeek && !past ? (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-warning-soft px-4 py-2.5 text-[15px] text-warning-ink">
            <span>
              {plan.leftLastWeek} {plan.leftLastWeek === 1 ? 'priority' : 'priorities'} from last week not done.
            </span>
            <CarryOver weekOf={plan.weekOf} count={plan.leftLastWeek} />
          </div>
        ) : null}

        <p className="mb-[17px] text-[15.5px] text-muted">
          {past ? (
            'This week is over. You can look at it, but not change it.'
          ) : (
            <>
              Use <b>Add priority</b>, or <b>Add here</b> under a day. <b>Drag</b> a card to move it to another day, or click it to change it.
            </>
          )}
        </p>

        <PlanBoard
          weekOf={plan.weekOf}
          days={plan.days}
          lastDay={plan.lastDay}
          today={today}
          items={plan.items}
          editable={!past}
          over={past}
          projects={options.projects ?? []}
          teams={teamOpts}
          people={people}
          webTeam={webTeam}
          canAssign={canAssign}
        />
      </Card>
    </>
  );
}
