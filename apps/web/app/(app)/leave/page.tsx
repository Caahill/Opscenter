import { LEAVE_KIND_LABELS, LEAVE_STATUS_LABELS, PENDING_LEAVE, todayIn, DEFAULT_TIMEZONE, type HolidayView, type LeaveView, type UserView } from '@opshub/shared';
import { Card, Chip, EmptyState, Label, Masked, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { api, getMe } from '@/lib/api';
import { formatDay, formatLeave } from '@/lib/format';
import { OutToday } from '@/features/home/out-today';
import { StatCard } from '@/components/stat-card';
import { BulkHolidayForm, HolidayForm, LeaveForm, LeaveRowActions, RemoveHoliday, RequestActions, RequestLeaveForm } from './leave-forms';

const countdown = (days: number) => (days <= 0 ? 'is today' : days === 1 ? 'is tomorrow' : `in ${days} days`);

function HolidayRow({ h, isNext = false, past = false, canRemove }: { h: HolidayView; isNext?: boolean; past?: boolean; canRemove: boolean }) {
  const d = new Date(`${h.date.slice(0, 10)}T00:00:00Z`);
  return (
    <li className={`group flex items-center gap-3 rounded-lg hover:bg-surface ${past ? 'px-2 py-1 text-muted' : 'px-3 py-2'}`}>
      <span
        aria-hidden
        className={`flex shrink-0 flex-col items-center rounded-md border leading-none ${past ? 'w-9 py-0.5' : 'w-11 py-1'} ${isNext ? 'border-[#fdba74] bg-pale-orange text-[#b45309]' : 'border-border bg-canvas'}`}
      >
        <span className={`text-[10px] font-medium uppercase ${isNext ? '' : 'text-muted'}`}>{d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })}</span>
        <span className={`mt-0.5 font-semibold tabular-nums ${past ? 'text-[13px]' : 'text-[15px]'}`}>{d.getUTCDate()}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-medium ${past ? 'text-[13px]' : 'text-sm'}`}>{h.name}</span>
        {past ? null : <span className="block text-xs text-muted">{d.toLocaleString('en-GB', { weekday: 'long', timeZone: 'UTC' })}</span>}
      </span>
      {isNext ? <Chip tone="warning">Next</Chip> : null}
      {h.location !== 'IN' ? <Chip tone="muted">{h.location}</Chip> : null}
      {canRemove ? <RemoveHoliday id={h.id} name={h.name} /> : null}
    </li>
  );
}

/** A leave request in the "Leave requests" list: who, when, where it stands, and what you can do. */
function RequestRow({ l, showReason }: { l: LeaveView; showReason: boolean }) {
  const waiting = PENDING_LEAVE.includes(l.status);
  return (
    <li className="px-5 py-3" data-testid="leave-request">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">{l.userName}</p>
        <p className="font-mono text-[13px] text-muted">
          {formatLeave(l.startDate, l.endDate, l.halfDay, l.halfDayPart)} · {l.days} {l.days === 1 ? 'working day' : 'working days'}
        </p>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[14px]">
        <Chip tone={waiting ? 'warning' : 'muted'}>{l.canDecide ? 'Waiting for you' : LEAVE_STATUS_LABELS[l.status]}</Chip>
        {l.coverUserName ? <span className="text-muted">Covered by {l.coverUserName}</span> : null}
        {!waiting && l.decidedByName ? <span className="text-muted">by {l.decidedByName}</span> : null}
      </div>
      {showReason ? (
        <p className="mt-1 text-[14px] text-muted">
          {l.kind ? `${LEAVE_KIND_LABELS[l.kind]} · ` : ''}
          <Masked value={l.reason} />
        </p>
      ) : null}
      {l.decisionNote ? <p className="mt-1 text-[14px]">Note: {l.decisionNote}</p> : null}
      {l.canDecide || l.canCancel ? <div className="mt-2 flex flex-wrap items-center gap-2">{<RequestActions leave={l} />}</div> : null}
    </li>
  );
}

/** PRD 3.1: HR records leave; everyone else sees availability within their scope. Anyone asks for leave (22 Dec 2026). */
export default async function LeavePage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const me = await getMe();
  const manage = me.permissions.includes('leave.manage');
  const canRequest = me.permissions.includes('leave.request');
  const straightToHr = me.roles.some((r) => r === 'ADMIN' || r === 'PM' || r === 'TEAM_LEADER' || r === 'HR');
  const holidaysManage = me.permissions.includes('holiday.manage');
  const thisYear = Number(todayIn(DEFAULT_TIMEZONE).slice(0, 4));
  const asked = Number((await searchParams).year);
  // This year or next: HR usually publishes next year's list in December.
  const year = asked === thisYear + 1 ? asked : thisYear;
  const [all, holidays, users] = await Promise.all([
    me.permissions.includes('leave.read') ? api<LeaveView[]>('/leave') : Promise.resolve([] as LeaveView[]),
    api<HolidayView[]>(`/holidays?year=${year}`),
    manage || canRequest ? api<UserView[]>('/users') : Promise.resolve([] as UserView[]),
  ]);
  // Approved leave is who is away; requests waiting and your own that were not approved are listed apart.
  const leave = all.filter((l) => l.status === 'APPROVED');
  const requests = all
    .filter((l) => l.status !== 'APPROVED')
    .sort((a, b) => Number(b.canDecide) - Number(a.canDecide) || a.startDate.localeCompare(b.startDate));
  const waitingForMe = requests.filter((l) => l.canDecide).length;
  const showReason = all.some((l) => 'reason' in l || 'kind' in l);
  const today = todayIn(DEFAULT_TIMEZONE);
  const upcoming = holidays.filter((h) => h.date.slice(0, 10) >= today);
  const past = holidays.filter((h) => h.date.slice(0, 10) < today);
  const next = upcoming[0];
  const awayToday = new Set(leave.filter((l) => l.startDate.slice(0, 10) <= today && l.endDate.slice(0, 10) >= today).map((l) => l.userId)).size;
  const comingUp = leave.filter((l) => l.startDate.slice(0, 10) > today).length;
  const daysUntil = (date: string) => Math.round((Date.parse(`${date.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

  return (
    <>
      <PageHeader
        title="Leave"
        description={
          manage
            ? 'Record leave once: every planner and capacity view updates, and the Team Leader and affected PMs are alerted.'
            : 'Who is out, now and coming up. Ask for leave here: your Team Leader approves, then HR.'
        }
      />

      {/* Good news first (screen review): who is away today, and what is coming up. */}
      <section className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Leave in numbers">
        {awayToday ? (
          <StatCard label={awayToday === 1 ? 'person away today' : 'people away today'} value={awayToday} icon="users" color="orange" />
        ) : (
          <StatCard label="Everyone is in today" value="All in" icon="users" color="green" good tag="Good" />
        )}
        <StatCard label={comingUp === 1 ? 'leave coming up' : 'leaves coming up'} value={comingUp} icon="calendar" color="blue" />
        {next ? (
          <StatCard label={`to ${next.name}`} value={daysUntil(next.date) <= 0 ? 'Today' : `${daysUntil(next.date)} ${daysUntil(next.date) === 1 ? 'day' : 'days'}`} icon="leave" color="purple" />
        ) : null}
      </section>

      <OutToday className="mb-4" />

      {requests.length ? (
        <Card className="mb-4 p-0" data-testid="leave-requests">
          <div className="flex items-center justify-between gap-2 border-b border-surface-alt px-5 py-3">
            <Label>Leave requests</Label>
            {waitingForMe ? <Chip tone="warning">{waitingForMe} waiting for you</Chip> : null}
          </div>
          <ul className="divide-y divide-surface-alt">
            {requests.map((l) => (
              <RequestRow key={l.id} l={l} showReason={showReason} />
            ))}
          </ul>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <Card className="p-0">
          <div className="border-b border-surface-alt px-5 py-3">
            <Label>Current and upcoming</Label>
          </div>
          {leave.length === 0 ? (
            <EmptyState title="Everyone is in" hint="No leave is recorded from today onwards. When there is, it shows here with the tasks it affects." action={<Chip tone="success">All clear</Chip>} />
          ) : (
            <ul className="divide-y divide-surface-alt">
              {leave.map((l) => (
                <li key={l.id} className="px-5 py-3" data-testid="leave-row">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold">{l.userName}</p>
                    <p className="font-mono text-[13px] text-muted">
                      {formatLeave(l.startDate, l.endDate, l.halfDay, l.halfDayPart)} · {l.days} {l.days === 1 ? 'working day' : 'working days'}
                    </p>
                  </div>
                  {showReason ? (
                    <p className="mt-1 text-[14px] text-muted">
                      {l.kind ? `${LEAVE_KIND_LABELS[l.kind]} · ` : ''}
                      <Masked value={l.reason} />
                    </p>
                  ) : null}
                  {l.coverUserName ? <p className="mt-1 text-[14px] text-muted">Covered by {l.coverUserName}</p> : null}
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[14px]">
                    <Link href={`/leave/${l.id}`} className="text-link">
                      Tasks affected
                    </Link>
                    {manage ? <LeaveRowActions leave={l} /> : null}
                    {l.canCancel ? <RequestActions leave={l} /> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="grid content-start gap-4">
          {canRequest ? (
            <Card>
              <Label>Request leave</Label>
              <RequestLeaveForm people={users.filter((u) => u.active && u.id !== me.id)} straightToHr={straightToHr} />
            </Card>
          ) : null}
          {manage ? (
            <Card>
              <Label>Record leave</Label>
              <LeaveForm users={users.filter((u) => u.active)} />
            </Card>
          ) : null}
          {next ? (
            <div className="rounded-xl border border-[#fed7aa] bg-pale-orange p-5" data-testid="next-holiday">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#b45309]">Next holiday</p>
              <p className="mt-1 text-xl font-semibold text-body">
                {next.name} {countdown(daysUntil(next.date))}
              </p>
              <p className="mt-1 text-sm text-muted">
                {formatDay(next.date)}, {new Date(`${next.date.slice(0, 10)}T00:00:00Z`).toLocaleString('en-GB', { weekday: 'long', timeZone: 'UTC' })}
              </p>
            </div>
          ) : null}
          <Card className="p-0">
            <div className="flex items-start justify-between gap-3 px-5 pt-5">
              <div>
                <Label>Office holidays</Label>
                <p className="mt-1 text-xs text-muted">
                  {holidays.length === 0
                    ? 'None recorded yet'
                    : `${holidays.length} ${holidays.length === 1 ? 'holiday' : 'holidays'}${upcoming.length && year === thisYear ? ` · ${upcoming.length} still to come` : ''}`}
                </p>
              </div>
              {/* shadcn-style segmented control for the year */}
              <nav aria-label="Holiday year" className="flex rounded-lg bg-surface-alt p-0.5 text-[13px]">
                {[thisYear, thisYear + 1].map((y) => (
                  <Link
                    key={y}
                    href={y === thisYear ? '/leave' : `/leave?year=${y}`}
                    aria-current={y === year ? 'true' : undefined}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${y === year ? 'bg-canvas text-body shadow-card' : 'text-muted hover:text-body'}`}
                  >
                    {y}
                  </Link>
                ))}
              </nav>
            </div>

            <ul className="mt-3 px-2 pb-2">
              {upcoming.map((h) => (
                <HolidayRow key={h.id} h={h} isNext={next?.id === h.id} canRemove={holidaysManage} />
              ))}
              {holidays.length === 0 ? (
                <li>
                  <EmptyState title={`No holidays for ${year} yet`} hint="Add them one by one below, or paste the whole list from HR." className="py-6" />
                </li>
              ) : upcoming.length === 0 ? (
                <li className="px-3 py-2 text-sm text-muted">No more holidays this year.</li>
              ) : null}
            </ul>
            {past.length ? (
              <details className="group mx-5 mb-4 rounded-lg border border-border">
                <summary className="cursor-pointer list-none px-3 py-2 text-[13px] font-medium text-muted hover:text-body">
                  <span aria-hidden className="mr-1 inline-block transition-transform group-open:rotate-90">›</span>
                  Past holidays ({past.length})
                </summary>
                <ul className="px-1 pb-2 text-[13px]">
                  {past.map((h) => (
                    <HolidayRow key={h.id} h={h} past canRemove={holidaysManage} />
                  ))}
                </ul>
              </details>
            ) : null}
            {holidaysManage ? (
              <div className="border-t border-border px-5 pt-1 pb-5">
                <HolidayForm />
                <BulkHolidayForm existing={holidays} />
              </div>
            ) : null}
          </Card>
        </div>
      </div>
    </>
  );
}
