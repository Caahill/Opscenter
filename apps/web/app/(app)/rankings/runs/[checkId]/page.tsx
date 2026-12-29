// One finished run (PRD 6.4, as SERP Console's run page): its buttons, totals and keywords.
import type { RankingRunDetailView } from '@opshub/shared';
import { buttonVariants } from '@opshub/ui';
import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed, getMe } from '@/lib/api';
import { DownloadExcel } from '@/features/rankings/download-excel';
import { rankDay, ReportChip, Stat, teamLabel } from '@/features/rankings/parts';
import { DeleteRunButton, RerunFailedButton, VerifiedUploadButton } from '@/features/rankings/run-buttons';
import { RunKeywords } from '@/features/rankings/run-keywords';
import { WriteReportButton } from '@/features/rankings/write-report-button';

export default async function RankingRunPage({ params }: { params: Promise<{ checkId: string }> }) {
  const { checkId } = await params;
  const d = await apiIfAllowed<RankingRunDetailView>(`/rankings/runs/${encodeURIComponent(checkId)}`);
  if (!d) return <NoAccess title="Rankings" />;
  const r = d.run;
  const me = await getMe();
  const canRun = me.permissions.includes('rankings.run');
  const canReport = me.permissions.includes('rankings.report');
  const ranked = d.keywordRows.flatMap((k) => (k.position === null ? [] : [k.position]));
  const average = ranked.length ? Math.round((ranked.reduce((a, b) => a + b, 0) / ranked.length) * 10) / 10 : '-';
  return (
    <div className="grid gap-4">
      {d.busy ? <AutoRefresh seconds={10} /> : null}
      <div>
        <p className="text-[14px]">
          <Link href="/rankings/runs" className="text-muted hover:text-accent">
            ← Runs
          </Link>
        </p>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[20px] font-semibold">
              {r.clientName} · {rankDay(r.checkedOn)}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[14px] text-muted">
              {teamLabel(r.department)} · <ReportChip sentAt={r.reportSentAt} /> ·{' '}
              <Link href={`/rankings/${r.clientId}?team=${r.department}`} className="text-accent hover:underline">
                Client rankings
              </Link>
              {d.source === 'SERP_CONSOLE' ? <span>· from SERP Console</span> : null}
              {d.verifiedFilename ? <span>· verified with {d.verifiedFilename}</span> : null}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <DownloadExcel checkId={r.checkId} />
            {canReport && !d.busy ? <VerifiedUploadButton checkId={r.checkId} /> : null}
            {canRun && !d.busy && d.queueRunId && d.failedRows.length && !d.reportId && !r.reportSentAt ? <RerunFailedButton id={d.queueRunId} failed={d.failedRows.length} /> : null}
            {canReport && d.reportId ? (
              <Link href={`/rankings/reports/${d.reportId}`} className={buttonVariants({ size: 'sm' })}>
                Open report
              </Link>
            ) : canReport && !r.reportSentAt ? (
              <WriteReportButton checkId={r.checkId} label="Write report" variant="primary" />
            ) : null}
            {canRun && !d.busy ? <DeleteRunButton path={`runs/${r.checkId}`} name={`${r.clientName}, ${rankDay(r.checkedOn)}`} sent={!!r.reportSentAt} /> : null}
          </div>
        </div>
      </div>
      {d.busy && d.queueRunId ? (
        <p className="rounded-md bg-surface-alt px-3 py-2 text-[14px]">
          The failed keywords are being checked again.{' '}
          <Link href={`/rankings/new/${d.queueRunId}`} className="text-accent hover:underline">
            See progress
          </Link>
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <Stat label="Keywords" value={r.keywords} />
        <Stat label="Top 3" value={ranked.filter((p) => p <= 3).length} />
        <Stat label="Top 10" value={r.top10} />
        <Stat label="Average rank" value={average} />
        <Stat label="Not in 100" value={d.keywordRows.length - ranked.length} />
        <Stat label="Moved up" value={r.improved} tone="success" />
        <Stat label="Moved down" value={r.declined} tone="error" />
      </div>
      <RunKeywords rows={d.keywordRows} failed={d.failedRows} />
    </div>
  );
}
