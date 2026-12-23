// Rankings > Runs (PRD 6.4, like SERP Console's Ranking Runs): every finished run, newest first.
import type { RankingRunView, RankingClientView, RankingSummaryView } from '@opshub/shared';
import { EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed } from '@/lib/api';
import { ClientPicker } from '@/features/rankings/client-picker';
import { clientOptions, rankDay, ReportChip, teamLabel } from '@/features/rankings/parts';

export default async function RankingRunsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const [list, tracked] = await Promise.all([apiIfAllowed<RankingSummaryView[]>('/rankings'), apiIfAllowed<RankingClientView[]>('/rankings/manage')]);
  if (!list) return <NoAccess title="Rankings" />;
  const clients = clientOptions([...(tracked ?? []), ...list]);
  const client = clients.some((c) => c.id === q.client) ? q.client! : '';
  const runs = (await apiIfAllowed<RankingRunView[]>(`/rankings/runs${client ? `?clientId=${client}` : ''}`)) ?? [];
  const name = clients.find((c) => c.id === client)?.name;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ClientPicker clients={clients} value={client} />
        <p className="text-[14px] text-muted">
          {name ? `${name} · ` : ''}
          {runs.length} {runs.length === 1 ? 'run' : 'runs'}
          {runs[0] ? ` · last run ${rankDay(runs[0].checkedOn)}` : ''}
        </p>
      </div>
      {runs.length === 0 ? (
        <EmptyState title="No runs yet" hint="Start one from New run. Runs from SERP Console also show here when the client's website or name matches the one in Ops Hub." />
      ) : (
        <Table aria-label="Runs">
          <TableHeader>
            <TableRow>
              <TableHead>Run date</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Team</TableHead>
              <TableHead className="text-right">Keywords</TableHead>
              <TableHead className="text-right">Top 10</TableHead>
              <TableHead className="text-right">Up</TableHead>
              <TableHead className="text-right">Down</TableHead>
              <TableHead>Report</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.map((r) => (
              <TableRow key={r.checkId}>
                <TableCell className="whitespace-nowrap">
                  <Link href={`/rankings/runs/${r.checkId}`} className="font-medium hover:text-accent hover:underline">
                    {rankDay(r.checkedOn)}
                  </Link>
                </TableCell>
                <TableCell className="whitespace-nowrap">{r.clientName}</TableCell>
                <TableCell className="text-muted">{teamLabel(r.department)}</TableCell>
                <TableCell className="text-right">{r.keywords}</TableCell>
                <TableCell className="text-right font-medium">{r.top10}</TableCell>
                <TableCell className="text-right text-success">{r.improved || '-'}</TableCell>
                <TableCell className="text-right text-error">{r.declined || '-'}</TableCell>
                <TableCell>
                  <ReportChip sentAt={r.reportSentAt} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
