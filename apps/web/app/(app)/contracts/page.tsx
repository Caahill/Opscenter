// Contracts (PRD 4.9): made when a quotation is won, sent, signed, then invoiced.
import { CONTRACT_STATUSES, CONTRACT_STATUS_LABELS, type ContractStatus, type ContractView, type MeView } from '@opshub/shared';
import { Card, EmptyState, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ContractStatusChip } from '@/features/contracts/contract-parts';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';

export default async function ContractsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('quote.read')) redirect('/');
  const { status } = await searchParams;
  const pick = CONTRACT_STATUSES.find((s) => s === status) as ContractStatus | undefined;
  const rows = await api<ContractView[]>(`/contracts${pick ? `?status=${pick}` : ''}`);
  const tabs: Array<{ key: ContractStatus | ''; label: string }> = [{ key: '', label: 'All' }, ...CONTRACT_STATUSES.map((s) => ({ key: s, label: CONTRACT_STATUS_LABELS[s] }))];
  return (
    <>
      <PageHeader title="Contracts" description="A won quotation makes a contract. Send it, upload the signed PDF, then ask for the invoice." />
      <nav className="mb-3 flex flex-wrap gap-2 text-[14px]" aria-label="Filter">
        {tabs.map((t) => (
          <Link key={t.key || 'all'} href={t.key ? `/contracts?status=${t.key}` : '/contracts'} className={`rounded-full border px-3 py-1 ${(pick ?? '') === t.key ? 'border-accent font-semibold' : 'border-border text-muted'}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState title="No contracts here" hint="Mark a quotation won and its contract shows here." />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-surface-alt">
            {rows.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[14px]" data-testid="contract-row">
                <div className="min-w-0">
                  <Link href={`/contracts/${c.id}`} className="font-semibold hover:text-link">
                    {c.number} · {c.clientName}
                  </Link>
                  <p className="text-[13px] text-muted">
                    {c.services.join(', ')} · from {c.quotationNumber} · {formatDate(c.createdAt)}
                  </p>
                </div>
                <ContractStatusChip status={c.status} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
