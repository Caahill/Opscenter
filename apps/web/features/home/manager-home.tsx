// Home for a Team Leader (redesign, 30 Dec 2026): who completed their Daily Log, who has too much,
// leave waiting for them, and clients to watch. Their team only; the API decides who that is.
import { addDays, dayDate, isWorkingDay, ymd, type CapacityView, type ContentMonthView, type LeaveView, type MeView, type MemberCapacityView, type MisPersonView, type MyNudgesView, type RankingRunView, type TlDashboardView, type WorkLogView } from '@opshub/shared';
import { Avatar, Button, Card, BigNumber, Ticks } from '@opshub/ui';
import Link from 'next/link';
import { Icon } from '@/components/icons';
import { doneUnits, isDone, units, waitingDays } from '@/features/content/content-parts';
import { hrs } from '@/features/daily-log/hrs';
import { apiIfAllowed } from '@/lib/api';
import { plural } from '@/lib/format';
import { LeaveAsk } from './leave-ask';
import { RemindButton } from './remind-button';
import { RoundLink } from './round-link';

const name = (day: string, weekday: 'short' | 'long') => new Intl.DateTimeFormat('en-GB', { weekday, timeZone: 'UTC' }).format(dayDate(day));
const oneDecimal = (n: number) => Math.round(n * 10) / 10;

const CELL = 'flex h-[38px] items-center justify-center rounded-[9px] px-2 text-[15px] font-medium whitespace-nowrap';
function LogCell({ p, day, minutes, today }: { p: MisPersonView; day: string; minutes: number; today: string }) {
  if (day === today) return <span className={`${CELL} bg-surface`}>{minutes ? hrs(minutes) : '0h'} so far</span>;
  if (p.missingDays.includes(day)) return <span className={`${CELL} bg-error-soft text-error-ink`}>Not filled</span>;
  if (p.shortDays.includes(day)) return <span className={`${CELL} bg-warning-soft text-warning-ink`}>{hrs(minutes)} of 8h</span>;
  if (!minutes) return <span className={`${CELL} bg-surface text-muted`}>Off</span>;
  return <span className={`${CELL} bg-leaf text-leaf-ink`}>{hrs(minutes)}</span>;
}

