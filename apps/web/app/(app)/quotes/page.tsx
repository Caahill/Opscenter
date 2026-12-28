// Quotations (PRD 4.6): every quotation the viewer may see, by status.
import { QUOTE_STATUSES, QUOTE_STATUS_LABELS, type AddOnView, type MeView, type QuoteStatus, type QuoteView } from '@opshub/shared';
import { buttonVariants, Card, EmptyState, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { QuoteStatusChip } from '@/features/quotes/quote-parts';
import { AddOnQueue } from '@/features/add-ons/add-on-queue';

export default async function QuotesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('quote.read')) redirect('/');
  const { status } = await searchParams;
  const pick = QUOTE_STATUSES.find((s) => s === status) as QuoteStatus | undefined;
  const rows = await api<QuoteView[]>(`/quotes${pick ? `?status=${pick}` : ''}`);
  const canCreate = me.permissions.includes('quote.create');
  const addOns = me.permissions.includes('addon.handle') ? await api<AddOnView[]>('/add-ons').catch(() => [] as AddOnView[]) : [];
  const tabs: Array<{ key: QuoteStatus | ''; label: string }> = [{ key: '', label: 'All' }, ...QUOTE_STATUSES.map((s) => ({ key: s, label: QUOTE_STATUS_LABELS[s] }))];
  return (
    <>
      <PageHeader
        title="Quotations"
        description="Made from the price list, emailed as a PDF, followed up after 3 days with no reply."
        actions={
          canCreate ? (
            <Link href="/quotes/new" className={buttonVariants()}>
              New quotation
            </Link>
          ) : null
        }
      />
      <AddOnQueue requests={addOns} canQuote={canCreate} />
      <nav className="mb-3 flex flex-wrap gap-2 text-[14px]" aria-label="Filter">
        {tabs.map((t) => (
          <Link key={t.key || 'all'} href={t.key ? `/quotes?status=${t.key}` : '/quotes'} className={`rounded-full border px-3 py-1 ${(pick ?? '') === t.key ? 'border-accent font-semibold' : 'border-border text-muted'}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState title="No quotations" hint={canCreate ? 'Press New quotation to make one for a lead or a client.' : undefined} />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-surface-alt">
            {rows.map((q) => (
              <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[14px]" data-testid="quote-row">
                <div className="min-w-0">
                  <Link href={`/quotes/${q.id}`} className="font-semibold hover:text-link">
                    {q.number} · {q.clientName}
                  </Link>
                  {q.isLead ? <span className="ml-2 text-[12px] text-muted">Lead</span> : null}
                  <p className="text-[13px] text-muted">
                    {q.items.map((i) => i.name).join(', ')} · by {q.createdByName ?? 'someone'}, {formatDate(q.createdAt)}
                    {q.sentAt ? ` · sent ${formatDate(q.sentAt)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {q.total !== undefined ? <span className="font-semibold">{formatMoney(q.total, q.currency)}</span> : null}
                  <QuoteStatusChip status={q.status} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
