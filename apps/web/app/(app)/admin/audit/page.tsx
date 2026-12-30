import type { AuditLogView, MeView, Page } from '@opshub/shared';
import { Card, Chip, PageHeader, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { api } from '@/lib/api';
import { formatDateTime, plural } from '@/lib/format';
import { NoAccess } from '@/components/no-access';

const TONE: Record<string, 'accent' | 'warning' | 'success' | 'neutral' | 'danger'> = {
  VIEW_UNMASKED: 'accent',
  REVEAL_CREDENTIAL: 'danger',
  ROLE_CHANGE: 'warning',
  ACCESS_CHANGE: 'warning',
  SALES_LEVEL_CHANGE: 'warning',
  USER_DEACTIVATED: 'warning',
  USER_CREATED: 'success',
};

/** Plain-English names for the actions the API records (apps/api: audit.record calls). */
const ACTION_LABELS: Record<string, string> = {
  VIEW_UNMASKED: 'Viewed hidden details',
  REVEAL_CREDENTIAL: 'Revealed a credential',
  CREDENTIAL_CREATED: 'Added a credential',
  CREDENTIAL_GRANTED: 'Shared a credential',
  CREDENTIAL_GRANT_REVOKED: 'Removed credential access',
  ROLE_CHANGE: 'Changed role',
  ACCESS_CHANGE: 'Changed extra access',
  SALES_LEVEL_CHANGE: 'Changed sales level',
  INCENTIVE_RATE_CHANGE: 'Changed an incentive rate',
  INCENTIVE_CHANGE: 'Changed an incentive',
  INCENTIVE_PAID_OUT: 'Marked an incentive paid out',
  INCENTIVE_PAY_OUT_UNDONE: 'Took back an incentive pay out',
  PAYMENT_DELETED: 'Removed a client payment',
  EXPENSE_DELETED: 'Deleted an expense',
  BANK_DEBIT_DELETED: 'Deleted a bank debit',
  CLIENT_MERGED: 'Merged two clients',
  USER_CREATED: 'Added a user',
  USER_DEACTIVATED: 'Deactivated a user',
  USER_REACTIVATED: 'Reactivated a user',
  LOGIN: 'Signed in',
  LEAVE_RECORDED: 'Recorded leave',
  LEAVE_CHANGED: 'Changed leave',
  LEAVE_DELETED: 'Deleted leave',
  LEAVE_REQUESTED: 'Requested leave',
  LEAVE_TL_APPROVED: 'Approved leave as Team Leader',
  LEAVE_APPROVED: 'Approved leave',
  LEAVE_REJECTED: 'Rejected leave',
  LEAVE_CANCELLED: 'Cancelled leave',
  HOLIDAY_CHANGED: 'Changed holidays',
  MAILBOX_CONNECTED: 'Connected a mailbox',
  MAILBOX_DISCONNECTED: 'Disconnected a mailbox',
  PACKAGE_CHANGED: 'Changed a package',
  PIPELINE_VERSION_CREATED: 'Changed a pipeline',
  WHATSAPP_IMPORT: 'Imported a WhatsApp chat',
};
const actionLabel = (a: string) => ACTION_LABELS[a] ?? a;

/** Filter buttons, most sensitive first. */
const FILTERS = ['REVEAL_CREDENTIAL', 'VIEW_UNMASKED', 'ROLE_CHANGE', 'USER_CREATED', 'USER_DEACTIVATED', 'LOGIN'];

/** "client.contractValue" -> "contract value", for people reading the log. */
const fieldName = (f: unknown) =>
  String(f)
    .split('.')
    .pop()!
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();

function describe(row: AuditLogView): string {
  const meta = row.meta as Record<string, unknown>;
  if (row.action === 'VIEW_UNMASKED' && Array.isArray(meta.fields)) return `${row.entity}: ${[...new Set(meta.fields.map(fieldName))].join(', ')}`;
  if (row.action === 'ROLE_CHANGE') return `${(meta.from as string[]).join(', ')} to ${(meta.to as string[]).join(', ')}`;
  if (row.action === 'USER_DEACTIVATED') return `${plural(Number(meta.tasksReassigned), 'task')} reassigned, ${plural(Number(meta.grantsRevoked), 'grant')} revoked`;
  if (row.action === 'LOGIN') return `via ${String(meta.method)}`;
  return row.entity;
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ cursor?: string; action?: string }> }) {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('audit.read')) return <NoAccess title="Audit log" />;
  const { cursor, action } = await searchParams;
  const qs = new URLSearchParams({ limit: '50', ...(cursor ? { cursor } : {}), ...(action ? { action } : {}) });
  const data = await api<Page<AuditLogView>>(`/audit-log?${qs}`);

  return (
    <>
      <PageHeader title="Audit log" description="Who saw hidden client details, revealed a password or changed someone’s access, and when." />
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="/admin/audit">
          <Chip tone={action ? 'neutral' : 'accent'}>All</Chip>
        </Link>
        {FILTERS.map((f) => (
          <Link key={f} href={`/admin/audit?action=${f}`}>
            <Chip tone={action === f ? 'accent' : 'neutral'}>{actionLabel(f)}</Chip>
          </Link>
        ))}
      </div>
      <Card className="relative overflow-x-auto p-0">
        <Table className="w-full min-w-[640px] text-left text-[14px]">
          <TableHeader className="border-b border-border text-[12px] text-muted">
            <TableRow>
              <TableHead className="px-4 py-3 font-medium">When</TableHead>
              <TableHead className="px-4 py-3 font-medium">Who</TableHead>
              <TableHead className="px-4 py-3 font-medium">Action</TableHead>
              <TableHead className="px-4 py-3 font-medium">Detail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.items.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(row.at, me.timezone)}</TableCell>
                <TableCell className="px-4 py-3">{row.actorName ?? row.actorId}</TableCell>
                <TableCell className="px-4 py-3">
                  <Chip tone={TONE[row.action] ?? 'neutral'} title={row.action}>
                    {actionLabel(row.action)}
                  </Chip>
                </TableCell>
                <TableCell className="px-4 py-3 text-muted">{describe(row)}</TableCell>
              </TableRow>
            ))}
            {data.items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="px-4 py-6 text-center text-muted">
                  {action ? `No “${actionLabel(action)}” entries yet.` : 'Nothing logged yet.'}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </Card>
      {data.nextCursor ? (
        <div className="mt-4">
          <Link className="text-link" href={`/admin/audit?${new URLSearchParams({ cursor: data.nextCursor, ...(action ? { action } : {}) })}`}>
            Older entries
          </Link>
        </div>
      ) : null}
    </>
  );
}
