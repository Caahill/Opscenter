// One run started in Ops Hub (PRD 6.4 New run): each keyword's state while it runs, and why a
// keyword could not be checked. Finished results are on the Runs tab.
import type { RankingQueueDetailView } from '@opshub/shared';
import { Card, Chip, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AutoRefresh } from '@/components/auto-refresh';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed, getMe } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { teamLabel } from '@/features/rankings/parts';
import { RunStatus } from '@/features/rankings/run-status';

export default async function RankingQueueRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await apiIfAllowed('/rankings/queue'))) return <NoAccess title="Ranking run" />;
  const detail = await apiIfAllowed<RankingQueueDetailView>(`/rankings/queue/${id}`).catch(() => null);
  if (!detail) notFound();
  const { run, rows } = detail;
  const tz = (await getMe()).timezone || 'Asia/Kolkata';

  return (
    <div className="grid gap-4">
      {run.status === 'QUEUED' || run.status === 'RUNNING' ? <AutoRefresh seconds={10} /> : null}
      <Link href="/rankings/new" className="text-[13px] text-muted hover:underline">
        Back to New run
      </Link>
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-semibold">{run.clientName}</h2>
          <p className="text-[13px] text-muted">
            {teamLabel(run.department)}, {run.sourceFilename}, added {formatDateTime(run.queuedAt, tz)}
            {run.createdByName ? ` by ${run.createdByName}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <RunStatus r={run} />
          {run.checkId ? (
            <Link href={`/rankings/runs/${run.checkId}`} className="text-[14px] font-medium text-accent hover:underline">
              See results
            </Link>
          ) : null}
        </div>
      </Card>
      <Table aria-label="Keywords of this run">
        <TableHeader>
          <TableRow>
            <TableHead>Row</TableHead>
            <TableHead>Keyword</TableHead>
            <TableHead>Location</TableHead>
            <TableHead>Rank</TableHead>
            <TableHead>Ranking URL</TableHead>
            <TableHead>State</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.rowNumber}>
              <TableCell className="text-muted">{r.rowNumber}</TableCell>
              <TableCell className="font-medium">{r.keyword}</TableCell>
              <TableCell className="text-muted">{r.locationName}</TableCell>
              <TableCell>{r.rank ?? '-'}</TableCell>
              <TableCell className="max-w-[280px] truncate text-muted" title={r.rankingUrl ?? undefined}>
                {r.rankingUrl ?? '-'}
              </TableCell>
              <TableCell>
                {r.status === 'DONE' ? (
                  <Chip tone="success">Checked</Chip>
                ) : r.status === 'FAILED' ? (
                  <span>
                    <Chip tone="danger">Not checked</Chip>
                    {r.error ? <span className="block text-[12px] text-muted">{r.error}</span> : null}
                  </span>
                ) : r.attempts ? (
                  <span>
                    <Chip tone="warning">Trying again</Chip>
                    {r.error ? <span className="block text-[12px] text-muted">{r.error}</span> : null}
                  </span>
                ) : (
                  <Chip tone="neutral">Waiting</Chip>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
