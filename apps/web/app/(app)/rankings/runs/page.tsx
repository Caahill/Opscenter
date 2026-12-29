// Rankings > Runs (PRD 6.4, as SERP Console's Ranking Runs): New run, the queue, and every run with
// its buttons, newest first.
import type { RankingLineView, RankingQueueRunView, RankingRunView, RankingSummaryView } from '@opshub/shared';
import { buttonVariants, EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed, getMe } from '@/lib/api';
import { ClientPicker } from '@/features/rankings/client-picker';
import { DownloadExcel } from '@/features/rankings/download-excel';
import { clientOptions, rankDay, ReportChip, teamLabel } from '@/features/rankings/parts';
import { DeleteRunButton } from '@/features/rankings/run-buttons';
import { RunLine } from '@/features/rankings/run-line';
import { RunStatus } from '@/features/rankings/run-status';

export default async function RankingRunsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const list = await apiIfAllowed<RankingSummaryView[]>('/rankings');
  if (!list) return <NoAccess title="Rankings" />;
  const clients = clientOptions(list);
  const client = clients.some((c) => c.id === q.client) ? q.client! : '';
  const [finished, queue, line, me] = await Promise.all([
    apiIfAllowed<RankingRunView[]>(`/rankings/runs${client ? `?clientId=${client}` : ''}`),
    apiIfAllowed<RankingQueueRunView[]>('/rankings/queue'),
    apiIfAllowed<RankingLineView[]>('/rankings/queue/line'),
    getMe(),
  ]);
  const runs = finished ?? [];
  // Runs with no results yet: not started, in line, cancelled or failed.
  const open = (queue ?? []).filter((r) => !r.checkId && (!client || r.clientId === client));
  const canRun = me.permissions.includes('rankings.run');
  const total = runs.length + open.length;

  return (
    <div className="grid gap-4">
      {line?.length ? <AutoRefresh seconds={10} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ClientPicker clients={clients} value={client} />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] text-muted">
            {total} {total === 1 ? 'run' : 'runs'}
          </span>
          <Link href="/rankings/slots" className={buttonVariants({ variant: 'outline' })}>
            Run slots
          </Link>
          {canRun ? (
            <Link href={`/rankings/new${client ? `?client=${client}` : ''}`} className={buttonVariants()}>
              + New run
            </Link>
          ) : null}
        </div>
      </div>
      <RunLine line={line ?? []} />
      {total === 0 ? (
        <EmptyState title="No runs yet" hint="Press New run to start one. Runs from SERP Console also show here when the client's website or name matches the one in Ops Hub." />
      ) : (
        <Table aria-label="Runs">
          <TableHeader>
            <TableRow>
              <TableHead>Run date</TableHead>
              <TableHead>Client</TableHead>
              <TableHead className="text-right">Keywords</TableHead>
              <TableHead className="text-right">Top 10</TableHead>
              <TableHead className="text-right">Up</TableHead>
              <TableHead className="text-right">Down</TableHead>
              <TableHead>Report</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {open.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap">
                  <Link href={`/rankings/new/${r.id}`} className="font-medium hover:text-accent hover:underline">
                    {rankDay(r.queuedAt)}
                  </Link>
                </TableCell>
                <TableCell>
                  {r.clientName}
                  <span className="block text-[12px] text-muted">{teamLabel(r.department)}</span>
                </TableCell>
                <TableCell className="text-right">{r.totalRows}</TableCell>
                <TableCell colSpan={4}>
                  <RunStatus r={r} />
                </TableCell>
                <TableCell>
                  <span className="flex items-center justify-end gap-1">
                    <Link href={`/rankings/new/${r.id}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                      {r.status === 'UPLOADED' && canRun ? 'Start' : 'View'}
                    </Link>
                    {canRun && r.status !== 'RUNNING' ? <DeleteRunButton icon path={`queue/${r.id}`} name={r.clientName} /> : null}
                  </span>
                </TableCell>
              </TableRow>
            ))}
            {runs.map((r) => (
              <TableRow key={r.checkId}>
                <TableCell className="whitespace-nowrap">
                  <Link href={`/rankings/runs/${r.checkId}`} className="font-medium hover:text-accent hover:underline">
                    {rankDay(r.checkedOn)}
                  </Link>
                </TableCell>
                <TableCell>
                  {r.clientName}
                  <span className="block text-[12px] text-muted">{teamLabel(r.department)}</span>
                </TableCell>
                <TableCell className="text-right">{r.keywords}</TableCell>
                <TableCell className="text-right font-medium">{r.top10}</TableCell>
                <TableCell className="text-right text-success">{r.improved || '-'}</TableCell>
                <TableCell className="text-right text-error">{r.declined || '-'}</TableCell>
                <TableCell className="whitespace-nowrap">
                  <ReportChip sentAt={r.reportSentAt} />
                </TableCell>
                <TableCell>
                  <span className="flex items-center justify-end gap-1">
                    <Link href={`/rankings/runs/${r.checkId}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                      View
                    </Link>
                    <DownloadExcel checkId={r.checkId} name={`${r.clientName}, ${rankDay(r.checkedOn)}`} />
                    {canRun ? <DeleteRunButton icon path={`runs/${r.checkId}`} name={`${r.clientName}, ${rankDay(r.checkedOn)}`} sent={!!r.reportSentAt} /> : null}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
