// One ranking report email (PRD 6.4 Reports): edit the draft, then approve and send.
import type { RankingReportView } from '@opshub/shared';
import { buttonVariants, Card } from '@opshub/ui';
import Link from 'next/link';
import { Icon } from '@/components/icons';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed } from '@/lib/api';
import { rankDay, teamLabel } from '@/features/rankings/parts';
import { ReportEditor } from '@/features/rankings/report-editor';

export default async function RankingReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await apiIfAllowed<RankingReportView>(`/rankings/reports/${encodeURIComponent(id)}`);
  if (!r) return <NoAccess title="Reports" />;
  return (
    <div className="grid grid-cols-1 gap-2">
      <Card>
        <p className="text-[14.5px]">
          <Link href="/rankings/reports" className="text-muted hover:text-body">
            ‹ Reports
          </Link>
        </p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-[26px] font-medium tracking-[-0.04em]">
            {r.clientName} · {rankDay(r.checkedOn)}
          </h2>
          <a href={`/api/v1/rankings/reports/${r.id}/attachment`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            <Icon name="download" size={15} /> Download report Excel
          </a>
        </div>
        <p className="mt-1 text-[14px] text-muted">
          {teamLabel(r.department)} · report for {rankDay(r.periodStart)} to {rankDay(r.periodEnd)} ·{' '}
          <Link href={`/rankings/runs/${r.checkId}`} className="underline underline-offset-4">
            See the keywords
          </Link>
        </p>
      </Card>
      <ReportEditor report={r} />
    </div>
  );
}
