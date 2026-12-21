// NDAs: the NDA maker's queue (every request), and for the PM or the director the ones they asked for.
import { NDA_STATUSES, NDA_STATUS_LABELS, type MeView, type NdaStatus, type NdaView } from '@opshub/shared';
import { Card, EmptyState, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { NdaStatusChip } from '@/features/ndas/nda-parts';

export default async function NdasPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('nda.read')) redirect('/');
  const { status } = await searchParams;
  const pick = NDA_STATUSES.find((s) => s === status) as NdaStatus | undefined;
  const rows = await api<NdaView[]>(`/ndas${pick ? `?status=${pick}` : ''}`);
  const tabs: Array<{ key: NdaStatus | ''; label: string }> = [{ key: '', label: 'All' }, ...NDA_STATUSES.map((s) => ({ key: s, label: NDA_STATUS_LABELS[s] }))];
  return (
    <>
      <PageHeader title="NDAs" description="NDA requests: made here, approved by whoever asked, then emailed to the client." />
      <nav className="mb-3 flex flex-wrap gap-2 text-[14px]" aria-label="Filter">
        {tabs.map((t) => (
          <Link key={t.key || 'all'} href={t.key ? `/ndas?status=${t.key}` : '/ndas'} className={`rounded-full border px-3 py-1 ${(pick ?? '') === t.key ? 'border-accent font-semibold' : 'border-border text-muted'}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState title="No NDA requests" hint="A PM or the director asks for one from the client page." />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-surface-alt">
            {rows.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[14px]">
                <div>
                  <Link href={`/ndas/${n.id}`} className="font-semibold hover:text-link">
                    {n.clientName}
                  </Link>
                  <p className="text-[13px] text-muted">
                    Asked by {n.requestedByName ?? 'someone'} on {formatDate(n.createdAt)} · to {n.contactLabel ?? 'contact'}
                  </p>
                </div>
                <NdaStatusChip status={n.status} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
