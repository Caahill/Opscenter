import { LEAVE_KIND_LABELS, LEAVE_STATUS_LABELS, PENDING_LEAVE, todayIn, DEFAULT_TIMEZONE, type HolidayView, type LeaveView, type UserView } from '@opshub/shared';
import { Card, Chip, DotNumber, EmptyState, Label, Masked, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { api, getMe } from '@/lib/api';
import { formatDay, formatLeave } from '@/lib/format';
import { OutToday } from '@/features/home/out-today';
import { Icon } from '@/components/icons';
import { BulkHolidayForm, HolidayForm, LeaveForm, LeaveRowActions, RemoveHoliday, RequestActions, RequestLeaveForm } from './leave-forms';

const countdown = (days: number) => (days <= 0 ? 'is today' : days === 1 ? 'is tomorrow' : `in ${days} days`);

function HolidayRow({ h, isNext = false, past = false, canRemove }: { h: HolidayView; isNext?: boolean; past?: boolean; canRemove: boolean }) {
  const d = new Date(`${h.date.slice(0, 10)}T00:00:00Z`);
  return (
    <li className={`group flex items-center gap-3 rounded-xl hover:bg-surface ${past ? 'px-2 py-1 text-muted' : 'px-3 py-2'}`}>
      <span
        aria-hidden
        className={`flex shrink-0 flex-col items-center rounded-md leading-none ${past ? 'w-9 py-1' : 'w-11 py-1.5'} ${isNext ? 'bg-warning-soft text-warning-ink' : 'bg-surface'}`}
      >
        <span className={`text-[11px] font-medium uppercase ${isNext ? '' : 'text-muted'}`}>{d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })}</span>
        <span className={`mt-0.5 font-semibold tabular-nums ${past ? 'text-[13px]' : 'text-[15px]'}`}>{d.getUTCDate()}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-medium ${past ? 'text-[14px]' : 'text-[15px]'}`}>{h.name}</span>
        {past ? null : <span className="block text-[13.5px] text-muted">{d.toLocaleString('en-GB', { weekday: 'long', timeZone: 'UTC' })}</span>}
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
    <li className="rounded-section bg-surface px-5 py-4" data-testid="leave-request">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">{l.userName}</p>
        <p className="text-[14.5px] text-muted">
          {formatLeave(l.startDate, l.endDate, l.halfDay, l.halfDayPart)} · {l.days} {l.days === 1 ? 'working day' : 'working days'}
        </p>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[15px]">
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
  const [all, holidays, users, out] = await Promise.all([
    me.permissions.includes('leave.read') ? api<LeaveView[]>('/leave') : Promise.resolve([] as LeaveView[]),
    api<HolidayView[]>(`/holidays?year=${year}`),
    manage || canRequest ? api<UserView[]>('/users') : Promise.resolve([] as UserView[]),
    api<Array<{ userId: string }>>('/leave/out-today').catch(() => [] as Array<{ userId: string }>),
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
  // The same list as "Out today", plus approved leave on this page, so the two never disagree.
  const awayToday = new Set([...out, ...leave.filter((l) => l.startDate.slice(0, 10) <= today && l.endDate.slice(0, 10) >= today)].map((l) => l.userId)).size;
  const comingUp = leave.filter((l) => l.startDate.slice(0, 10) > today).length;
  const daysUntil = (date: string) => Math.round((Date.parse(`${date.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

  const holidayCards = (
    <>
          {next ? (
            <div className="rounded-section bg-warning-soft p-[22px] text-warning-ink" data-testid="next-holiday">
              <p className="font-mono text-[12px] font-bold uppercase">Next holiday</p>
              <p className="mt-1 font-display text-[24px] leading-tight font-medium tracking-[-0.04em]">
                {next.name} {countdown(daysUntil(next.date))}
              </p>
              <p className="mt-1 text-[15px]">
                {formatDay(next.date)}, {new Date(`${next.date.slice(0, 10)}T00:00:00Z`).toLocaleString('en-GB', { weekday: 'long', timeZone: 'UTC' })}
              </p>
            </div>
          ) : null}
          <Card className="p-0">
            <div className="flex items-start justify-between gap-3 px-[22px] pt-[22px]">
              <div>
                <Label>Office holidays</Label>
                <p className="mt-0.5 text-[15px] text-muted">
                  {holidays.length === 0
                    ? 'None recorded yet'
                    : `${holidays.length} ${holidays.length === 1 ? 'holiday' : 'holidays'}${upcoming.length && year === thisYear ? ` · ${upcoming.length} still to come` : ''}`}
                </p>
              </div>
              {/* shadcn-style segmented control for the year */}
              <nav aria-label="Holiday year" className="flex rounded-full bg-surface p-0.5 text-[14px]">
                {[thisYear, thisYear + 1].map((y) => (
                  <Link
                    key={y}
                    href={y === thisYear ? '/leave' : `/leave?year=${y}`}
                    aria-current={y === year ? 'true' : undefined}
                    className={`rounded-full px-3 py-1.5 font-semibold transition-colors ${y === year ? 'bg-primary text-on-primary' : 'text-muted hover:text-body'}`}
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
                <li className="px-3 py-2 text-[15px] text-muted">No more holidays this year.</li>
              ) : null}
            </ul>
            {past.length ? (
              <details className="group mx-5 mb-4 rounded-xl bg-surface">
                <summary className="cursor-pointer list-none px-4 py-2.5 text-[14px] font-semibold text-muted hover:text-body">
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
              <div className="border-t border-border px-[22px] pt-1 pb-[22px]">
                <HolidayForm />
                <BulkHolidayForm existing={holidays} />
              </div>
            ) : null}
          </Card>
    </>
  );
  const steps: Array<[string, string]> = straightToHr
    ? [
        ['You', 'send the request'],
        ['HR or an Admin', 'approves it'],
      ]
    : [
        ['You', 'send the request'],
        ['Team Leader', 'approves first'],
        ['HR', 'approves last'],
      ];

  return (
    <>
      <PageHeader
        title="Leave"
        count={awayToday ? `${awayToday} out today` : 'all in'}
        description={
          manage
            ? 'Record leave once: every planner and capacity view updates, and the Team Leader and affected PMs are alerted.'
            : 'Who is out, now and coming up. Ask for leave here: your Team Leader approves, then HR.'
        }
      />

      <div className="grid gap-2 lg:grid-cols-[minmax(0,478fr)_minmax(0,670fr)]">
        <div className="grid min-w-0 content-start gap-2">
          {canRequest ? (
            <Card className="p-6">
              <Label className="font-display text-[19px]">Request leave</Label>
              <RequestLeaveForm people={users.filter((u) => u.active && u.id !== me.id)} />
            </Card>
          ) : null}
          {manage ? (
            <Card className="p-6">
              <Label className="font-display text-[19px]">Record leave</Label>
              <LeaveForm users={users.filter((u) => u.active)} />
            </Card>
          ) : (
            holidayCards
          )}
        </div>

        <div className="grid min-w-0 content-start gap-2">
          {/* Good news first: who is away today, and what is coming up. */}
          <section className="flex min-h-[124px] flex-wrap items-center gap-x-[18px] gap-y-4 rounded-section bg-night px-7 py-6 text-on-primary" aria-label="Leave in numbers">
            <span aria-hidden className={`flex size-16 shrink-0 items-center justify-center rounded-full ${awayToday ? 'bg-warning-soft text-warning-ink' : 'bg-leaf text-leaf-ink'}`}>
              <Icon name={awayToday ? 'users' : 'tick'} size={28} />
            </span>
            <div className="min-w-0 flex-1 basis-52">
              <p className="font-display text-[28px] leading-tight font-medium tracking-[-0.04em] sm:text-[35px]">
                {awayToday ? `${awayToday} ${awayToday === 1 ? 'person is' : 'people are'} out today` : 'Everyone is in today'}
              </p>
              <p className="mt-0.5 text-[15.5px] text-white/90">{awayToday ? 'See who, and when they are back, just below.' : manage ? 'Nobody is on leave.' : 'Nobody in your team is on leave.'}</p>
            </div>
            <div>
              <DotNumber value={comingUp} height={35} />
              <p className="mt-1.5 text-[15px] whitespace-nowrap">{comingUp === 1 ? 'leave coming up' : 'leaves coming up'}</p>
            </div>
          </section>

          <OutToday hideWhenEmpty />

          {requests.length ? (
            <Card data-testid="leave-requests">
              <div className="mb-3 flex items-center justify-between gap-2">
                <Label className="font-display text-[18px]">Leave requests</Label>
                {waitingForMe ? <Chip tone="warning">{waitingForMe} waiting for you</Chip> : null}
              </div>
              <ul className="grid gap-2">
                {requests.map((l) => (
                  <RequestRow key={l.id} l={l} showReason={showReason} />
                ))}
              </ul>
            </Card>
          ) : null}

          <Card className={leave.length ? '' : 'flex min-h-[278px] flex-col'}>
            <Label className="font-display text-[18px]">Current and upcoming</Label>
            {leave.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
                <span aria-hidden className="flex size-12 items-center justify-center rounded-lg bg-track">
                  <Icon name="calendar" size={20} />
                </span>
                <p className="mt-2 text-[16px] font-semibold tracking-[-0.01em]">No leave is recorded from today onwards</p>
                <p className="mt-1.5 text-[15.5px] text-muted">When there is, it shows here with the tasks it affects.</p>
              </div>
            ) : (
            <ul className="mt-3 grid gap-2">
              {leave.map((l) => (
                <li key={l.id} className="rounded-section bg-surface px-5 py-4" data-testid="leave-row">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold">{l.userName}</p>
                    <p className="text-[14.5px] text-muted">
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
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-[15px]">
                    <Link href={`/leave/${l.id}`} className="font-semibold text-link underline underline-offset-4">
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

          {canRequest ? (
            <Card>
              <Label className="font-display text-[18px]">How approval works</Label>
              <ol className={`mt-4 grid gap-4 ${steps.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                {steps.map(([who, what], i) => (
                  <li key={who} className="flex items-center gap-3">
                    <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-md bg-track text-[15.5px] font-bold">
                      {i + 1}
                    </span>
                    <span>
                      <span className="block text-[16px] leading-snug font-semibold tracking-[-0.01em]">{who}</span>
                      <span className="block text-[15px] leading-snug text-muted">{what}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}
          {manage ? holidayCards : null}
        </div>
      </div>
    </>
  );
}
