// One run's keywords (PRD 6.4).
import type { RankingRunDetailView } from '@opshub/shared';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed } from '@/lib/api';
import { getMe } from '@/lib/api';
import { KeywordTable } from '@/features/rankings/keyword-table';
import { WriteReportButton } from '@/features/rankings/write-report-button';
import { rankDay, ReportChip, Stat, teamLabel } from '@/features/rankings/parts';

export default async function RankingRunPage({ params }: { params: Promise<{ checkId: string }> }) {
  const { checkId } = await params;
  const d = await apiIfAllowed<RankingRunDetailView>(`/rankings/runs/${encodeURIComponent(checkId)}`);
  if (!d) return <NoAccess title="Rankings" />;
  const r = d.run;
  const me = await getMe();
  return (
    <div className="grid gap-4">
      <div>
        <p className="text-[14px]">
          <Link href={`/rankings/runs?client=${r.clientId}`} className="text-muted hover:text-accent">
            ← Runs
          </Link>
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[20px] font-semibold">
            {r.clientName} · {rankDay(r.checkedOn)}
          </h2>
          {me.permissions.includes('rankings.report') && !r.reportSentAt ? <WriteReportButton checkId={r.checkId} label="Report email" variant="primary" /> : null}
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[14px] text-muted">
          {teamLabel(r.department)} · <ReportChip sentAt={r.reportSentAt} /> ·{' '}
          <Link href={`/rankings/${r.clientId}?team=${r.department}`} className="text-accent hover:underline">
            Client rankings
          </Link>
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Keywords" value={r.keywords} />
        <Stat label="Top 10" value={r.top10} />
        <Stat label="Moved up" value={r.improved} tone="success" />
        <Stat label="Moved down" value={r.declined} tone="error" />
      </div>
      <KeywordTable rows={d.keywordRows} />
    </div>
  );
}
