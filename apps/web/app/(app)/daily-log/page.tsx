// Daily Log & MIS (PRD 1.5 daily log, Loop parity). Your Daily Log is your MIS: one line per piece of
// work with the time it took. A row of days shows which are filled (8 hours), short or not filled.
import { addDays, dayDate, todayIn, ymd, type MeView, type MisDayView, type MisOptionsView, type WorkLogView } from '@opshub/shared';
import { Card, CardTitle, Chip, EmptyState, PageHeader, Progress, type ChipTone } from '@opshub/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { EditEntry, LeaveButtons } from './day-actions';
import { hrs } from '@/features/daily-log/hrs';
import { Icon } from '@/components/icons';
import { LogWorkForm } from '@/features/daily-log/log-work-form';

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
  const link = (params: Record<string, string>) => `/daily-log?${new URLSearchParams(params).toString()}`;
  const exportHref = (f: string, t: string) => `/api/v1/me/mis/export?from=${f}&to=${t}`;
  const thisMonth = monthRange(today.slice(0, 7));
  const seg = (on: boolean) => `rounded-md px-3 py-1.5 text-[14px] font-medium ${on ? 'bg-primary text-on-primary' : 'text-muted hover:text-body'}`;
  const dlBtn = 'inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 py-2 text-[14px] font-medium hover:bg-surface-alt';

  const dayBox = (d: MisDayView, opts: { inMonth?: boolean } = {}) => {
    const on = !monthView && d.date === day;
    const s = STATE[d.state];
    const p = d.target ? Math.min(100, (d.minutes / d.target) * 100) : d.minutes ? 100 : 0;
    const off = d.state === 'weekend' || d.state === 'holiday' || d.state === 'leave';
    return (
      <Link
        key={d.date}
        href={link({ week: mondayOf(d.date), day: d.date })}
        aria-current={on ? 'date' : undefined}
        data-testid="log-day"
        className={`flex h-full flex-col items-center gap-1 rounded-xl border px-2 py-3 text-center transition-colors ${
          on ? 'border-primary bg-primary text-on-primary' : off ? 'border-border bg-surface-alt' : 'border-border bg-canvas hover:border-border-strong'
        } ${opts.inMonth === false ? 'opacity-40' : ''}`}
      >
        <span className={`font-mono text-[11px] font-medium tracking-wide uppercase ${on ? 'opacity-80' : 'text-muted'}`}>{d.date === today ? 'Today' : wd.format(dayDate(d.date))}</span>
        <span className="text-[15px] font-semibold">{dm.format(dayDate(d.date))}</span>
        <Progress value={p} className={`my-1 w-4/5 ${on ? 'bg-white/25' : ''}`} barClassName={on ? 'bg-white' : d.state === 'filled' ? 'bg-success' : d.state === 'missing' || d.state === 'half' ? 'bg-error' : 'bg-primary'} />
        <span className={`text-[13px] tabular-nums ${on ? '' : 'text-muted'}`}>{d.minutes ? hrs(d.minutes) : s.label && d.state !== 'missing' ? s.label : '-'}</span>
      </Link>
    );
  };

  return (
    <div className="mx-auto max-w-6xl pb-24">
      <PageHeader title="Daily Log & MIS" description="Your Daily Log is your MIS. Add one line per piece of work with the time it took. Your manager sees it on Team MIS and in the weekly Excel file." />

      <Card id="log-form" className="mb-8 scroll-mt-20 p-5">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
          <div className="flex items-center gap-3">
            <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary text-on-primary">
              <Icon name="pencil" size={20} />
            </span>
            <div>
              <CardTitle>Log your work</CardTitle>
              <p className="text-[14px] text-muted">Add one line for each piece of work, with the time it took.</p>
            </div>
          </div>
          <div className="min-w-64 rounded-lg border border-border bg-surface-alt px-4 py-3" aria-label="Today's hours">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[14px] text-muted">
                <span className="text-[22px] font-semibold text-body tabular-nums">{hrs(todayMin)}</span> of {hrs(target)} today
              </p>
              {target && todayMin < target ? (
                <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-[12px] font-semibold text-warning">{hrs(target - todayMin)} left</span>
              ) : target ? (
                <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-[12px] font-semibold text-success">Day complete</span>
              ) : null}
            </div>
            <Progress value={pct} className="mt-2 bg-canvas" barClassName={pct >= 100 ? 'bg-success' : undefined} />
          </div>
        </div>
        <LogWorkForm options={options_} defaults={{ date: today, minutes: Math.max(0, Math.min(480, Number(q.min) || 0)) }} today={today} />
      </Card>

      <section aria-label="My MIS">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[22px] font-semibold">
            My MIS{' '}
            <span className="text-[14px] font-normal text-muted">
              {shown.length} {shown.length === 1 ? 'entry' : 'entries'} · {hrs(shownMinutes)}
            </span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="View" className="flex rounded-lg border border-border bg-canvas p-1">
              <Link href={link({ week, day })} aria-current={!monthView ? 'page' : undefined} className={seg(!monthView)}>
                Week
              </Link>
              <Link href={link({ view: 'month', month })} aria-current={monthView ? 'page' : undefined} className={seg(monthView)}>
                Month
              </Link>
            </nav>
            <div className="flex items-center rounded-lg border border-border bg-canvas text-[14px]">
              <Link
                aria-label={monthView ? 'Previous month' : 'Previous week'}
                href={monthView ? link({ view: 'month', month: shiftMonth(month, -1) }) : link({ week: ymd(addDays(dayDate(week), -7)) })}
                className="px-2.5 py-2 hover:bg-surface-alt"
              >
                ‹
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
                  className="px-2.5 py-2 hover:bg-surface-alt"
                >
                  ›
                </Link>
              ) : (
                <span className="px-2.5 py-2 text-muted/50">›</span>
              )}
            </div>
            <a className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-[14px] font-medium text-on-primary hover:opacity-90" href={exportHref(today, today)} download>
              ↓ Today&apos;s MIS
            </a>
            <a className={dlBtn} href={monthView ? exportHref(mondayOf(today), ymd(addDays(dayDate(mondayOf(today)), 6))) : exportHref(week, end)} download>
              ↓ Whole week
            </a>
            <a className={dlBtn} href={monthView ? exportHref(first, last) : exportHref(thisMonth.first, thisMonth.last)} download>
              ↓ Whole month
            </a>
          </div>
        </div>

        {monthView ? (
          <>
            <ol className="grid grid-cols-7 gap-2" aria-label={monthName.format(dayDate(first))}>
              {days.map((d) => (
                <li key={d.date}>{dayBox(d, { inMonth: d.date >= first && d.date <= last })}</li>
              ))}
            </ol>
            <p className="mt-3 text-[13px] text-muted">Click a day to see what you logged.</p>
          </>
        ) : (
          <>
            {sel ? (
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
            <ol className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" aria-label="Your week">
              {days.map((d) => (
                <li key={d.date}>{dayBox(d)}</li>
              ))}
            </ol>

            <p className="mb-2 text-[14px] font-medium">
              {fmt(day, long)}
              {day === today ? <span className="ml-2 rounded-full bg-link/10 px-2 py-0.5 text-[12px] text-link">Today</span> : null}
              {sel ? <span className="ml-2 font-normal text-muted">· {hrs(sel.minutes)} logged</span> : null}
            </p>
            {dayRows.length ? (
              <ul className="grid gap-2" aria-label="Work logged">
                {dayRows.map((e) => (
                  <li key={e.id} className="grid grid-cols-[minmax(0,12rem)_1fr_auto] items-center gap-4 rounded-xl border border-border bg-canvas px-4 py-3" data-testid="log-entry">
                    <p className="truncate font-medium">{e.clientName ?? 'No client'}</p>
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
                hint={sel?.state === 'future' ? 'This day has not come yet.' : 'Add a line above for each piece of work.'}
              />
            )}
          </>
        )}
      </section>

      {target && todayMin < target ? (
        <a
          href="#log-form"
          className="fixed right-6 bottom-6 z-40 flex items-center gap-3 rounded-2xl bg-primary px-4 py-3 text-on-primary shadow-lg hover:opacity-95"
          aria-label={`${hrs(todayMin)} of ${hrs(target)} today, ${hrs(target - todayMin)} left. Log more`}
        >
          <span aria-hidden className="relative h-9 w-9 rounded-full" style={{ background: `conic-gradient(white ${pct * 3.6}deg, rgb(255 255 255 / 0.2) 0deg)` }}>
            <span className="absolute inset-[4px] rounded-full bg-primary" />
          </span>
          <span className="text-[13px] leading-tight">
            <span className="text-[17px] font-semibold">{hrs(todayMin)}</span> of {hrs(target)} today
            <br />
            <span className="opacity-80">{hrs(target - todayMin)} left · Log more</span>
          </span>
        </a>
      ) : null}
    </div>
  );
}
