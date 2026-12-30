// Rankings > Status (PRD 6.4, Admin only): in place of SERP Console's Settings page. Shows whether the
// ranking tools are live, whether runs are moving, and which runs had keywords that could not be checked.
import type { RankingStatusView } from '@opshub/shared';
import { Card as Panel, Chip, EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed, getMe } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { teamLabel } from '@/features/rankings/parts';

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid content-start gap-2 rounded-section bg-card p-[22px]">
      <h2 className="text-[16px] font-semibold tracking-[-0.02em]">{title}</h2>
      {children}
    </section>
  );
}

function Mode({ mode }: { mode: 'live' | 'fake' }) {
  return mode === 'live' ? <Chip tone="success">Live</Chip> : <Chip tone="warning">Test mode</Chip>;
}

export default async function RankingStatusPage() {
  const st = await apiIfAllowed<RankingStatusView>('/rankings/status');
  if (!st) return <NoAccess title="Status" />;
  const tz = (await getMe()).timezone || 'Asia/Kolkata';
  const when = (iso: string | null) => (iso ? formatDateTime(iso, tz) : 'Never');

  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Card title="Rank checks">
          <div>
            <Mode mode={st.rankProvider === 'fake' ? 'fake' : 'live'} />
          </div>
          <p className="text-[13px] text-muted">{st.rankProvider !== 'fake'
              ? `Runs check Google with ${st.rankProvider === 'serper' ? 'Serper' : 'DataForSEO'}.`
              : st.canRun
                ? 'Runs use made up positions.'
                : 'Not connected, so runs cannot start. Set RANK_PROVIDER=serper on the api and the worker, and SERPER_API_KEY on the worker.'}</p>
        </Card>
        <Card title="SERP Console sync">
          <div>
            <Mode mode={st.serpConsoleMode} />
          </div>
          <p className="text-[13px] text-muted">
            Last run copied: {when(st.serpConsoleLastSyncAt)}. {st.serpConsoleRuns} in all.
          </p>
        </Card>
        <Card title="Run queue">
          <p className="font-display text-[22px] font-semibold tracking-[-0.03em]">
            {st.queued} waiting, {st.running} running
          </p>
          {st.stuck ? (
            <p className="text-[13px] text-error" role="alert">
              A run has waited over 30 minutes and nothing is running. Check the worker.
            </p>
          ) : (
            <p className="text-[13px] text-muted">{st.oldestQueuedAt ? `Oldest added ${when(st.oldestQueuedAt)}` : 'Nothing waiting.'}</p>
          )}
        </Card>
        <Card title="Last 7 days">
          <p className="font-display text-[22px] font-semibold tracking-[-0.03em]">
            {st.week.runsDone} {st.week.runsDone === 1 ? 'run' : 'runs'} done
          </p>
          <p className="text-[13px] text-muted">
            {st.week.keywordsChecked} keywords checked, {st.week.keywordsFailed} could not be checked
            {st.week.runsFailed ? `, ${st.week.runsFailed} runs failed` : ''}.
          </p>
        </Card>
      </div>
      <Panel className="p-0">
        <div className="px-[22px] pt-5 pb-4">
        <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Runs with keywords not checked</h2>
        <p className="text-[14.5px] text-muted">The last 14 days. Each keyword is tried 3 times before it counts as not checked.</p>
        </div>
        {st.problems.length === 0 ? (
          <EmptyState title="No problems" hint="Every keyword in the last 14 days was checked." />
        ) : (
          <Table aria-label="Runs with keywords not checked">
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead>Team</TableHead>
                <TableHead>Not checked</TableHead>
                <TableHead>Error</TableHead>
                <TableHead>Finished</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {st.problems.map((p) => (
                <TableRow key={p.runId}>
                  <TableCell>
                    <Link href={`/rankings/new/${p.runId}`} className="font-medium hover:underline">
                      {p.clientName}
                    </Link>
                  </TableCell>
                  <TableCell>{teamLabel(p.department)}</TableCell>
                  <TableCell>
                    {p.status === 'FAILED' ? <Chip tone="danger">Run failed</Chip> : `${p.failed} of ${p.totalRows}`}
                  </TableCell>
                  <TableCell className="max-w-[320px] truncate text-[13px] text-muted" title={p.lastError ?? undefined}>
                    {p.lastError ?? '-'}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-[13px]">{when(p.completedAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
