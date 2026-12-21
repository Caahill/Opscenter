// Rankings > Client management (PRD 6.4, like SERP Console's): each SEO and Advanced SEO client's
// ranking settings. Clients are added, renamed and removed on the Clients page.
import type { RankingClientView } from '@opshub/shared';
import { Chip, EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed, getMe } from '@/lib/api';
import { rankDay, teamLabel } from '@/features/rankings/parts';
import { PreviousRankingButton } from '@/features/rankings/baseline-upload';
import { EditRankingClient } from '@/features/rankings/client-settings';

const bare = (url: string) => url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');

export default async function RankingClientManagementPage() {
  const rows = await apiIfAllowed<RankingClientView[]>('/rankings/manage');
  if (!rows) return <NoAccess title="Client management" />;
  const me = await getMe();
  const canEdit = me.permissions.includes('rankings.manage');
  const label = (r: RankingClientView, ids: string[]) => ids.map((id) => r.recipients.find((c) => c.contactId === id)?.label ?? 'Contact').join(', ');
  const paused = rows.filter((r) => !r.active).length;

  return (
    <div className="grid gap-4">
      <p className="text-[14px] text-muted">
        {rows.length} {rows.length === 1 ? 'client' : 'clients'}
        {paused ? ` · ${paused} paused` : ''}. Add, rename or remove clients on the{' '}
        <Link href="/clients" className="text-accent hover:underline">
          Clients page
        </Link>
        .
      </p>
      {rows.length === 0 ? (
        <EmptyState title="No SEO clients yet" hint="Clients show here once they have an SEO or Advanced SEO project." />
      ) : (
        <Table aria-label="Client management">
          <TableHeader>
            <TableRow>
              <TableHead>Client</TableHead>
              <TableHead>Team</TableHead>
              <TableHead>Tracking</TableHead>
              <TableHead>Report email</TableHead>
              <TableHead>Runs</TableHead>
              <TableHead>Compared with</TableHead>
              <TableHead>Notes</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Action</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={`${r.clientId}-${r.department}`}>
                <TableCell>
                  <Link href={`/rankings/${r.clientId}`} className="font-medium hover:text-accent hover:underline">
                    {r.clientName}
                  </Link>
                  <span className="block text-[12px] text-muted">{r.website ? bare(r.website) : <span className="text-warning">No website, runs cannot be matched</span>}</span>
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted">{teamLabel(r.department)}</TableCell>
                <TableCell>{r.active ? <Chip tone="success">On</Chip> : <Chip tone="muted">Paused</Chip>}</TableCell>
                <TableCell className="max-w-[240px] text-[13px]">
                  <span className="block">{r.variant === 'GA' ? 'Google Analytics' : 'Regular'}</span>
                  {r.consolidated ? <span className="block text-[12px] text-muted">Consolidated Excel</span> : null}
                  <span className="block text-muted">{r.contactIds.length ? `To ${label(r, r.contactIds)}` : 'No default contacts'}</span>
                  {r.ccContactIds.length ? <span className="block text-muted">Cc {label(r, r.ccContactIds)}</span> : null}
                </TableCell>
                <TableCell className="whitespace-nowrap text-[13px]">
                  {r.runs ? (
                    <Link href={`/rankings/runs?client=${r.clientId}`} className="hover:text-accent hover:underline">
                      {r.runs} · last {rankDay(r.lastRunOn!)}
                    </Link>
                  ) : (
                    <span className="text-muted">None yet</span>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap text-[13px]">
                  {r.baseline ? (
                    <span title={r.baseline.sourceFilename}>
                      Previous ranking {rankDay(r.baseline.baselineOn)}
                      <span className="block text-muted">{r.baseline.keywords} keywords</span>
                    </span>
                  ) : (
                    <span className="text-muted">First run</span>
                  )}
                </TableCell>
                <TableCell className="max-w-[220px] truncate text-[13px] text-muted" title={r.notes ?? undefined}>
                  {r.notes || '-'}
                </TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  {canEdit ? (
                    <span className="inline-flex items-center gap-3">
                      <PreviousRankingButton row={r} />
                      <EditRankingClient row={r} />
                    </span>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
