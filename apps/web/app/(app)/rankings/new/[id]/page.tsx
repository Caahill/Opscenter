// One run started in Ops Hub (PRD 6.4 New run), before and while it is checked: Start run, its place in
// line, Make urgent and Cancel run. A finished run opens on its results page.
import type { RankingQueueDetailView } from '@opshub/shared';
import { Card, Chip } from '@opshub/ui';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AutoRefresh } from '@/components/auto-refresh';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed, getMe } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { teamLabel } from '@/features/rankings/parts';
import { CancelRunButton, DeleteRunButton, MakeUrgentButton, RerunFailedButton, StartRunBar } from '@/features/rankings/run-buttons';
import { QueueKeywords } from '@/features/rankings/run-keywords';
import { RunStatus } from '@/features/rankings/run-status';

export default async function RankingQueueRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await apiIfAllowed('/rankings/queue'))) return <NoAccess title="Ranking run" />;
  const detail = await apiIfAllowed<RankingQueueDetailView>(`/rankings/queue/${id}`).catch(() => null);
  if (!detail) notFound();
  const { run, rows } = detail;
  if (run.checkId && run.status === 'DONE') redirect(`/rankings/runs/${run.checkId}`);
  const me = await getMe();
  const canRun = me.permissions.includes('rankings.run');
  const active = run.status === 'QUEUED' || run.status === 'RUNNING';

  return (
    <div className="grid grid-cols-1 gap-2">
      {active ? <AutoRefresh seconds={10} /> : null}
      <Link href="/rankings/runs" className="px-1 text-[14.5px] text-muted hover:text-body">
        ‹ Runs
      </Link>
      <Card className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex flex-wrap items-center gap-2 font-display text-[26px] font-medium tracking-[-0.04em]">
            {run.clientName} <RunStatus r={run} />
            {run.urgent ? <Chip tone="danger">Urgent</Chip> : null}
          </h2>
          <p className="mt-1 text-[14px] text-muted">
            {teamLabel(run.department)}, {run.sourceFilename}, added {formatDateTime(run.queuedAt, me.timezone || 'Asia/Kolkata')}
            {run.createdByName ? ` by ${run.createdByName}` : ''}
          </p>
          {run.urgentReason ? <p className="text-[14px] text-muted">Urgent: {run.urgentReason}</p> : null}
        </div>
        {canRun ? (
          <div className="flex flex-wrap items-center gap-2">
            {run.status === 'QUEUED' && !run.urgent ? <MakeUrgentButton id={run.id} /> : null}
            {active || run.status === 'UPLOADED' ? <CancelRunButton id={run.id} again={!!run.checkId} /> : null}
            {run.status === 'FAILED' && run.failed ? <RerunFailedButton id={run.id} failed={run.failed} /> : null}
            {!active && !run.checkId ? <DeleteRunButton path={`queue/${run.id}`} name={run.clientName} /> : null}
          </div>
        ) : null}
      </Card>
      {run.status === 'UPLOADED' && canRun ? <StartRunBar id={run.id} rows={run.totalRows} /> : null}
      <QueueKeywords rows={rows} />
    </div>
  );
}
