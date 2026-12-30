// Accounts > Outstanding (PRD 4.11): sent invoices with money still to come, as in the outstanding sheet.
import { DEPARTMENT_LABELS, INVOICE_TYPE_LABELS, OUTSTANDING_REGIONS, type MeView, type OutstandingRegion, type OutstandingView } from '@opshub/shared';
import { Card, Chip, EmptyState, PageHeader, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { AccountsNav } from '@/features/accounts/accounts-nav';
import { api } from '@/lib/api';
import { formatDate, formatMoney, plural } from '@/lib/format';

const REGION_LABELS: Record<OutstandingRegion, string> = { DOMESTIC: 'Domestic', INTERNATIONAL: 'International' };
const monthOf = (iso: string) => new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

export default async function OutstandingPage({ searchParams }: { searchParams: Promise<{ region?: string }> }) {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('accounts.manage')) return <NoAccess title="Accounts" />;
  const { region: raw } = await searchParams;
  const region = OUTSTANDING_REGIONS.find((r) => r === raw) ?? 'DOMESTIC';
  const { rows, totals } = await api<OutstandingView>(`/accounts/outstanding?region=${region}`);
  const n = 'whitespace-nowrap text-right';
  // Stays in view while the wide table scrolls sideways.
  const last = `${n} sticky right-0 border-l border-border bg-canvas font-semibold`;
  return (
    <>
      <PageHeader title="Outstanding" description="Invoices sent to clients that are not fully paid. Outstanding is the total minus what was paid and the TDS. Open one to record a payment." />
      <AccountsNav />
      <nav className="mb-3 flex flex-wrap gap-2 text-[14px]" aria-label="Region">
        {OUTSTANDING_REGIONS.map((r) => (
          <Link key={r} href={`/accounts?region=${r}`} className={`rounded-full border px-3.5 py-1.5 ${r === region ? 'border-primary bg-primary font-semibold text-on-primary' : 'border-border-strong bg-canvas hover:bg-surface'}`}>
            {REGION_LABELS[r]}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState title="Nothing outstanding here" hint="An invoice is listed once it is marked sent, until the client has paid all of it." />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="outstanding-totals">
            {totals.map((t) => (
              <Card key={t.currency}>
                <p className="text-[13px] text-muted">Outstanding on {plural(t.invoices, 'invoice')}</p>
                <p className="mt-1 font-display text-[24px] font-semibold tracking-[-0.03em] tabular-nums">{formatMoney(t.outstanding, t.currency)}</p>
                <p className="mt-1 text-[13px] text-muted">
                  Total {formatMoney(t.total, t.currency)}, paid {formatMoney(t.paid, t.currency)}, TDS {formatMoney(t.tds, t.currency)}
                </p>
              </Card>
            ))}
          </div>
          <Card className="relative overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Sr. no.</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Service</TableHead>
                  <TableHead>Proforma / Tax no.</TableHead>
                  <TableHead>Invoice date</TableHead>
                  <TableHead>Pending month</TableHead>
                  <TableHead className={n}>Taxable amount</TableHead>
                  <TableHead className={n}>GST</TableHead>
                  <TableHead className={n}>Total</TableHead>
                  <TableHead className={n}>Paid</TableHead>
                  <TableHead className={n}>TDS</TableHead>
                  <TableHead>Remark</TableHead>
                  <TableHead className={last}>Outstanding</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => (
                  <TableRow key={r.billingRequestId} data-testid="outstanding-row">
                    <TableCell>{i + 1}</TableCell>
                    <TableCell className="min-w-40">
                      <Link href={`/billing/${r.billingRequestId}`} className="font-semibold hover:text-link">
                        {r.clientName}
                      </Link>
                    </TableCell>
                    <TableCell className="min-w-32">{DEPARTMENT_LABELS[r.department]}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {r.invoiceNo}
                      <span className="block text-[12px] text-muted">{INVOICE_TYPE_LABELS[r.invoiceType ?? 'TAX']}</span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{r.invoicedAt ? formatDate(r.invoicedAt) : ''}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {r.invoicedAt ? monthOf(r.invoicedAt) : ''}
                      <Chip tone={r.daysOpen > 60 ? 'danger' : r.daysOpen > 30 ? 'warning' : 'neutral'} className="ml-2 px-2 py-0 text-[11px]">
                        {plural(r.daysOpen, 'day')}
                      </Chip>
                    </TableCell>
                    <TableCell className={n}>{formatMoney(r.taxable, r.currency)}</TableCell>
                    <TableCell className={n}>{r.gst === null ? <span className="text-muted">Not set</span> : formatMoney(r.gst, r.currency)}</TableCell>
                    <TableCell className={n}>{formatMoney(r.total, r.currency)}</TableCell>
                    <TableCell className={n}>{formatMoney(r.paid, r.currency)}</TableCell>
                    <TableCell className={n}>{formatMoney(r.tds, r.currency)}</TableCell>
                    <TableCell className="min-w-40">{r.remark}</TableCell>
                    <TableCell className={last}>{formatMoney(r.outstanding, r.currency)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </>
  );
}
