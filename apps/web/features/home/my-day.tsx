// Home, your own day (redesign, 30 Dec 2026): four figures, the week's Daily Log, what to do next, keyword
// movement and this month's blogs for the SEO teams, Ask Ops Hub, your work and your plan. Every number
// comes from what the API sent this person; a card whose list they may not open is left out.
import { homeSentence, homeWeekLog, daysLate, oldestLate, type CapacityView, type ContentMonthView, type MeDashboardView, type MeView, type MisDayView, type MyNudgesView, type MyPlanView, type RankingOverviewView, type TaskView } from '@opshub/shared';
import { Button, Card, Chip, BigNumber, Ticks } from '@opshub/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { MovementBars } from '@/features/rankings/movement-bars';
import { nextStep, isDone, waitingDays } from '@/features/content/content-parts';
import { hrs } from '@/features/daily-log/hrs';
import { apiIfAllowed } from '@/lib/api';
import { plural } from '@/lib/format';
import { AskBox } from './ask-box';
import { actionsFor } from './needs-action';
import { RoundLink } from './round-link';

const part = (day: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
const short = (day: string) => `${part(day, { weekday: 'short' })} ${Number(day.slice(8))}`;
const oneDecimal = (n: number) => String(Math.round(n * 10) / 10);

function Figure({ value, unit, label, chip }: { value: string; unit?: string; label: string; chip?: ReactNode }) {
  return (
    <div className="min-w-0">
      <BigNumber value={value} unit={unit ? <span className="text-muted">{unit}</span> : undefined} height={43} />
      <p className="mt-2.5 flex min-h-7 flex-wrap items-center gap-2 text-[15.5px] text-muted">
        {label}
        {chip}
      </p>
    </div>
  );
}

const DAY_LOOK = { open: 'bg-error-soft text-error-ink hover:bg-error-bright/40', part: 'bg-warning-soft text-warning-ink', full: 'bg-leaf-soft text-leaf-ink', off: 'bg-card text-body' };

function DayTile({ d, today }: { d: MisDayView; today: string }) {
  const past = d.date < today;
  const open = past && d.target > 0 && d.minutes < d.target;
  const words = d.state === 'leave' ? 'On leave' : d.state === 'holiday' ? 'Holiday' : !past ? 'Coming up' : !open ? hrs(d.minutes) : d.minutes ? `${hrs(d.minutes)} of ${hrs(d.target)}` : 'Fill now';
  const look = open ? (d.minutes ? DAY_LOOK.part : DAY_LOOK.open) : past && d.target > 0 ? DAY_LOOK.full : DAY_LOOK.off;
  const body = (
    <>
      <span className="block truncate font-semibold tracking-[-0.02em]">{short(d.date)}</span>
      <span className="block truncate">{words}</span>
    </>
  );
  const cls = `min-w-[86px] flex-1 rounded-xl px-3.5 py-2.5 text-[14.5px] leading-[1.25] ${look}`;
  return past ? (
    <Link href={`/daily-log?day=${d.date}`} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function WeekStrip({ days, n }: { days: MisDayView[]; n: MyNudgesView }) {
  return (
    <nav aria-label="Daily Log this week" className="flex flex-wrap items-center gap-1.5">
      {days.map((d) =>
        d.date === n.today ? (
          <div key={d.date} aria-current="date" className="flex min-h-[65px] w-full items-center justify-between gap-3 rounded-xxl bg-nav-active py-2.5 pr-3 pl-5 text-[14.5px] leading-[1.3] font-semibold text-white sm:w-auto sm:min-w-[300px] sm:flex-[3.3]">
            <span className="min-w-0">
              <span className="block">
                Today, {Number(d.date.slice(8))} {part(d.date, { month: 'short' })}
              </span>
              <span className="block font-medium">{n.onLeave ? 'You are on leave' : d.state === 'holiday' ? 'Office holiday' : `${hrs(d.minutes)} of ${hrs(d.target || 480)} logged`}</span>
            </span>
            <Button asChild variant="leaf">
              <Link href="/daily-log">Log my work</Link>
            </Button>
          </div>
        ) : (
          <DayTile key={d.date} d={d} today={n.today} />
        ),
      )}
    </nav>
  );
}

function SuggestedNext({ n, open }: { n: MyNudgesView; open: MisDayView[] }) {
  const first = open[0];
  const next = actionsFor(n)[0];
  const two = open.slice(0, 2).map((d) => part(d.date, { weekday: 'long' }));
  const s = first
    ? {
        text: open.length > 1 ? `Fill ${two.join(' and ')} first. That clears ${open.length === 2 ? 'both red days' : 'the oldest red days'}.` : `Fill ${two[0]} first. That clears your red day.`,
        label: `Fill ${two[0]}`,
        href: `/daily-log?day=${first.date}`,
      }
    : next
      ? { text: `${next.title}.`, label: next.label, href: next.href }
      : { text: 'All clear. Your Daily Log and week plan are up to date.', label: 'See my tasks', href: '/my-tasks' };
  return (
    <section aria-label="Suggested next" data-testid="needs-action" className="flex min-h-[306px] flex-col items-center rounded-section bg-leafy px-4 pt-[22px] pb-[22px] text-center text-leaf-ink">
      <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">Suggested next</h2>
      <span aria-hidden className="mt-4 size-[62px] shrink-0 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,#ffffff_30%,#c8f8d0_100%)] shadow-[0_8px_16px_-4px_rgb(11_42_20/0.25)]" />
      <p className="mt-4 mb-4 max-w-[180px] text-[15.5px] leading-[1.35] font-medium">{s.text}</p>
      <Button asChild className="mt-auto">
        <Link href={s.href}>{s.label}</Link>
      </Button>
    </section>
  );
}

function DaysFilled({ filled, due }: { filled: number; due: number }) {
  return (
    <Card className="flex min-h-[306px] flex-col items-center text-center">
      <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">Days filled</h2>
      <BigNumber value={filled} height={72} className="mt-[52px]" />
      <p className="mt-6 w-[84px] border-t border-border-strong pt-2.5 text-[16px] whitespace-nowrap text-muted">
        <span className="-mx-6">of {due} so far</span>
      </p>
      {filled < due ? (
        <Chip tone="danger" className="mt-auto">
          Behind
        </Chip>
      ) : (
        <Chip tone="success" className="mt-auto">
          On track
        </Chip>
      )}
    </Card>
  );
}

function Movement({ o }: { o: RankingOverviewView }) {
  const rows = o.daily.slice(-30).map((d) => ({ label: short(d.date.slice(0, 10)), up: d.improved, down: d.declined, note: `${d.unchanged} no change` }));
  return (
    <section aria-labelledby="home-movement" className="flex min-h-[372px] flex-col rounded-section bg-night p-[22px] text-white">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="home-movement" className="font-display text-[20px] font-semibold tracking-[-0.025em]">
            Keyword movement
          </h2>
          <p className="mt-0.5 text-[15.5px] font-medium">Latest run against the one before</p>
        </div>
        <RoundLink href="/rankings" label="Open Rankings" look="dark" />
      </div>
      <div className="my-auto py-4">{rows.length ? <MovementBars dark rows={rows} height={146} /> : <p className="text-[15px]">No ranking runs yet.</p>}</div>
      <dl className="grid grid-cols-3 gap-1.5">
        {(
          [
            ['Moved up', o.improved],
            ['Moved down', o.declined],
            ['No change', o.unchanged],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-lg border border-white/25 px-2.5 py-2">
            <dt className="truncate text-[14px] font-medium">{label}</dt>
            <dd className="text-[17px] font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Blogs({ c }: { c: ContentMonthView }) {
  const blogs = c.items.filter((i) => i.kind === 'BLOG' && !i.hold && i.section !== 'STOPPED');
  const done = blogs.filter(isDone).length;
  const at = (...steps: string[]) => blogs.filter((b) => steps.includes(nextStep(b) ?? '')).length;
  const write = at('written');
  const month = part(`${c.month}-01`, { month: 'long' });
  const waiting = blogs.filter((b) => waitingDays(b) >= 5).length;
  return (
    <section aria-labelledby="home-blogs" className="flex min-h-[372px] flex-col rounded-section bg-card bg-[radial-gradient(70%_60%_at_100%_0%,rgb(116_240_140/0.55)_0%,rgb(116_240_140/0)_100%)] p-[22px]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="home-blogs" className="font-display text-[20px] font-semibold tracking-[-0.025em]">
            {month} SEO blogs
          </h2>
          <p className="mt-0.5 text-[15.5px]">{waiting ? `${waiting} with the client for over 5 days` : 'Each line is one blog'}</p>
        </div>
        <RoundLink href="/content" label="Open the Content Tracker" look="white" />
      </div>
      <BigNumber value={done} height={43} unit={<span className="font-display text-[18px] font-medium">of {blogs.length} done</span>} className="mt-6" />
      <Ticks
        className="mt-auto mb-3"
        height={92}
        spread={blogs.length > 20}
        gap={6}
        groups={[
          { count: done, className: 'bg-success' },
          { count: blogs.length - done - write, className: 'bg-warning', heightPct: 80 },
          { count: write, className: 'bg-tick', heightPct: 57 },
        ]}
      />
      <dl className="grid grid-cols-4 gap-1.5">
        {(
          [
            ['Write', write],
            ['Images', at('images')],
            ['Client', at('approval')],
            ['Upload', at('uploaded', 'completed')],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-lg bg-surface px-2.5 py-2">
            <dt className="truncate text-[14px]">{label}</dt>
            <dd className="text-[17px] font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function TaskCard({ title, hint, list, empty, href }: { title: string; hint: string; list: TaskView[]; empty: string; href: string }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-[20px] font-semibold tracking-[-0.025em]">{title}</h2>
          <p className="mt-0.5 text-[15.5px] text-muted">{hint}</p>
        </div>
        <RoundLink href={href} label={`Open ${title}`} />
      </div>
      {list.length ? (
        <ul className="mt-3 divide-y divide-border">
          {list.slice(0, 4).map((t) => (
            <li key={t.id}>
              <Link href={`/tasks/${t.id}`} className="block py-2.5 hover:underline">
                <span className="block truncate font-medium">{t.title}</span>
                <span className="block truncate text-[14px] text-muted">{t.clientName}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-[15px] text-muted">{empty}</p>
      )}
    </Card>
  );
}

function YourWork({ n }: { n: MyNudgesView }) {
  return (
    <Card className="flex-1">
      <div className="flex items-start justify-between gap-3 pt-1">
        <div>
          <h2 className="font-display text-[20px] font-semibold tracking-[-0.025em]">Your work</h2>
          <p className="mt-0.5 text-[15.5px] text-muted">{n.openCount ? `${n.openCount} to do, most urgent first` : 'Nothing to do right now'}</p>
        </div>
        <RoundLink href="/my-tasks" label="Open My tasks" />
      </div>
      <ul className="mt-2 divide-y divide-border">
        {n.tasks.slice(0, 5).map((t) => {
          const late = t.when === 'overdue' && t.dueDate ? daysLate(t.dueDate, n.today) : 0;
          return (
            <li key={t.id}>
              <Link href={`/tasks/${t.id}`} className="group flex items-center justify-between gap-3 py-[11px]">
                <span className="min-w-0">
                  <span className="block truncate text-[15.5px] leading-[1.3] font-medium group-hover:underline">{t.clientName ?? t.title}</span>
                  {t.clientName ? <span className="block truncate text-[14.5px] leading-[1.35] text-muted">{t.title}</span> : null}
                </span>
                {late ? (
                  <Chip tone="danger">{plural(late, 'day')} late</Chip>
                ) : (
                  <Chip tone="muted">{t.when === 'today' ? 'Today' : t.when === 'tomorrow' ? 'Tomorrow' : t.dueDate ? short(t.dueDate.slice(0, 10)) : 'No due date'}</Chip>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function ComingUp({ n, plan }: { n: MyNudgesView; plan: MyPlanView | null }) {
  const left = plan?.items.filter((i) => i.state !== 'done') ?? [];
  // Anything else waiting on you: late hand-offs and a queue nobody has taken.
  const more = actionsFor(n).filter((a) => a.id === 'stuck' || a.id === 'queue');
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[20px] font-semibold tracking-[-0.025em]">Coming up</h2>
        <RoundLink href="/weekly-plan" label="Open Weekly Plan" />
      </div>
      {n.hasPlan ? (
        left.length ? (
          <ul className="mt-2 divide-y divide-border">
            {left.slice(0, 3).map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2.5 text-[15px]">
                <span className="min-w-0 truncate">{i.title}</span>
                <span className="shrink-0 text-[14px] text-muted">{i.day ? short(i.day.slice(0, 10)) : 'Any day'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[15.5px] leading-[1.35] text-muted">Everything in this week&apos;s plan is done.</p>
        )
      ) : (
        <>
          <p className="mt-3 text-[15.5px] leading-[1.35] text-muted">No plan for this week yet. Add 3 to 5 priorities so your team knows what you are on.</p>
          <Button asChild className="mt-3">
            <Link href="/weekly-plan">Plan my week</Link>
          </Button>
        </>
      )}
      {more.map((a) => (
        <div key={a.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3.5 py-2.5 text-[14.5px]">
          <span className="min-w-0 flex-1">{a.title}</span>
          <Button asChild size="sm" variant="secondary">
            <Link href={a.href}>{a.label}</Link>
          </Button>
        </div>
      ))}
    </Card>
  );
}

/** `heading` is the page title for most people; a Team Leader's own day sits under their team instead. */
export async function MyDay({ me, mine, nudges: n, heading, hasWork, as = 'h1' }: { me: MeView; mine: MeDashboardView; nudges: MyNudgesView; heading: string; hasWork: boolean; as?: 'h1' | 'h2' }) {
  const can = (p: string) => (me.permissions as readonly string[]).includes(p);
  const monday = new Date(`${n.today}T00:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() || 7) - 1));
  const friday = new Date(monday);
  friday.setUTCDate(friday.getUTCDate() + 6);
  const ymd = (d: Date) => d.toISOString().slice(0, 10);
  const soft = <T,>(allowed: boolean, path: string) => (allowed ? apiIfAllowed<T>(path).catch(() => null) : null);
  const [days, capacity, rankings, content, plan] = await Promise.all([
    soft<MisDayView[]>(true, `/me/mis/days?from=${ymd(monday)}&to=${ymd(friday)}`),
    soft<CapacityView>(can('capacity.read'), '/capacity'),
    soft<RankingOverviewView>(can('rankings.read'), '/rankings/overview'),
    soft<ContentMonthView>(can('content.tracker'), '/content'),
    soft<MyPlanView>(n.hasPlan, `/me/plan?week=${ymd(monday)}`),
  ]);
  const week = days ?? [];
  const log = homeWeekLog(week, n.today);
  const strip = week.filter((d) => d.state !== 'weekend' && ![0, 6].includes(new Date(`${d.date}T00:00:00Z`).getUTCDay()) || d.date === n.today);
  const own = capacity?.teams.flatMap((t) => t.members).find((m) => m.userId === me.id);
  const free = own ? Math.max(0, own.availableH - own.assignedH) : null;
  const late = oldestLate(n);
  const Title = as;
  const seo = rankings || content;

  return (
    <section data-testid={hasWork ? 'dashboard-me' : 'my-day'} aria-label="Your day" className="grid grid-cols-1 gap-2 xl:grid-cols-[minmax(0,738fr)_minmax(0,407fr)]">
      <div className="flex min-w-0 flex-col gap-2">
        <header className="px-1.5 pt-1.5">
          <Title className={as === 'h1' ? 'font-display text-[34px] leading-[1.15] font-medium tracking-[-0.05em] sm:text-[44px]' : 'font-display text-[30px] leading-[1.15] font-medium tracking-[-0.045em]'}>{heading}</Title>
          <p className="mt-1.5 text-[16px] tracking-[-0.01em] text-muted">{homeSentence(log.open.length, mine.overdue)}</p>
        </header>
        <div className="grid grid-cols-2 gap-x-3 gap-y-6 px-1.5 pt-6 pb-4 sm:grid-cols-4">
          <Figure value={oneDecimal(n.todayMinutes / 60)} unit="h" label="Logged" chip={<Chip className="border-transparent">of {hrs(n.todayGoal || 480)}</Chip>} />
          {hasWork ? <Figure value={String(mine.overdue)} label="Overdue" chip={late ? <Chip tone="danger">{plural(late, 'day')}</Chip> : null} /> : null}
          {hasWork ? <Figure value={String(n.openCount)} label="To do" /> : null}
          {free !== null ? (
            <Figure value={oneDecimal(free)} unit="h" label="Free" chip={free > 0 ? <Chip tone="success" className="bg-canvas text-body">Has room</Chip> : <Chip tone="danger">Full</Chip>} />
          ) : (
            <Figure value={String(mine.unreadAlerts)} label="Unread alerts" />
          )}
        </div>
        <WeekStrip days={strip} n={n} />
        {seo ? (
          <div className={`grid gap-2 ${rankings && content ? 'md:grid-cols-2' : ''}`}>
            {rankings ? <Movement o={rankings} /> : null}
            {content ? <Blogs c={content} /> : null}
          </div>
        ) : hasWork ? (
          <div className="grid gap-2 md:grid-cols-2">
            <TaskCard title="Due today" hint={plural(mine.today.length, 'task')} list={mine.today} empty="Nothing due today." href="/my-tasks" />
            <TaskCard title="This week" hint={plural(mine.week.length, 'task')} list={mine.week} empty="Nothing else this week." href="/my-tasks" />
          </div>
        ) : null}
        <AskBox capacity={can('capacity.read')} />
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <div className="grid gap-2 sm:grid-cols-[209fr_190fr]">
          <SuggestedNext n={n} open={log.open} />
          <DaysFilled filled={log.filled} due={log.due} />
        </div>
        {hasWork ? <YourWork n={n} /> : null}
        <ComingUp n={n} plan={plan} />
      </div>
    </section>
  );
}
