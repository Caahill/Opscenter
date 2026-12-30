// Team MIS (PRD 1.5 daily log, Loop parity): who has filled their MIS and who has not, hours per
// person, every entry, and the Excel file. Team Leaders see their own team; Admin sees everyone.
import { addDays, dayDate, isWorkingDay, todayIn, ymd, type MeView, type MisPersonView, type TeamView, type WorkLogView } from '@opshub/shared';
import { Card, CardTitle, Chip, EmptyState, NativeSelect, PageHeader, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import { api } from '@/lib/api';
import { redirect } from 'next/navigation';
import { hrs } from '@/features/daily-log/hrs';

const PERIODS = [
  ['today', 'Today'],
  ['yesterday', 'Last working day'],
  ['week', 'This week'],
  ['lastweek', 'Last week'],
  ['month', 'This month'],
  ['lastmonth', 'Last month'],
  ['custom', 'Pick dates'],
] as const;
type Period = (typeof PERIODS)[number][0];

const isDay = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const shift = (day: string, n: number) => ymd(addDays(dayDate(day), n));
const monday = (day: string) => shift(day, -((dayDate(day).getUTCDay() || 7) - 1));

function range(p: Period, today: string, from?: string, to?: string): [string, string] {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const first = (yy: number, mm: number) => ymd(new Date(Date.UTC(yy, mm - 1, 1)));
  if (p === 'today') return [today, today];
  if (p === 'yesterday') {
    let d = shift(today, -1);
    while (!isWorkingDay(d)) d = shift(d, -1);
    return [d, d];
  }
  if (p === 'lastweek') return [shift(monday(today), -7), shift(monday(today), -1)];
  if (p === 'month') return [first(y, m), today];
  if (p === 'lastmonth') return [first(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1), shift(first(y, m), -1)];
  if (p === 'custom' && isDay(from) && isDay(to) && from <= to) return [from, to];
  return [monday(today), today];
}

const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const day = (d: string) => fmt.format(dayDate(d));
const STATUS: Record<string, string> = { ACTIVE: 'In progress', DONE: 'Done' };

export default async function TeamMisPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('mis.read')) redirect('/');
  const today = todayIn(me.timezone);
  const period: Period = PERIODS.some(([id]) => id === q.period) ? (q.period as Period) : 'week';
  const [from, to] = range(period, today, q.from, q.to);
  const isAdmin = me.roles.includes('ADMIN');
  const allTeams = await api<TeamView[]>('/teams').catch(() => [] as TeamView[]);
  const teams = allTeams.filter((t) => isAdmin || t.leaderId === me.id || t.id === me.teamId || me.extraTeamIds.includes(t.id)).sort((a, b) => a.name.localeCompare(b.name));
  const teamId = teams.some((t) => t.id === q.team) ? q.team! : '';

  const base = new URLSearchParams({ from, to, ...(teamId ? { teamId } : {}) });
  const data = await api<{ people: MisPersonView[]; entries: WorkLogView[] }>(`/mis/team?${base.toString()}`);
  const person = data.people.find((p) => p.userId === q.person);
  const people = person ? [person] : data.people;
  const entries = person ? data.entries.filter((e) => e.userId === person.userId) : data.entries;
  const total = entries.reduce((t, e) => t + e.minutes, 0);
  const notFilled = people.filter((p) => p.missingDays.length);
  const short = people.filter((p) => !p.missingDays.length && p.shortDays.length);
  const exportUrl = `/api/v1/mis/export?${new URLSearchParams({ from, to, ...(teamId ? { teamId } : {}), ...(person ? { userId: person.userId } : {}) }).toString()}`;
  const when = from === to ? day(from) : `${day(from)} to ${day(to)}`;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Team MIS"
        description="Who has filled their Daily Log, hours per person, and every entry. Download it as the MIS Excel file."
        actions={
          <a className="text-[14px] font-medium text-link hover:underline" href={exportUrl} download>
            Download Excel
          </a>
        }
      />

      <form className="mb-6 flex flex-wrap items-end gap-3" aria-label="Filter Team MIS">
        <label className="grid gap-1 text-[14px]">
          Period
          <NativeSelect name="period" defaultValue={period} wrapperClassName="w-48">
            {PERIODS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid gap-1 text-[14px]">
          From
          <input className="min-h-11 rounded-full border border-border-strong bg-canvas px-4" type="date" name="from" defaultValue={from} max={today} />
        </label>
        <label className="grid gap-1 text-[14px]">
          To
          <input className="min-h-11 rounded-full border border-border-strong bg-canvas px-4" type="date" name="to" defaultValue={to} max={today} />
        </label>
        {teams.length > 1 || isAdmin ? (
          <label className="grid gap-1 text-[14px]">
            Team
            <NativeSelect name="team" defaultValue={teamId} wrapperClassName="w-48">
              <option value="">{isAdmin ? 'Everyone' : 'My teams'}</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </NativeSelect>
          </label>
        ) : null}
        <label className="grid gap-1 text-[14px]">
          Person
          <NativeSelect name="person" defaultValue={person?.userId ?? ''} wrapperClassName="w-52">
            <option value="">Everyone</option>
            {data.people.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <button type="submit" className="min-h-11 rounded-full bg-primary px-5 text-[15px] font-semibold text-on-primary">
          Show
        </button>
        <p className="w-full text-[13px] text-muted">Pick dates only applies when Period is "Pick dates".</p>
      </form>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[13px] text-muted">{when}</p>
          <p className="font-display text-[24px] font-semibold tabular-nums">{hrs(total)}</p>
          <p className="text-[13px] text-muted">{entries.length} entries</p>
        </Card>
        <Card className="p-4">
          <p className="text-[13px] text-muted">Not filled</p>
          <p className={`font-display text-[24px] font-semibold tabular-nums ${notFilled.length ? 'text-error' : ''}`}>{notFilled.length}</p>
          <p className="text-[13px] text-muted">{notFilled.length ? notFilled.map((p) => p.name).slice(0, 4).join(', ') + (notFilled.length > 4 ? '…' : '') : 'Everyone has filled it'}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[13px] text-muted">Under 8 hours</p>
          <p className="font-display text-[24px] font-semibold tabular-nums">{short.length}</p>
          <p className="text-[13px] text-muted">{short.length ? short.map((p) => p.name).slice(0, 4).join(', ') : 'None'}</p>
        </Card>
      </div>

      <Card className="mb-6 p-5">
        <CardTitle className="mb-3">People</CardTitle>
        {people.length ? (
          <Table aria-label="MIS by person">
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Team</TableHead>
                <TableHead className="text-right">Entries</TableHead>
                <TableHead className="text-right">Hours</TableHead>
                <TableHead>MIS</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {people.map((p) => (
                <TableRow key={p.userId} data-testid="mis-person">
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell>{p.teamName ?? '-'}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.entries}</TableCell>
                  <TableCell className="text-right tabular-nums">{hrs(p.minutes)}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {p.missingDays.length ? (
                        <Chip tone="danger" title={p.missingDays.map(day).join(', ')}>
                          Not filled: {p.missingDays.length > 3 ? `${p.missingDays.length} days` : p.missingDays.map(day).join(', ')}
                        </Chip>
                      ) : null}
                      {p.shortDays.length ? (
                        <Chip tone="warning" title={p.shortDays.map(day).join(', ')}>
                          Short: {p.shortDays.length > 3 ? `${p.shortDays.length} days` : p.shortDays.map(day).join(', ')}
                        </Chip>
                      ) : null}
                      {!p.missingDays.length && !p.shortDays.length ? <Chip tone="success">Filled</Chip> : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <EmptyState title="Nobody here" hint="Pick another team." />
        )}
      </Card>

      <Card className="p-5">
        <CardTitle className="mb-3">Entries</CardTitle>
        {entries.length ? (
          <Table aria-label="MIS entries">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Person</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Work</TableHead>
                <TableHead>Activity</TableHead>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="whitespace-nowrap">{day(e.date)}</TableCell>
                  <TableCell>{e.userName}</TableCell>
                  <TableCell>{e.clientName ?? 'No client'}</TableCell>
                  <TableCell>
                    <span className="font-medium">{e.title}</span>
                    {e.notes ? <span className="block text-[13px] text-muted">{e.notes}</span> : null}
                    <span className="block text-[13px] text-muted">
                      {STATUS[e.statusType] ?? e.statusType}
                      {e.qty > 1 ? ` · ${e.qty} activities` : ''}
                    </span>
                  </TableCell>
                  <TableCell>{e.activityName ?? '-'}</TableCell>
                  <TableCell>{e.productName ?? '-'}</TableCell>
                  <TableCell className="text-right tabular-nums">{hrs(e.minutes)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <EmptyState title="No work logged" hint={`Nothing logged for ${when}.`} />
        )}
      </Card>
    </div>
  );
}