function TooMuch({ members, teamId }: { members: MemberCapacityView[]; teamId: string | null }) {
  const usual = Math.max(0, ...members.map((m) => m.availableH));
  const scale = Math.max(40, ...members.map((m) => Math.ceil(m.assignedH)));
  const over = [...members].filter((m) => m.over).sort((a, b) => b.assignedH - b.availableH - (a.assignedH - a.availableH))[0];
  const room = [...members].filter((m) => !m.over && m.availableH > m.assignedH).sort((a, b) => b.availableH - b.assignedH - (a.availableH - a.assignedH))[0];
  const by = over ? oneDecimal(over.assignedH - over.availableH) : 0;
  const planner = teamId ? `/planner/${teamId}` : '/capacity';
  return (
    <section aria-labelledby="too-much" className="flex flex-col rounded-section bg-night p-[22px] text-white">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="too-much" className="font-display text-[18px] font-semibold tracking-[-0.02em]">
            Who has too much
          </h2>
          <p className="mt-1 text-[15.5px] text-white/80">Hours given this week, out of {oneDecimal(usual)}h</p>
        </div>
        <RoundLink href="/capacity" label="Open Capacity" look="ring" />
      </div>
      <ul className="mt-5 grid gap-2.5">
        {members.map((m) => {
          const given = Math.round((m.assignedH / scale) * 40);
          return (
            <li key={m.userId} className="grid grid-cols-[minmax(0,110px)_minmax(0,1fr)_40px] items-center gap-2 text-[15px]">
              <span className="truncate">{m.name}</span>
              <Ticks
                height={23}
                spread
                groups={[
                  { count: given, className: m.over ? 'bg-error-bright' : 'bg-leaf' },
                  { count: 40 - given, className: 'bg-tick-dark' },
                ]}
              />
              <span className={`text-right tabular-nums ${m.over ? 'text-error-bright' : m.assignedH ? 'text-leaf' : 'text-white/80'}`}>
                {oneDecimal(m.assignedH)}h{m.over ? <span className="sr-only"> over by {oneDecimal(m.assignedH - m.availableH)}h</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/10 px-4 py-3">
        <p className="min-w-0 text-[15px] leading-[1.4]">
          <span className="block font-semibold">{over ? `${over.name} is ${by}h over` : 'Nobody has too much'}</span>
          <span className="block text-white/80">{room ? `${room.name} has ${oneDecimal(room.availableH - room.assignedH)}h free` : 'Nobody has free hours'}</span>
        </p>
        <Button asChild variant="leaf">
          <Link href={planner}>{over ? `Move ${by}h` : 'Open planner'}</Link>
        </Button>
      </div>
    </section>
  );
}

function Watch({ value, title, detail, href }: { value: number; title: string; detail: string; href: string }) {
  return (
    <li className="border-b border-border last:border-b-0 md:[&:nth-last-child(2):nth-child(odd)]:border-b-0">
      <Link href={href} className="grid grid-cols-[72px_minmax(0,1fr)_20px] items-center gap-1 py-3.5 hover:opacity-80">
        <BigNumber value={value} height={24} />
        <span className="min-w-0">
          <span className="block truncate text-[15.5px] font-medium">{title}</span>
          <span className="block truncate text-[14.5px] text-muted">{detail}</span>
        </span>
        <Icon name="chevron" size={17} />
      </Link>
    </li>
  );
}

const some = (names: Array<string | null | undefined>) => {
  const u = [...new Set(names.filter((x): x is string => !!x))];
  return u.length <= 2 ? u.join(' and ') : `${u.slice(0, 2).join(', ')} and ${u.length - 2} more`;
};

export async function ManagerHome({ me, tl, nudges: n }: { me: MeView; tl: TlDashboardView; nudges: MyNudgesView }) {
  const today = n.today;
  const can = (p: string) => (me.permissions as readonly string[]).includes(p);
  // The last two working days, then today.
  const past: string[] = [];
  for (let d = addDays(dayDate(today), -1), i = 0; past.length < 2 && i < 14; d = addDays(d, -1), i++) if (isWorkingDay(ymd(d))) past.unshift(ymd(d));
  const last = past[past.length - 1]!;
  const soft = <T,>(allowed: boolean, path: string) => (allowed ? apiIfAllowed<T>(path).catch(() => null) : null);
  const [mis, capacity, leave, content, runs] = await Promise.all([
    soft<{ people: MisPersonView[]; entries: WorkLogView[] }>(can('mis.read'), `/mis/team?from=${past[0]}&to=${today}`),
    soft<CapacityView>(can('capacity.read'), '/capacity'),
    soft<LeaveView[]>(can('leave.approve'), '/leave'),
    soft<ContentMonthView>(can('content.tracker'), '/content'),
    soft<RankingRunView[]>(can('rankings.read'), '/rankings/runs'),
  ]);
  const people = (mis?.people ?? []).filter((p) => p.userId !== me.id);
  const minutes = (userId: string, day: string) => (mis?.entries ?? []).filter((e) => e.userId === userId && e.date.slice(0, 10) === day).reduce((t, e) => t + e.minutes, 0);
  const behind = people.filter((p) => p.missingDays.includes(last) || p.shortDays.includes(last));
  // People who were away that day are not counted either way.
  const working = people.filter((p) => behind.includes(p) || minutes(p.userId, last) > 0);
  const when = last === ymd(addDays(dayDate(today), -1)) ? 'yesterday' : `on ${name(last, 'long')}`;
  const teams = tl.teams.map((t) => t.teamName);
  const ids = new Set(tl.teams.map((t) => t.teamId));
  const members = (capacity?.teams ?? []).filter((t) => ids.has(t.teamId)).flatMap((t) => t.members);
  const asks = (leave ?? []).filter((l) => l.canDecide);
  const stuck = (content ? [...content.items, ...content.carry] : []).filter((i) => !i.hold && waitingDays(i) >= 5);
  const pending = (content?.items ?? []).filter((i) => !i.hold && !isDone(i)).reduce((t, i) => t + units(i) - doneUnits(i), 0);
  const latest = [...new Map([...(runs ?? [])].sort((a, b) => a.checkedOn.localeCompare(b.checkedOn)).map((r) => [`${r.clientId}:${r.department}`, r])).values()].filter((r) => !r.reportSentAt);
  const cols = [...past, today];

  return (
    <section data-testid="dashboard-tl" aria-label="Your team">
      <div className="grid gap-2 xl:grid-cols-[minmax(0,660fr)_minmax(0,487fr)]">
        <div className="flex min-w-0 flex-col">
          <header className="px-1.5 pt-1.5 pb-7">
            <h1 className="font-display text-[19px] font-medium tracking-[-0.02em]">Daily Logs complete {when}</h1>
            <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
              <BigNumber value={working.length - behind.length} height={82} unit={<span className="font-display text-[56px] tracking-[-0.05em] text-subtle">of {working.length}</span>} className="items-end gap-4" />
              {behind.length ? <RemindButton date={last} count={behind.length} /> : null}
            </div>
          </header>
          <Card className="flex-1 px-0">
            <div className="flex flex-wrap items-center justify-between gap-3 px-[22px]">
              <div>
                <h2 className="font-display text-[18px] font-semibold tracking-[-0.02em]">Team logs</h2>
                <p className="mt-0.5 text-[15.5px] text-muted">{teams.length ? some(teams) : 'Your team'}, 8h a day</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <a href={`/api/v1/mis/export?from=${past[0]}&to=${today}`} download>
                    <Icon name="file" size={17} /> Excel
                  </a>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/team-mis">Open Team MIS</Link>
                </Button>
              </div>
            </div>
            <div className="mt-4 relative overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse">
                <thead>
                  <tr className="text-left text-[14px] text-body">
                    <th className="py-2 pl-4 font-medium">Person</th>
                    {cols.map((d) => (
                      <th key={d} className="px-2.5 py-2 font-medium">
                        {d === today ? 'Today' : `${name(d, 'short')} ${Number(d.slice(8))}`}
                      </th>
                    ))}
                    <th className="px-2.5 py-2">
                      <span className="sr-only">Remind</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => {
                    const open = [...p.missingDays, ...p.shortDays].filter((d) => d < today).sort().pop();
                    return (
                      <tr key={p.userId} className="border-t border-border">
                        <th scope="row" className="py-2 pl-4 text-left font-medium">
                          <span className="flex items-center gap-2.5">
                            <Avatar name={p.name} size={32} className="bg-avatar" />
                            <span className="min-w-0 truncate text-[15.5px]">{p.name}</span>
                          </span>
                        </th>
                        {cols.map((d) => (
                          <td key={d} className="w-[110px] px-2.5 py-2">
                            <LogCell p={p} day={d} minutes={minutes(p.userId, d)} today={today} />
                          </td>
                        ))}
                        <td className="w-[116px] px-2.5 py-2 text-[15px] text-muted">{open ? <RemindButton date={open} userId={p.userId} name={p.name} /> : 'Up to date'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {people.length ? null : <p className="px-[22px] py-6 text-[15px] text-muted">Nobody is in your team yet. An Admin adds people on Teams.</p>}
            </div>
          </Card>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          {members.length ? <TooMuch members={members} teamId={tl.teams[0]?.teamId ?? null} /> : null}
          <Card className="flex-1 px-3.5">
            <div className="flex items-center justify-between px-2">
              <h2 className="font-display text-[18px] font-semibold tracking-[-0.02em]">Waiting for you</h2>
              <span className="flex size-[27px] items-center justify-center rounded-full bg-primary text-[13px] font-bold text-on-primary">{asks.length}</span>
            </div>
            {asks.length ? (
              <>
                <ul className="mt-3 grid gap-2">
                  {asks.slice(0, 3).map((l) => (
                    <LeaveAsk key={l.id} leave={l} />
                  ))}
                </ul>
                <p className="mt-3 px-2 text-[15px] text-muted">{asks.length > 3 ? <Link href="/leave">See all {asks.length} on Leave</Link> : 'After you approve, it goes to HR.'}</p>
              </>
            ) : (
              <p className="mt-3 px-2 text-[15px] text-muted">Nothing is waiting. Leave requests from your team show here.</p>
            )}
          </Card>
        </div>
      </div>
      <Card className="mt-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[18px] font-semibold tracking-[-0.02em]">Clients to watch</h2>
            <p className="mt-0.5 text-[15px] text-muted">From Ops Hub today</p>
          </div>
          <Button asChild variant="outline">
            <Link href="/clients">All clients</Link>
          </Button>
        </div>
        <ul className="mt-2 grid gap-x-10 md:grid-cols-2">
          <Watch
            value={tl.teams.reduce((t, x) => t + x.overdue, 0) || tl.overdue.length}
            title="Tasks overdue"
            detail={tl.overdue.length ? some(tl.overdue.map((t) => t.clientName ?? t.title)) : 'Nothing is late'}
            href="/tasks?focus=late"
          />
          {content ? <Watch value={stuck.length} title="Blogs stuck with clients" detail={stuck.length ? 'No reply for over 5 days' : 'Every client has replied'} href="/content" /> : null}
          {runs ? <Watch value={latest.length} title="Latest ranking reports not sent" detail={latest.length ? some(latest.map((r) => r.clientName)) : 'Every latest report is sent'} href="/rankings/reports" /> : null}
          {content ? <Watch value={content.earlierPending} title="Content pieces left from earlier months" detail={`This month has ${plural(pending, 'more piece')} pending`} href="/content" /> : null}
        </ul>
      </Card>
    </section>
  );
}
