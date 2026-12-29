// Rankings > New run (PRD 6.4, like SERP Console's): upload a client's keyword Excel; the worker checks
// each keyword with Serper, one run at a time in the order added. Finished runs show on Runs.
import type { RankingQueueRunView, RankingSlotOptionsView, RankingSummaryView } from '@opshub/shared';
import { EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed, getMe } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { teamLabel } from '@/features/rankings/parts';
import { CancelRunButton, NewRunForm } from '@/features/rankings/run-actions';
import { RunStatus } from '@/features/rankings/run-status';

export default async function NewRankingRunPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const runs = await apiIfAllowed<RankingQueueRunView[]>('/rankings/queue');
  if (!runs) return <NoAccess title="New run" />;
  const me = await getMe();
  const tz = me.timezone || 'Asia/Kolkata';
  const canRun = me.permissions.includes('rankings.run');
  const [options, checked] = canRun
    ? await Promise.all([apiIfAllowed<RankingSlotOptionsView>('/rankings/slots/options'), apiIfAllowed<RankingSummaryView[]>('/rankings')])
    : [null, null];
  const withRuns = (checked ?? []).map((c) => `${c.department}:${c.clientId}`);
  const busy = runs.some((r) => r.status === 'QUEUED' || r.status === 'RUNNING');

  return (
    <div className="grid gap-5">
      {busy ? <AutoRefresh seconds={10} /> : null}
      {options && options.teams.length ? <NewRunForm key={`${q.team}-${q.client}`} teams={options.teams} withRuns={withRuns} startTeam={q.team} startClient={q.client} /> : null}
      <section className="grid gap-2">
        <h2 className="text-[16px] font-semibold">Runs in line and finished</h2>
        {runs.length === 0 ? (
          <EmptyState title="No runs yet" hint="Upload a keyword file to start the first one." />
        ) : (
          <Table aria-label="Ranking runs in line">
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead>Team</TableHead>
                <TableHead>Keywords</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Added</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <Link href={`/rankings/new/${r.id}`} className="font-medium hover:underline">
                      {r.clientName}
                    </Link>
                    <span className="block max-w-[260px] truncate text-[12px] text-muted" title={r.sourceFilename}>
                      {r.fromSlot ? 'Run slot, ' : ''}
                      {r.sourceFilename}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{teamLabel(r.department)}</TableCell>
                  <TableCell>{r.totalRows}</TableCell>
                  <TableCell>
                    <RunStatus r={r} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted">
                    {formatDateTime(r.queuedAt, tz)}
                    {r.createdByName ? <span className="block text-[12px]">by {r.createdByName}</span> : null}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    {r.checkId ? (
                      <Link href={`/rankings/runs/${r.checkId}`} className="text-[14px] font-medium text-accent hover:underline">
                        See results
                      </Link>
                    ) : r.status === 'QUEUED' && canRun ? (
                      <CancelRunButton id={r.id} />
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
