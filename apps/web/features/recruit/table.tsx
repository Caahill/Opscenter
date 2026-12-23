// The candidate table used by Candidates, the calling list and the pipeline.
import { CALL_OUTCOME_LABELS, type RecruitListView } from '@opshub/shared';
import { buttonVariants, Card, EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { formatDate, formatDateTime } from '@/lib/format';
import { CopyNumber, LogCall, StageSelect } from './actions';
import { toQuery, type Search } from './period';

export function CandidateTable({ list, base, search, empty }: { list: RecruitListView; base: string; search: Search; empty: { title: string; hint: string } }) {
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  if (list.items.length === 0) {
    return (
      <Card>
        <EmptyState {...empty} />
      </Card>
    );
  }
  return (
    <>
      <Card className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Candidate</TableHead>
              <TableHead>Mobile</TableHead>
              <TableHead>Received</TableHead>
              <TableHead>Last call</TableHead>
              <TableHead>Next follow-up</TableHead>
              <TableHead>HR</TableHead>
              <TableHead>Stage</TableHead>
              <TableHead className="pr-5">
                <span className="sr-only">Log call</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.items.map((r) => (
              <TableRow key={r.id} data-testid="candidate-row">
                <TableCell className="min-w-44 pl-5">
                  <Link href={`/hr/candidates/${r.candidateId}?app=${r.id}`} className="font-semibold hover:text-link">
                    {r.name}
                  </Link>
                  <p className="text-[13px] text-muted">
                    {r.position} · {r.department}
                  </p>
                </TableCell>
                <TableCell>
                  <CopyNumber phone={r.phone} />
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatDate(r.receivedOn)}
                  <p className="text-[13px] text-muted">{r.source}</p>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {r.lastOutcome ? CALL_OUTCOME_LABELS[r.lastOutcome] : 'Not called'}
                  {r.lastContactedAt ? <p className="text-[13px] text-muted">{formatDateTime(r.lastContactedAt)}</p> : null}
                </TableCell>
                <TableCell className="whitespace-nowrap">{r.nextFollowUpOn ? formatDate(r.nextFollowUpOn) : <span className="text-muted">None</span>}</TableCell>
                <TableCell className="whitespace-nowrap">{r.ownerName ?? <span className="text-muted">Nobody</span>}</TableCell>
                <TableCell>
                  <StageSelect applicationId={r.id} stage={r.stage} name={r.name} className="w-52" />
                </TableCell>
                <TableCell className="pr-5">
                  <LogCall applicationId={r.id} name={r.name} phone={r.phone} small />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <div className="mt-3 flex items-center justify-between gap-3 text-sm text-muted">
        <span>
          {list.total} in all{pages > 1 ? `, page ${list.page} of ${pages}` : ''}
        </span>
        <span className="flex gap-2">
          {list.page > 1 ? (
            <Link className={buttonVariants({ variant: 'tertiary', size: 'sm' })} href={`${base}?${toQuery({ ...search, page: String(list.page - 1) })}`}>
              Previous
            </Link>
          ) : null}
          {list.page < pages ? (
            <Link className={buttonVariants({ variant: 'tertiary', size: 'sm' })} href={`${base}?${toQuery({ ...search, page: String(list.page + 1) })}`}>
              Next
            </Link>
          ) : null}
        </span>
      </div>
    </>
  );
}
