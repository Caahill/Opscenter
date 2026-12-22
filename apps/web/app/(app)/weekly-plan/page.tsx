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
import { Card, CardTitle, Chip, EmptyState, PageHeader } from '@opshub/ui';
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

  const head = (
    <PageHeader
      title="Weekly Plan"
      description={view === 'team' ? 'Who is working on what this week. Open a person to see their plan.' : view === 'month' ? 'Your whole month at a glance, from your weekly plans and the MIS. Open a week to change it.' : 'Your priorities for the week. Pick the day for each one; a priority with a client becomes your To do.'}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {view !== 'team' ? (
            <nav aria-label="Plan view" className="flex rounded-lg border border-border bg-canvas p-1 text-[14px]">
              <Link href={`/weekly-plan?week=${week}`} aria-current={view === 'mine' ? 'page' : undefined} className={`rounded-md px-3 py-1 font-medium ${view === 'mine' ? 'bg-primary text-on-primary' : 'text-muted hover:text-body'}`}>
                Week
              </Link>
              <Link href={`/weekly-plan?view=month&month=${week.slice(0, 7)}`} aria-current={view === 'month' ? 'page' : undefined} className={`rounded-md px-3 py-1 font-medium ${view === 'month' ? 'bg-primary text-on-primary' : 'text-muted hover:text-body'}`}>
                Month
              </Link>
            </nav>
          ) : null}
        {canTeam ? (
          <div className="flex rounded-md border border-border text-[14px]" role="group" aria-label="Whose plan">
            <Link href={`/weekly-plan?week=${week}`} className={`px-3 py-1.5 ${view === 'mine' ? 'bg-primary text-on-primary' : ''}`} aria-current={view === 'mine' ? 'page' : undefined}>
              My plan
            </Link>
            <Link href={`/weekly-plan?week=${week}&view=team`} className={`px-3 py-1.5 ${view === 'team' ? 'bg-primary text-on-primary' : ''}`} aria-current={view === 'team' ? 'page' : undefined}>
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
      <h2 className="text-[18px] font-semibold">
        {week === thisWeek ? 'This week' : week === ymd(addDays(dayDate(thisWeek), 7)) ? 'Next week' : `Week of ${fmtDay(week)}`}
        <span className="ml-2 text-[14px] font-normal text-muted">
          {fmtDay(week)} to {fmtDay(lastWorkingDay(week))}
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
    const teams = allTeams.filter((t) => isAdmin || t.leaderId === me.id || t.id === me.teamId || me.extraTeamIds.includes(t.id)).sort((a, b) => a.name.localeCompare(b.name));
    const teamId = teams.some((t) => t.id === q.team) ? q.team! : '';
    const people = await api<TeamPlanPersonView[]>(`/plans?week=${week}${teamId ? `&teamId=${teamId}` : ''}`);
    const groups = [...new Set(people.map((p) => p.teamName ?? 'No team'))].sort();
    const planned = people.filter((p) => p.items.length).length;
    const over = today > lastWorkingDay(week);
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
      missed: { label: 'Not worked on', dot: 'bg-error', card: 'border-error/40 bg-error/5' },
      unfinished: { label: 'Not finished', dot: 'bg-warning', card: 'border-warning/40 bg-warning/5' },
      wip: { label: 'In progress', dot: 'bg-link', card: 'border-link/40 bg-link/5' },
      planned: { label: 'Planned', dot: 'bg-muted', card: 'border-border bg-canvas' },
      done: { label: 'Done', dot: 'bg-success', card: 'border-success/40 bg-success/5' },
    };
    const order = ['missed', 'unfinished', 'wip', 'planned', 'done'];
    const short = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
    return (
      <div className="mx-auto max-w-[90rem]">
        {head}
        <div className="mb-4 flex flex-wrap items-center justify-end gap-3">
          <div className="flex items-center rounded-lg border border-border bg-canvas text-[14px]">
            <Link aria-label="Previous month" href={`/weekly-plan?view=month&month=${shift(-1)}`} className="px-2.5 py-2 hover:bg-surface-alt">
              ‹
            </Link>
            <span className="px-2 font-medium">
              {month === today.slice(0, 7) ? 'This month · ' : ''}
              {monthLabel}
            </span>
            <Link aria-label="Next month" href={`/weekly-plan?view=month&month=${shift(1)}`} className="px-2.5 py-2 hover:bg-surface-alt">
              ›
            </Link>
          </div>
        </div>
        <Card className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[17px] font-semibold">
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
                <span key={i} className="min-w-20 rounded-lg border border-border bg-surface px-3 py-1.5 text-center">
                  <span className={`block text-[18px] font-semibold tabular-nums ${c}`}>{v}</span>
                  <span className="block text-[12px] text-muted">{l}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
            <span className="flex flex-wrap gap-3">
              {order.map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5">
                  <i aria-hidden className={`h-2 w-2 rounded-sm ${LOOK[k]!.dot}`} />
                  {LOOK[k]!.label}
                </span>
              ))}
            </span>
            <span>Not done items are shown first in each week.</span>
          </div>
          <div className="grid gap-4">
            {plans.map((p, wi) => {
              const items = p.items.filter((it) => inMonth(it, p));
              const over = p.lastDay < today;
              const done = items.filter((i) => i.state === 'done').length;
              const sorted = (list: PlanItemView[]) => [...list].sort((a, b) => order.indexOf(kind(a, over)) - order.indexOf(kind(b, over)));
              const inDays = p.days.filter((d) => d >= first && d <= last);
              const anyDay = items.filter((i) => !i.day);
              return (
                <section key={p.weekOf} aria-label={`Week ${wi + 1}`} className="rounded-xl border border-border">
                  <div className="flex flex-wrap items-center gap-4 border-b border-border px-4 py-2.5">
                    <p className="min-w-28">
                      <span className="block text-[14px] font-semibold">Week {wi + 1}</span>
                      <span className="text-[12px] text-muted">
                        {fmtShort(inDays[0] ?? p.weekOf)} - {fmtShort(inDays[inDays.length - 1] ?? p.lastDay)}
                      </span>
                    </p>
                    {items.length ? (
                      <span className="flex items-center gap-2 text-[13px] text-muted">
                        <span className="h-1.5 w-40 overflow-hidden rounded-full bg-surface-alt">
                          <span className="block h-full bg-success" style={{ width: `${(done / items.length) * 100}%` }} />
                        </span>
                        {done} of {items.length} done
                      </span>
                    ) : (
                      <span className="text-[13px] text-muted">Not planned</span>
                    )}
                    <Link href={`/weekly-plan?week=${p.weekOf}`} className="ml-auto rounded-lg border border-border px-3 py-1 text-[13px] font-medium hover:bg-surface-alt">
                      Open week ›
                    </Link>
                  </div>
                  <div className="grid gap-2 p-3" style={{ gridTemplateColumns: `repeat(${p.days.length}, minmax(0, 1fr))` }}>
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
                                <li key={it.id} className={`rounded-lg border px-2 py-1.5 ${LOOK[kind(it, over)]!.card}`}>
                                  <p className="truncate text-[11px] text-muted italic">{it.clientName ?? 'No client'}</p>
                                  <p className="text-[13px] leading-snug">{it.title}</p>
                                  {it.state === 'done' ? <p className="mt-0.5 text-[10px] font-bold tracking-wide text-success uppercase">✓ Done</p> : null}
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
                  {anyDay.length ? (
                    <p className="border-t border-border px-4 py-2 text-[13px] text-muted">
                      Any day: {sorted(anyDay).map((i) => `${i.title}${i.state === 'done' ? ' ✓' : ''}`).join(' · ')}
                    </p>
                  ) : null}
                </section>
              );
            })}
          </div>
        </Card>
      </div>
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
  const initials = me.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const tab = (href: string, on: boolean, kicker: string, p: MyPlanView | null) => (
    <Link
      href={href}
      aria-current={on ? 'page' : undefined}
      className={`min-w-48 rounded-xl border px-4 py-2.5 ${on ? 'border-primary bg-primary text-on-primary' : 'border-border bg-canvas hover:bg-surface-alt'}`}
    >
      <span className={`block font-mono text-[11px] font-medium tracking-wide uppercase ${on ? 'opacity-80' : 'text-muted'}`}>{kicker}</span>
      {p ? (
        <>
          <span className="block text-[16px] font-semibold">{range(p)}</span>
          <span className={`block text-[12px] ${on ? 'opacity-80' : 'text-muted'}`}>{planned(p) ? `${planned(p)} of ${p.days.length} days planned` : 'Not planned yet'}</span>
        </>
      ) : null}
    </Link>
  );

  return (
    <div className="mx-auto max-w-[90rem]">
      {head}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {tab(link({ week: thisWeek }), week === thisWeek, 'Now · this week', nowP)}
        {tab(link({ week: nextWeek }), week === nextWeek, 'Plan ahead · next week', nextP)}
        {week !== thisWeek && week !== nextWeek ? (
          <span className="rounded-xl border border-primary bg-primary px-4 py-2.5 text-on-primary">
            <span className="block font-mono text-[11px] font-medium tracking-wide uppercase opacity-80">Week of</span>
            <span className="block text-[16px] font-semibold">{range(plan)}</span>
          </span>
        ) : null}
        <form action="/weekly-plan" className="flex items-center gap-2 rounded-full border border-border bg-canvas px-3 py-1.5 text-[14px]">
          <label htmlFor="pick-week" className="text-muted">
            Pick a week
          </label>
          <input id="pick-week" name="week" type="date" defaultValue={week} className="bg-transparent text-[14px]" />
          <button type="submit" className="font-medium hover:underline">
            Go
          </button>
        </form>
        <Link className="ml-auto text-[14px] text-link hover:underline" href={link({ week: prev })}>
          ← Previous week
        </Link>
      </div>

      <Card className="p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-[15px] font-semibold text-on-primary">
              {initials}
            </span>
            <div>
              <p className="text-[17px] font-semibold">
                {me.name} <span className="font-normal text-muted">(you)</span>
              </p>
              <p className="text-[13px] text-muted">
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
          <div className="flex items-center gap-4">
            <ProgressRing value={pct} size={72} stroke={8} barClassName="text-success" label={`${done} of ${plan.items.length} priorities done`}>
              <span className="text-[16px] font-semibold tabular-nums">{pct}%</span>
            </ProgressRing>
            <div>
              <p className="text-[16px] font-semibold">
                {plan.items.length
                  ? `${done} of ${plan.items.length} ${plan.items.length === 1 ? 'priority' : 'priorities'} done`
                  : past
                    ? 'Nothing was planned this week.'
                    : 'Your week is empty. Add your first priority.'}
              </p>
              <p className="text-[13px] text-muted">
                {plan.items.length ? 'Tick a priority when it is done.' : 'Add 3 to 5 priorities. A priority with a client also goes to your To do list.'}
              </p>
            </div>
          </div>
          {/* Small counts with coloured icons (screen review). */}
          <div className="flex flex-wrap gap-5" role="group" aria-label="This week in numbers">
            {(
              [
                ['target', plan.items.length, plan.items.length === 1 ? 'priority' : 'priorities', 'bg-[#f1edfd] text-[#6647f0]'],
                ['clients', clients, clients === 1 ? 'client' : 'clients', 'bg-[#e8f3ff] text-link'],
                ['calendar', `${planned(plan)}/${plan.days.length}`, 'days planned', 'bg-[#fff4e5] text-[#c2410c]'],
              ] as const
            ).map(([icon, value, label, tint]) => (
              <div key={label} className="flex items-center gap-2.5">
                <span aria-hidden className={`flex size-9 items-center justify-center rounded-lg ${tint}`}>
                  <Icon name={icon === 'target' ? 'progress' : icon} size={17} />
                </span>
                <span>
                  <span className="block text-[17px] font-semibold leading-none tabular-nums">{value}</span>
                  <span className="mt-0.5 block text-[12px] text-muted">{label}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {plan.leftLastWeek && !past ? (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface-alt px-4 py-2.5 text-[14px]">
            <span>
              {plan.leftLastWeek} {plan.leftLastWeek === 1 ? 'priority' : 'priorities'} from last week not done.
            </span>
            <CarryOver weekOf={plan.weekOf} count={plan.leftLastWeek} />
          </div>
        ) : null}

        <p className="mb-3 text-[13px] text-muted">
          {past ? (
            'This week is over. You can look at it, but not change it.'
          ) : (
            <>
              Use <b className="text-body">Add priority</b>, or <b className="text-body">Add here</b> under a day. <b className="text-body">Drag</b> a card to move it to another day, or click it to change it.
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
    </div>
  );
}
