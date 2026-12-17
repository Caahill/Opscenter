// One ranking report email (PRD 6.4 Reports): edit the draft, then approve and send.
import type { RankingReportView } from '@opshub/shared';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed } from '@/lib/api';
import { rankDay, teamLabel } from '@/features/rankings/parts';
import { ReportEditor } from '@/features/rankings/report-editor';

export default async function RankingReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await apiIfAllowed<RankingReportView>(`/rankings/reports/${encodeURIComponent(id)}`);
  if (!r) return <NoAccess title="Reports" />;
  return (
    <div className="grid gap-4">
      <div>
        <p className="text-[14px]">
          <Link href="/rankings/reports" className="text-muted hover:text-accent">
            ← Reports
          </Link>
        </p>
        <h2 className="mt-1 text-[20px] font-semibold">
          {r.clientName} · {rankDay(r.checkedOn)}
        </h2>
        <p className="mt-1 text-[14px] text-muted">
          {teamLabel(r.department)} · report for {rankDay(r.periodStart)} to {rankDay(r.periodEnd)} ·{' '}
          <Link href={`/rankings/runs/${r.checkId}`} className="text-accent hover:underline">
            See the keywords
          </Link>
        </p>
      </div>
      <ReportEditor report={r} />
    </div>
  );
}
