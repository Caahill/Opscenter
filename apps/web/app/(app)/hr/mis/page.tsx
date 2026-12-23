import { DEFAULT_TIMEZONE, RECRUIT_TOTAL_LABELS, RECRUIT_TOTALS, todayIn, type RecruitMisView, type RecruitSettingsView } from '@opshub/shared';
import { buttonVariants, Card, Field, Label, PageHeader } from '@opshub/ui';
import { RecruitFilters } from '@/features/recruit/filters';
import { CountList, FunnelTable } from '@/features/recruit/parts';
import { periodOf, toQuery, type Search } from '@/features/recruit/period';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/format';

export default async function RecruitmentMisPage({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams;
  const period = periodOf(s);
  const query = toQuery({ ...period, openingId: s.openingId, departmentId: s.departmentId, sourceId: s.sourceId, stage: s.stage });
  const [settings, m] = await Promise.all([api<RecruitSettingsView>('/recruit/settings'), api<RecruitMisView>(`/recruit/mis?${query}`)]);
  const half = Math.ceil(RECRUIT_TOTALS.length / 2);
  return (
    <>
      <PageHeader
        title="Recruitment MIS"
        description="Worked out from the calls, interviews and offers in Ops Hub."
        actions={
          <a href={`/api/v1/recruit/mis/export?${query}`} className={buttonVariants()}>
            Download Excel
          </a>
        }
      />
      <RecruitFilters settings={settings} show={['openingId', 'departmentId', 'sourceId', 'stage']} period={period} today={todayIn(DEFAULT_TIMEZONE)} />
      <div className="flex flex-col gap-4">
        <Card>
          <Label className="mb-2">Totals</Label>
          <div className="grid gap-x-10 md:grid-cols-2">
            {[RECRUIT_TOTALS.slice(0, half), RECRUIT_TOTALS.slice(half)].map((col, i) => (
              <dl key={i}>
                {col.map((t) => (
                  <div key={t} className="flex justify-between gap-4 border-b border-border/60 py-2 text-sm">
                    <dt className="text-muted">{RECRUIT_TOTAL_LABELS[t]}</dt>
                    <dd className="font-semibold tabular-nums">{m.totals[t]}</dd>
                  </div>
                ))}
              </dl>
            ))}
          </div>
          <dl className="mt-2">
            <Field label="Agency charges">{formatMoney(m.agencyCharges, m.currency)} for people who joined in this period</Field>
          </dl>
        </Card>
        <FunnelTable title="By source" rows={m.bySource} hint="Candidates received in this period, and how far they are now." />
        <FunnelTable title="By position" rows={m.byPosition} />
        <FunnelTable title="By consultancy" rows={m.byConsultancy} />
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          <CountList title="Rejection reasons" rows={m.rejectionReasons} />
          <CountList title="Interviews by round" rows={m.interviewsByRound} />
          <CountList title="Interviews by interviewer" rows={m.interviewsByInterviewer} />
          <CountList title="Interviews by position" rows={m.interviewsByPosition} />
          <CountList title="Interviews by department" rows={m.interviewsByDepartment} />
        </div>
      </div>
    </>
  );
}
