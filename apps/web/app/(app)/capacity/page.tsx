import { DEPARTMENT_LABELS, shiftWeek, type CapacityView } from '@opshub/shared';
import { Button, Card, BigNumber, EmptyState, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { api, getMe } from '@/lib/api';
import { AutoRefresh } from '@/components/auto-refresh';
import { Icon } from '@/components/icons';
import { formatWeek, hours, plural } from '@/lib/format';
import { LoadBar as Bar } from '@/features/capacity/load-bar';
import { MemberCard, WeekCard } from '@/features/capacity/member-card';

const KEY = [
  { dot: 'bg-success', text: 'Green has room' },
  { dot: 'bg-warning', text: 'Orange is almost full' },
  { dot: 'bg-error-solid', text: 'Red is too much' },
];
const num = (h: number) => hours(h).slice(0, -1);

/** PRD 3.3: per member and per team, assigned estimate hours against available hours for a week. */
export default async function CapacityPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const { week } = await searchParams;
  const [me, cap] = await Promise.all([getMe(), api<CapacityView>(`/capacity${week ? `?week=${encodeURIComponent(week)}` : ''}`)]);
  const canPlan = me.permissions.includes('planner.read');
  // Each person once, even when they are in two teams.
  const each = [...new Map(cap.teams.flatMap((t) => t.members).map((m) => [m.userId, m] as const)).values()];
  const people = each.length;
  const weekly = each.reduce((n, m) => n + Number(m.weeklyCapacityH), 0);
  const free = each.reduce((n, m) => n + m.availableH, 0);
  const given = each.reduce((n, m) => n + m.assignedH, 0);
  const busy = free > 0 ? Math.round((given / free) * 100) : given > 0 ? 100 : 0;
  const only = people === 1 ? cap.teams.find((t) => t.members.length) : undefined;
  const planLink = (teamId: string | null) =>
    canPlan && teamId ? (
      <Link href={`/planner/${teamId}?week=${cap.week}`} className="text-[15px] font-semibold underline underline-offset-4">
        Plan the week
      </Link>
    ) : null;

  return (
    <>
      <AutoRefresh seconds={30} />
      <PageHeader
        title="Capacity"
        description="How busy each person is this week: hours of work given to them against the hours they have free after leave and holidays."
        actions={
          <>
            <Button asChild variant="outline" size="icon">
              <Link href={`/capacity?week=${shiftWeek(cap.week, -1)}`} aria-label="Previous week">
                <Icon name="chevron" size={17} className="rotate-180" />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/capacity">This week</Link>
            </Button>
            <Button asChild variant="outline" size="icon">
              <Link href={`/capacity?week=${shiftWeek(cap.week, 1)}`} aria-label="Next week">
                <Icon name="chevron" size={17} />
              </Link>
            </Button>
          </>
        }
      />
      {/* The big picture first (screen review): free hours, people, work given, how busy. */}
      <section className="mb-2 grid gap-3 xl:grid-cols-[minmax(0,509fr)_minmax(0,631fr)]" aria-label="This week in numbers">
        <div className="flex min-w-0 flex-col px-1">
          <h2 className="mt-2.5 font-display text-[18px] font-medium tracking-[-0.02em]">{week ? 'Free in this week' : 'Free this week'}</h2>
          <p className="mt-6 flex flex-wrap items-baseline gap-x-3 leading-none tracking-[-0.05em]">
            <BigNumber value={num(free)} height={68} unit={<span className="font-display text-[60px] leading-none">h</span>} className="gap-3" />
            <span className="font-display text-[44px] text-subtle sm:text-[52px]">of {hours(weekly)}</span>
          </p>
          <p className="mt-6 mb-8 text-[15.5px] text-muted">{formatWeek(cap.week, cap.days).replace(' · ', ', ')}</p>
          <ul className="mt-auto grid grid-cols-3 gap-1.5">
            {[
              { label: people === 1 ? 'Person' : 'People', value: String(people), unit: undefined, tone: '' },
              { label: 'Work given', value: num(given), unit: 'h', tone: '' },
              { label: 'How busy', value: String(busy), unit: '%', tone: busy > 100 ? 'text-error' : busy >= 85 ? 'text-warning-ink' : '' },
            ].map((s) => (
              <li key={s.label} className="flex min-h-[111px] min-w-0 flex-col justify-center gap-3 rounded-section bg-card px-4 max-sm:px-3">
                <BigNumber value={s.value} height={27} unit={s.unit ? <span className="font-display text-[23px]">{s.unit}</span> : undefined} className={`h-[27px] gap-1 ${s.tone}`} />
                <span className="text-[15.5px] whitespace-nowrap text-muted">{s.label}</span>
              </li>
            ))}
          </ul>
        </div>
        {only ? (
          <div data-testid="capacity-team" className="min-w-0">
            <MemberCard m={only.members[0]!} teamName={only.teamName} large />
          </div>
        ) : people > 1 ? (
          <WeekCard
            large
            name="Everyone"
            avatar={
              <span aria-hidden className="flex size-[46px] shrink-0 items-center justify-center rounded-full bg-leaf text-leaf-ink">
                <Icon name="users" size={22} />
              </span>
            }
            sub={`${plural(people, 'person', 'people')} in ${plural(cap.teams.length, 'team')}, ${hours(weekly)} a week`}
            weeklyH={weekly}
            week={{ availableH: free, assignedH: given, utilisationPct: free > 0 ? busy : null, over: busy > 100 || (free === 0 && given > 0) }}
            note={free < weekly ? `${hours(weekly - free)} leave and holidays` : undefined}
          />
        ) : null}
      </section>

      <div className="mb-2 flex min-h-[52px] flex-wrap items-center gap-x-7 gap-y-1.5 rounded-section bg-card px-6 py-3 text-[15.5px]">
        <span className="font-semibold">How to read it</span>
        {KEY.map((k) => (
          <span key={k.text} className="flex items-center gap-2">
            <i aria-hidden className={`size-3 rounded-full ${k.dot}`} />
            {k.text}
          </span>
        ))}
        {only ? <span className="sm:ml-auto">{planLink(only.teamId)}</span> : null}
      </div>

      {only ? null : (
        <div className="grid gap-2">
          {cap.teams.map((t) => (
            <Card key={t.teamId ?? 'none'} data-testid="capacity-team">
              <header className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div>
                  <h2 className="font-display text-[18px] font-semibold tracking-[-0.02em]">{t.teamName}</h2>
                  <p className="text-[14.5px] text-muted">
                    {t.department ? DEPARTMENT_LABELS[t.department] : 'Staff without a team'} · {hours(t.assignedH)} of {hours(t.availableH)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Bar m={t} />
                  {planLink(t.teamId)}
                </div>
              </header>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,350px),1fr))] gap-2">
                {t.members.map((m) => (
                  <MemberCard key={m.userId} m={m} teamName={t.teamName} />
                ))}
              </div>
            </Card>
          ))}
          {cap.teams.length === 0 ? (
            <Card>
              <EmptyState title="Nothing to show" hint="No one in your view has hours this week." />
            </Card>
          ) : null}
        </div>
      )}
    </>
  );
}
