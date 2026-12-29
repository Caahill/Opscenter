// Rankings > Reports (PRD 6.4, like SERP Console's Reports): each run's client email. Write it from
// the template, check it, then send it through the Ops Hub inbox with the keyword table attached.
import type { RankingReportRowView, RankingSummaryView } from '@opshub/shared';
import { buttonVariants, Chip, EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { ClientPicker } from '@/features/rankings/client-picker';
import { DownloadExcel } from '@/features/rankings/download-excel';
import { clientOptions, rankDay, teamLabel } from '@/features/rankings/parts';
import { WriteReportButton } from '@/features/rankings/write-report-button';

function Status({ row }: { row: RankingReportRowView }) {
  if (row.status === 'SENT') return <Chip tone="success">Sent {row.sentAt ? formatDate(row.sentAt) : ''}</Chip>;
  if (row.status === 'SENT_MANUALLY') return <Chip tone="success">Sent manually {row.sentAt ? formatDate(row.sentAt) : ''}</Chip>;
  if (row.status === 'REJECTED') return <Chip tone="danger">Rejected</Chip>;
  if (row.status === 'SENT_ELSEWHERE') return <Chip tone="muted">Sent from SERP Console</Chip>;
  if (row.status === 'DRAFT') return <Chip tone="accent">Draft</Chip>;
  return <Chip tone="warning">Not written</Chip>;
}

export default async function RankingReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const list = await apiIfAllowed<RankingSummaryView[]>('/rankings');
  const rows0 = await apiIfAllowed<RankingReportRowView[]>('/rankings/reports');
  if (!list || !rows0) return <NoAccess title="Reports" />;
  const clients = clientOptions(list);
  const client = clients.some((c) => c.id === q.client) ? q.client! : '';
  const rows = client ? rows0.filter((r) => r.clientId === client) : rows0;
  const waiting = rows.filter((r) => r.status === 'NO_DRAFT' || r.status === 'DRAFT').length;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ClientPicker clients={clients} value={client} />
        <p className="text-[14px] text-muted">
          {waiting} {waiting === 1 ? 'report' : 'reports'} to send
        </p>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No runs yet" hint="Each finished run gets a report here." />
      ) : (
        <Table aria-label="Reports">
          <TableHeader>
            <TableRow>
              <TableHead>Run date</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Team</TableHead>
              <TableHead>Email</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Action</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.checkId}>
                <TableCell className="whitespace-nowrap">
                  <Link href={`/rankings/runs/${r.checkId}`} className="hover:text-accent hover:underline">
                    {rankDay(r.checkedOn)}
                  </Link>
                </TableCell>
                <TableCell className="whitespace-nowrap font-medium">{r.clientName}</TableCell>
                <TableCell className="text-muted">{teamLabel(r.department)}</TableCell>
                <TableCell>
                  <Status row={r} />
                </TableCell>
                <TableCell>
                  <span className="flex items-start justify-end gap-1.5">
                    <DownloadExcel checkId={r.checkId} name={`${r.clientName}, ${rankDay(r.checkedOn)}`} />
                    {r.reportId ? (
                      <Link href={`/rankings/reports/${r.reportId}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                        {r.status === 'DRAFT' ? 'Open draft' : 'View'}
                      </Link>
                    ) : r.status === 'NO_DRAFT' ? (
                      <WriteReportButton checkId={r.checkId} />
                    ) : null}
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
