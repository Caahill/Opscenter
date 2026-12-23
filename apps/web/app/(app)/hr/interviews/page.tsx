import { addDays, dayDate, DEFAULT_TIMEZONE, INTERVIEW_ROUND_LABELS, INTERVIEW_ROUNDS, todayIn, ymd, type RecruitInterviewView } from '@opshub/shared';
import { buttonVariants, Card, EmptyState, Label, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { InterviewRowView } from '@/features/recruit/interview-row';
import { toQuery, type Search } from '@/features/recruit/period';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/format';

export default async function InterviewsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams;
  const today = todayIn(DEFAULT_TIMEZONE);
  const asked = /^\d{4}-\d{2}-\d{2}$/.test(s.week ?? '') && !Number.isNaN(Date.parse(s.week!)) ? s.week! : today;
  // Weeks start on Monday.
  const monday = addDays(dayDate(asked), -((dayDate(asked).getUTCDay() + 6) % 7));
  const [from, to] = [ymd(monday), ymd(addDays(monday, 6))];
  const round = INTERVIEW_ROUNDS.find((r) => r === s.round);
  const rows = await api<RecruitInterviewView[]>(`/recruit/interviews?${toQuery({ from, to, round })}`);
  const days = Array.from({ length: 7 }, (_, i) => ymd(addDays(monday, i)));
  const link = (week: string, r: string | undefined = round) => `/hr/interviews?${toQuery({ week, round: r })}`;
  return (
    <>
      <PageHeader
        title="Interviews"
        description={`${formatDay(from)} to ${formatDay(to)}, times in IST.`}
        actions={
          <>
            <Link className={buttonVariants({ variant: 'tertiary', size: 'sm' })} href={link(ymd(addDays(monday, -7)))}>
              Previous week
            </Link>
            <Link className={buttonVariants({ variant: 'tertiary', size: 'sm' })} href={link(today)}>
              This week
            </Link>
            <Link className={buttonVariants({ variant: 'tertiary', size: 'sm' })} href={link(ymd(addDays(monday, 7)))}>
              Next week
            </Link>
          </>
        }
      />
      <nav className="mb-4 flex flex-wrap gap-2 text-sm" aria-label="Round">
        {[undefined, ...INTERVIEW_ROUNDS].map((r) => (
          <Link key={r ?? 'all'} href={link(from, r ?? '')} aria-current={r === round ? 'true' : undefined} className={`rounded-full border px-3 py-1 ${r === round ? 'border-accent font-semibold' : 'border-border text-muted'}`}>
            {r ? INTERVIEW_ROUND_LABELS[r] : 'All rounds'}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <Card>
          <EmptyState title="No interviews this week" hint="Open a candidate and press Schedule interview." />
        </Card>
      ) : null}
      <div className="flex flex-col gap-3">
        {days.map((d) => {
          const mine = rows.filter((r) => todayIn(DEFAULT_TIMEZONE, new Date(r.at)) === d);
          return mine.length ? (
            <Card key={d}>
              <Label>
                {formatDay(d)}
                {d === today ? ' (today)' : ''}
              </Label>
              <ul className="mt-2 divide-y divide-border">
                {mine.map((i) => (
                  <InterviewRowView key={i.id} i={i} withName />
                ))}
              </ul>
            </Card>
          ) : null;
        })}
      </div>
    </>
  );
}
