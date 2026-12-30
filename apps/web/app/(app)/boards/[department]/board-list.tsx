import type { BoardView } from '@opshub/shared';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { HealthChip, StatusChip } from '@/components/chips';
import { formatDate } from '@/lib/format';

export function BoardList({ board }: { board: BoardView }) {
  const rows = board.columns.flatMap((c) => c.projects.map((p) => ({ ...p, column: c.stageName })));
  return (
    <div className="-mx-[22px] -mb-[22px] [&>div]:rounded-t-none!">
      <Table className="min-w-[760px]">
        <TableHeader>
          <TableRow>
            <TableHead>Client</TableHead>
            <TableHead>Stage</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>PM</TableHead>
            <TableHead>Open / overdue</TableHead>
            <TableHead>End or renewal</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => (
            <TableRow key={p.id}>
              <TableCell>
                <Link href={`/projects/${p.id}`} className="font-semibold hover:underline">
                  {p.clientName}
                </Link>
                <p className="text-[14px] text-muted">{p.packageName ?? ''}</p>
              </TableCell>
              <TableCell>{p.column}</TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  <StatusChip status={p.statusType} />
                  <HealthChip health={p.health} />
                </div>
              </TableCell>
              <TableCell>{p.pmName}</TableCell>
              <TableCell className="tabular-nums">
                {p.openTaskCount ?? 0} / <span className={p.overdueTaskCount ? 'text-error' : undefined}>{p.overdueTaskCount ?? 0}</span>
              </TableCell>
              <TableCell>{p.renewalDate ?? p.endDate ? formatDate((p.renewalDate ?? p.endDate)!) : ''}</TableCell>
            </TableRow>
          ))}
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="px-4 py-8 text-center text-muted">
                No projects match.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </div>
  );
}
