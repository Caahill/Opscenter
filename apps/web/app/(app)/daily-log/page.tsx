// Daily Log & MIS (PRD 1.5 daily log, Loop parity). Your Daily Log is your MIS: one line per piece of
// work with the time it took. A row of days shows which are filled (8 hours), short or not filled.
import { addDays, dayDate, todayIn, ymd, type MeView, type MisDayView, type MisOptionsView, type WorkLogView } from '@opshub/shared';
import { Card, CardTitle, Chip, EmptyState, PageHeader, type ChipTone } from '@opshub/ui';
import Link from 'next/link';
import { api } from '@/lib/api';
import { DeleteEntry, LeaveButtons } from './day-actions';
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

export default async function DailyLogPage({ searchParams }: { searchParams: Promise<{ week?: string; day?: string }> }) {
  const q = await searchParams;
  const me = await api<MeView>('/me');
  const today = todayIn(me.timezone);
  const week = mondayOf(isDay(q.week) ? q.week : isDay(q.day) ? q.day : today);
  const end = ymd(addDays(dayDate(week), 6));
  const day = isDay(q.day) && q.day >= week && q.day <= end ? q.day : today >= week && today <= end ? today : week;

  const [options, days, entries, todayDays] = await Promise.all([
    api<MisOptionsView>('/me/mis/options'),
    api<MisDayView[]>(`/me/mis/days?from=${week}&to=${end}`),
    api<WorkLogView[]>(`/me/worklog?from=${week}&to=${end}`),
    api<MisDayView[]>(`/me/mis/days?from=${today}&to=${today}`),
  ]);
  const options_ = { ...options, projects: options.projects ?? [] };
  const now = todayDays[0];
  const dayRows = entries.filter((e) => e.date === day);
  const sel = days.find((d) => d.date === day);
  const weekMinutes = days.reduce((t, d) => t + d.minutes, 0);
  const notFilled = days.filter((d) => d.state === 'missing' || d.state === 'half').length;
  const target = now?.target ?? 480;
  const pct = target ? Math.min(100, Math.round(((now?.minutes ?? 0) / target) * 100)) : 100;
  const link = (params: Record<string, string>) => `/daily-log?${new URLSearchParams(params).toString()}`;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Daily Log & MIS"
        description="Your Daily Log is your MIS. Add one line per piece of work with the time it took. Your team leader sees it on Team MIS and in the Excel file."
        actions={
          <a className="text-[14px] font-medium text-link hover:underline" href={`/api/v1/me/mis/export?from=${week}&to=${end}`} download>
            Download my MIS (this week)
          </a>
        }
      />

      <Card className="mb-6 p-5">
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
                <span className="text-[22px] font-semibold text-body tabular-nums">{hrs(now?.minutes ?? 0)}</span> of {hrs(target)} today
              </p>
              {target && (now?.minutes ?? 0) < target ? (
                <span className="rounded-full bg-warning/15 px-2.5 py-0.5 text-[12px] font-semibold text-warning">{hrs(target - (now?.minutes ?? 0))} left</span>
              ) : target ? (
                <span className="rounded-full bg-success/15 px-2.5 py-0.5 text-[12px] font-semibold text-success">Day complete</span>
              ) : null}
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-canvas">
              <div className={`h-full ${pct >= 100 ? 'bg-success' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>
        <LogWorkForm options={options_} defaults={{ date: today }} today={today} />
      </Card>

      <section aria-label="Your week" className="mb-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[18px] font-semibold">
            Week of {fmt(week)} <span className="text-[14px] font-normal text-muted">· {hrs(weekMinutes)} logged{notFilled ? ` · ${notFilled} not filled` : ''}</span>
          </h2>
          <div className="flex gap-3 text-[14px]">
            <Link className="text-link hover:underline" href={link({ week: ymd(addDays(dayDate(week), -7)) })}>
              ← Previous week
            </Link>
            {week !== mondayOf(today) ? (
              <Link className="text-link hover:underline" href="/daily-log">
                This week
              </Link>
            ) : null}
            {end < today ? (
              <Link className="text-link hover:underline" href={link({ week: ymd(addDays(dayDate(week), 7)) })}>
                Next week →
              </Link>
            ) : null}
          </div>
        </div>
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {days.map((d) => {
            const s = STATE[d.state];
            const on = d.date === day;
            return (
              <li key={d.date}>
                <Link
                  href={link({ week, day: d.date })}
                  aria-current={on ? 'date' : undefined}
                  className={`flex h-full flex-col gap-1 rounded-xl border p-3 ${on ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-link'} ${d.state === 'future' ? 'opacity-60' : ''}`}
                  data-testid="log-day"
                >
                  <span className="text-[13px] text-muted">{d.date === today ? 'Today' : fmt(d.date)}</span>
                  <span className="text-[18px] font-semibold tabular-nums">{d.minutes ? hrs(d.minutes) : '-'}</span>
                  {s.label ? <Chip tone={s.tone}>{s.label}</Chip> : null}
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <CardTitle>
            {fmt(day, long)}
            {sel ? <span className="ml-2 text-[14px] font-normal text-muted">{hrs(sel.minutes)} logged</span> : null}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-3">
            {sel ? (
              <LeaveButtons
                date={day}
                label={day === today ? 'today' : fmt(day)}
                state={sel.state}
                canMark={sel.state === 'missing' || sel.state === 'short'}
                canUndo={sel.ownMark && (sel.state === 'leave' || sel.state === 'half' || sel.target === 240)}
              />
            ) : null}
            <a className="text-[14px] text-link hover:underline" href={`/api/v1/me/mis/export?from=${day}&to=${day}`} download>
              Download this day
            </a>
          </div>
        </div>
        {dayRows.length ? (
          <ul className="divide-y divide-surface-alt" aria-label="Work logged">
            {dayRows.map((e) => (
              <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 py-3" data-testid="log-entry">
                <div className="min-w-0">
                  <p className="font-mono text-[12px] uppercase tracking-wide text-muted">{e.clientName ?? 'No client'}</p>
                  <p className="font-medium">
                    {e.taskId ? (
                      <Link href={`/tasks/${e.taskId}`} className="hover:text-link">
                        {e.title}
                      </Link>
                    ) : (
                      e.title
                    )}
                  </p>
                  <p className="mt-1 flex flex-wrap gap-2 text-[13px] text-muted">
                    <span>{e.activityName ?? 'No activity'}</span>
                    <span>· {e.productName ?? 'No product'}</span>
                    {e.qty > 1 ? <span>· {e.qty} activities</span> : null}
                    <span>· {STATUS_LABEL[e.statusType] ?? e.statusType}</span>
                  </p>
                  {e.notes ? <p className="mt-1 text-[14px]">{e.notes}</p> : null}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold tabular-nums">{hrs(e.minutes)}</span>
                  <DeleteEntry id={e.id} title={e.title} />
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
      </Card>
    </div>
  );
}
