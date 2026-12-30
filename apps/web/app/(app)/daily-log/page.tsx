// Daily Log & MIS (PRD 1.5 daily log, Loop parity). Your Daily Log is your MIS: one line per piece of
// work with the time it took. The week row at the top shows which days are filled (8 hours), short or
// not filled; a missed past day is red with "Fill now". A ring shows today's hours against the day goal.
import { addDays, dayDate, todayIn, ymd, type MeView, type MisDayView, type MisOptionsView, type WorkLogView } from '@opshub/shared';
import { buttonVariants, Card, Chip, EmptyState, Label, PageHeader, Progress, Ring, type ChipTone } from '@opshub/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { EditEntry, LeaveButtons } from './day-actions';
import { hrs } from '@/features/daily-log/hrs';
import { Icon } from '@/components/icons';
import { LogWorkForm } from '@/features/daily-log/log-work-form';
import { ProgressRing } from '@/features/daily-log/progress-ring';

const STATE: Record<MisDayView['state'], { label: string; tone: ChipTone }> = {
  filled: { label: 'Filled', tone: 'success' },
  short: { label: 'Short', tone: 'warning' },
  missing: { label: 'Not filled', tone: 'danger' },
  half: { label: 'Half day, not filled', tone: 'danger' },
  leave: { label: 'Leave', tone: 'muted' },
  holiday: { label: 'Holiday', tone: 'muted' },
  weekend: { label: 'Off', tone: 'muted' },
  future: { label: '', tone: 'muted' },
};
const STATUS_LABEL: Record<string, string> = { ACTIVE: 'In progress', DONE: 'Done' };

const mondayOf = (day: string) => {
  const d = dayDate(day);
  return ymd(addDays(d, -((d.getUTCDay() || 7) - 1)));
};
const isDay = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const short = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const long = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fmt = (day: string, f = short) => f.format(dayDate(day));
const dm = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const wd = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const isMonth = (s: string | undefined): s is string => !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
/** First and last day of a "YYYY-MM" month. */
const monthRange = (m: string) => {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  return { first: ymd(new Date(Date.UTC(y, mo - 1, 1))), last: ymd(new Date(Date.UTC(y, mo, 0))) };
};
const shiftMonth = (m: string, by: number) => {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  return ymd(new Date(Date.UTC(y, mo - 1 + by, 1))).slice(0, 7);
};

