// Incentives (PRD 4.10): Accounts and Admin see everyone's and mark them paid out; Pre-Sales see their own.
import { INCENTIVE_STATES, INCENTIVE_STATE_LABELS, type IncentiveState, type IncentivesView, type MeView } from '@opshub/shared';
import { Card, EmptyState, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { IncentiveList } from '@/features/incentives/incentive-parts';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/format';

export default async function IncentivesPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('incentive.read')) return <NoAccess title="Incentives" />;
  const { state } = await searchParams;
  const pick = INCENTIVE_STATES.find((s) => s === state) as IncentiveState | undefined;
  const { rows, totals } = await api<IncentivesView>(`/incentives${pick ? `?state=${pick}` : ''}`);
  const canPay = me.permissions.includes('incentive.pay');
  const tabs: Array<{ key: IncentiveState | ''; label: string }> = [{ key: '', label: 'All' }, ...INCENTIVE_STATES.map((s) => ({ key: s, label: INCENTIVE_STATE_LABELS[s] }))];
  return (
    <>
      <PageHeader
        title="Incentives"
        description={canPay ? 'What the sales team earns on invoices. Ready to pay out once the client has paid.' : 'What you earn on invoices. Ready to pay out once the client has paid.'}
      />
      {totals.length ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="incentive-totals">
          {totals.map((t) => (
            <Card key={`${t.userId}-${t.currency}`}>
              <p className="text-[14px] font-semibold">{t.userName}</p>
              <dl className="mt-1 grid grid-cols-[1fr_auto] gap-1 text-[14px]">
                <dt className="text-muted">Ready to pay out</dt>
                <dd className="text-right font-semibold">{formatMoney(t.ready, t.currency)}</dd>
                <dt className="text-muted">Client has not paid yet</dt>
                <dd className="text-right">{formatMoney(t.expected, t.currency)}</dd>
              </dl>
            </Card>
          ))}
        </div>
      ) : null}
      <nav className="mb-3 flex flex-wrap gap-2 text-[14px]" aria-label="Filter">
        {tabs.map((t) => (
          <Link key={t.key || 'all'} href={t.key ? `/incentives?state=${t.key}` : '/incentives'} className={`rounded-full border px-3 py-1 ${(pick ?? '') === t.key ? 'border-accent font-semibold' : 'border-border text-muted'}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      {rows.length ? <IncentiveList key={pick ?? 'all'} rows={rows} canPay={canPay} /> : <EmptyState title="No incentives here" hint="Asking for an invoice for a sale adds one for the sales person." />}
    </>
  );
}