export default async function DailyLogPage({ searchParams }: { searchParams: Promise<{ week?: string; day?: string; view?: string; month?: string; min?: string }> }) {
  const q = await searchParams;
  const me = await api<MeView>('/me');
  if (me.roles.includes('ADMIN') || !me.permissions.includes('worklog.write')) redirect('/');
  const today = todayIn(me.timezone);
  const monthView = q.view === 'month';
  const month = isMonth(q.month) ? q.month : (isDay(q.day) ? q.day : today).slice(0, 7);
  const week = mondayOf(isDay(q.week) ? q.week : isDay(q.day) ? q.day : today);
  const end = ymd(addDays(dayDate(week), 6));
  const day = isDay(q.day) && q.day >= week && q.day <= end ? q.day : today >= week && today <= end ? today : week;
  const { first, last } = monthRange(month);
  // Month view: whole weeks around the month, so the grid lines up Monday to Sunday.
  const gridFrom = mondayOf(first);
  const gridTo = ymd(addDays(dayDate(mondayOf(last)), 6));
  const from = monthView ? gridFrom : week;
  const to = monthView ? gridTo : end;

  const [options, days, entries, todayDays] = await Promise.all([
    api<MisOptionsView>('/me/mis/options'),
    api<MisDayView[]>(`/me/mis/days?from=${from}&to=${to}`),
    api<WorkLogView[]>(`/me/worklog?from=${from}&to=${to}`),
    api<MisDayView[]>(`/me/mis/days?from=${today}&to=${today}`),
  ]);
  const options_ = { ...options, projects: options.projects ?? [] };
  const now = todayDays[0];
  const dayRows = entries.filter((e) => e.date === day);
  const sel = days.find((d) => d.date === day);
  const shown = monthView ? entries.filter((e) => e.date >= first && e.date <= last) : entries;
  const shownMinutes = shown.reduce((t, e) => t + e.minutes, 0);
  const target = now?.target ?? 480;
  const todayMin = now?.minutes ?? 0;
  const pct = target ? Math.min(100, Math.round((todayMin / target) * 100)) : 100;
  const onLeaveToday = now?.state === 'leave';
  /** A past working day with no time: red, with "Fill now". */
  const missed = (d: MisDayView) => d.date < today && (d.state === 'missing' || d.state === 'half');
  const missedDays = monthView ? [] : days.filter(missed);
  // A day picked on the strip (today or before) is where the next line goes, so "Fill now" lands ready.
  const formDate = isDay(q.day) && q.day === day && day <= today ? day : today;
  const link = (params: Record<string, string>) => `/daily-log?${new URLSearchParams(params).toString()}`;
  const exportHref = (f: string, t: string) => `/api/v1/me/mis/export?from=${f}&to=${t}`;
  const thisMonth = monthRange(today.slice(0, 7));
  const seg = (on: boolean) => `inline-flex min-h-10 items-center rounded-full px-4 text-[15px] font-semibold ${on ? 'bg-primary text-on-primary' : 'text-muted hover:text-body'}`;
  const dlBtn = buttonVariants({ variant: 'outline', size: 'sm' });

  const dayBox = (d: MisDayView, opts: { inMonth?: boolean } = {}) => {
    const on = !monthView && d.date === day;
    const s = STATE[d.state];
    const p = d.target ? Math.min(100, (d.minutes / d.target) * 100) : d.minutes ? 100 : 0;
    const late = missed(d);
    return (
      <Link
        key={d.date}
        href={`${link({ week: mondayOf(d.date), day: d.date })}${late ? '#log-form' : ''}`}
        aria-current={on ? 'date' : undefined}
        aria-label={late ? `${fmt(d.date)}, not filled. Fill now` : undefined}
        data-testid="log-day"
        className={`flex h-full min-h-[119px] flex-col items-center rounded-section px-3 pt-[15px] pb-3.5 text-center transition-colors ${
          on ? 'bg-primary text-on-primary' : late ? 'bg-error-soft hover:bg-error-soft/70' : 'bg-surface hover:bg-surface-alt'
        } ${opts.inMonth === false ? 'opacity-40' : ''}`}
      >
        <span className={`font-mono text-[12px] uppercase ${on ? 'opacity-80' : 'text-muted'}`}>{d.date === today ? 'Today' : wd.format(dayDate(d.date))}</span>
        <span className="mt-1.5 text-[16px] font-bold tracking-[-0.01em]">{dm.format(dayDate(d.date))}</span>
        <Progress value={p} className={`mt-2.5 mb-3 h-[5px] w-[86%] ${on ? 'bg-white/25' : late ? 'bg-error/15' : ''}`} barClassName={on ? 'bg-leaf' : d.state === 'filled' ? 'bg-success' : d.state === 'missing' || d.state === 'half' ? 'bg-error' : 'bg-primary'} />
        {late && !on ? (
          <span className="text-[14px] leading-tight font-bold text-error underline underline-offset-2">Fill now</span>
        ) : (
          <span className={`text-[14px] leading-tight tabular-nums ${on ? '' : 'text-muted'}`}>{d.minutes ? hrs(d.minutes) : s.label && d.state !== 'missing' ? s.label : '-'}</span>
        )}
      </Link>
    );
  };

  const periodNav = (
    <div className="flex min-h-[38px] items-center rounded-md bg-surface-alt px-2 text-[15.5px]">
      <Link
        aria-label={monthView ? 'Previous month' : 'Previous week'}
        href={monthView ? link({ view: 'month', month: shiftMonth(month, -1) }) : link({ week: ymd(addDays(dayDate(week), -7)) })}
        className="rounded-sm px-2.5 py-2 hover:bg-track"
      >
        <Icon name="chevron" size={14} className="rotate-180" />
      </Link>
      <span className="px-2 font-medium">
        {monthView
          ? `${month === today.slice(0, 7) ? 'This month · ' : ''}${monthName.format(dayDate(first))}`
          : `${week === mondayOf(today) ? 'This week · ' : ''}${dm.format(dayDate(week))} - ${dm.format(dayDate(end))}`}
      </span>
      {(monthView ? last < today : end < today) ? (
        <Link
          aria-label={monthView ? 'Next month' : 'Next week'}
          href={monthView ? link({ view: 'month', month: shiftMonth(month, 1) }) : link({ week: ymd(addDays(dayDate(week), 7)) })}
          className="rounded-sm px-2.5 py-2 hover:bg-track"
        >
          <Icon name="chevron" size={14} />
        </Link>
      ) : (
        <span aria-hidden className="px-2.5 py-2 text-muted/60">
            <Icon name="chevron" size={14} />
          </span>
      )}
    </div>
  );

  return (
    <div className="pb-24">
      <PageHeader title="Daily Log & MIS" description="Your Daily Log is your MIS. Add one line per piece of work with the time it took. Your manager sees it on Team MIS and in the weekly Excel file." />

      {monthView ? null : (
        <Card className="mb-2">
          <div className="mb-[18px] flex flex-wrap items-center justify-between gap-3">
            <div>
              <Label className="text-[16px]">Your week</Label>
              <p className="text-[15.5px] text-muted">
                {missedDays.length ? (
                  <span className="text-error">
                    {missedDays.length} {missedDays.length === 1 ? 'day' : 'days'} not filled. Click a red day to fill it now.
                  </span>
                ) : (
                  'Click a day to see what you logged.'
                )}
              </p>
            </div>
            {periodNav}
          </div>
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" aria-label="Your week">
            {days.map((d) => (
              <li key={d.date}>{dayBox(d)}</li>
            ))}
          </ol>
        </Card>
      )}

      <Card id="log-form" className="mb-2 scroll-mt-20">
        <div className="mb-4 flex flex-wrap items-center gap-6 border-b border-border pb-5">
          <ProgressRing
            value={onLeaveToday ? 0 : pct}
            label={onLeaveToday ? 'On leave today' : `${hrs(todayMin)} of ${hrs(target)} logged today`}
            barClassName="text-success"
          >
            {onLeaveToday ? (
              <span className="text-[16px] font-semibold">On leave</span>
            ) : (
              <>
                <span className="font-display text-[23px] leading-tight font-bold tabular-nums">{hrs(todayMin)}</span>
                <span className="text-[15px] text-muted">of {hrs(target)} today</span>
              </>
            )}
          </ProgressRing>
          <div className="grid min-w-0 flex-1 basis-60 gap-3.5">
            <div className="flex items-center gap-3">
              <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary">
                <Icon name="pencil" size={20} />
              </span>
              <div>
                <Label className="text-[16px]">Log your work</Label>
                <p className="text-[15.5px] text-muted">Add one line for each piece of work, with the time it took.</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onLeaveToday ? (
                <Chip tone="muted">You are on leave today</Chip>
              ) : target && todayMin < target ? (
                <Chip tone="warning">
                  {hrs(target - todayMin)} left{target === 240 ? ' · half day' : ''}
                </Chip>
              ) : target ? (
                <Chip tone="success">Day complete</Chip>
              ) : null}
              {now ? (
                <LeaveButtons
                  date={today}
                  label={dm.format(dayDate(today))}
                  state={now.state}
                  canMark={now.state === 'missing' || now.state === 'short'}
                  canUndo={now.ownMark && (now.state === 'leave' || now.state === 'half' || now.target === 240)}
                  today
                />
              ) : null}
            </div>
          </div>
        </div>
        <LogWorkForm key={formDate} options={options_} defaults={{ date: formDate, minutes: Math.max(0, Math.min(480, Number(q.min) || 0)) }} today={today} />
      </Card>

      <section aria-label="My MIS" className="rounded-section bg-card p-[22px]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-[24px] font-medium tracking-[-0.04em]">
            My MIS{' '}
            <span className="text-subtle">
              {shown.length} {shown.length === 1 ? 'entry' : 'entries'} · {hrs(shownMinutes)}
            </span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="View" className="flex">
              <Link href={link({ week, day })} aria-current={!monthView ? 'page' : undefined} className={seg(!monthView)}>
                Week
              </Link>
              <Link href={link({ view: 'month', month })} aria-current={monthView ? 'page' : undefined} className={seg(monthView)}>
                Month
              </Link>
            </nav>
            {monthView ? periodNav : null}
            <a className={buttonVariants({ size: 'sm' })} href={exportHref(today, today)} download>
              <Icon name="down" size={15} /> Today&apos;s MIS
            </a>
            <a className={dlBtn} href={monthView ? exportHref(mondayOf(today), ymd(addDays(dayDate(mondayOf(today)), 6))) : exportHref(week, end)} download>
              <Icon name="down" size={15} /> Whole week
            </a>
            <a className={dlBtn} href={monthView ? exportHref(first, last) : exportHref(thisMonth.first, thisMonth.last)} download>
              <Icon name="down" size={15} /> Whole month
            </a>
          </div>
        </div>

        {monthView ? (
          <>
            <div className="relative overflow-x-auto">
            <ol className="grid min-w-[680px] grid-cols-7 gap-2" aria-label={monthName.format(dayDate(first))}>
              {days.map((d) => (
                <li key={d.date}>{dayBox(d, { inMonth: d.date >= first && d.date <= last })}</li>
              ))}
            </ol>
            </div>
            <p className="mt-3 text-[13px] text-muted">Click a day to see what you logged.</p>
          </>
        ) : (
          <>
            {sel && day !== today ? (
              <div className="mb-3">
                <LeaveButtons
                  date={day}
                  label={dm.format(dayDate(day))}
                  state={sel.state}
                  canMark={sel.state === 'missing' || sel.state === 'short'}
                  canUndo={sel.ownMark && (sel.state === 'leave' || sel.state === 'half' || sel.target === 240)}
                />
              </div>
            ) : null}
            <p className="mb-3 text-[15px] font-semibold">
              {fmt(day, long)}
              {day === today ? <Chip tone="accent" className="ml-2">Today</Chip> : null}
              {sel ? <span className="ml-2 font-normal text-muted">· {hrs(sel.minutes)} logged</span> : null}
            </p>
            {dayRows.length ? (
              <ul className="grid gap-2" aria-label="Work logged">
                {dayRows.map((e) => (
                  <li key={e.id} className="grid items-center gap-x-4 gap-y-1 rounded-section bg-surface px-5 py-3.5 md:grid-cols-[minmax(0,12rem)_1fr_auto]" data-testid="log-entry">
                    <p className="truncate font-semibold">{e.clientName ?? 'No client'}</p>
                    <div className="min-w-0">
                      <p className="font-medium">
                        {e.taskId ? (
                          <Link href={`/tasks/${e.taskId}`} className="hover:text-link">
                            {e.title}
                          </Link>
                        ) : (
                          e.title
                        )}
                      </p>
                      <p className="text-[13px] text-muted">
                        {e.activityName ?? 'No activity'} · {e.productName ?? 'No product'}
                        {e.qty > 1 ? ` · ${e.qty} activities` : ''}
                        {e.notes ? ` · ${e.notes}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums">{hrs(e.minutes)}</span>
                      <Chip tone={e.statusType === 'DONE' ? 'success' : 'warning'}>{STATUS_LABEL[e.statusType] ?? e.statusType}</Chip>
                      <EditEntry entry={e} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title={sel?.state === 'leave' ? 'On leave' : sel?.state === 'holiday' ? 'Holiday' : 'Nothing logged'}
                hint={sel?.state === 'future' ? 'This day has not come yet.' : sel && missed(sel) ? 'This day is not filled. Add a line above for each piece of work.' : 'Add a line above for each piece of work.'}
              />
            )}
          </>
        )}
      </section>

      {target && todayMin < target ? (
        <a
          href="#log-form"
          className="fixed right-4 bottom-4 z-10 flex min-h-[65px] items-center gap-3 rounded-xxl bg-night py-3 pr-[22px] pl-3.5 text-on-primary shadow-panel hover:opacity-95 lg:right-6 lg:bottom-6"
          aria-label={`${hrs(todayMin)} of ${hrs(target)} today, ${hrs(target - todayMin)} left. Log more`}
        >
          <Ring value={pct} size={34} stroke={5} trackClassName="text-white/25" barClassName="text-leaf" />
          <span className="text-[15px] leading-snug">
            <b>{hrs(todayMin)}</b> of {hrs(target)} today
            <br />
            <span className="text-white/85">{hrs(target - todayMin)} left · </span>
            <span className="font-semibold text-leaf">Log more</span>
          </span>
        </a>
      ) : null}
    </div>
  );
}
