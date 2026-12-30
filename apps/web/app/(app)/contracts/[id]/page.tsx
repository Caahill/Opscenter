import { BILLING_STATUS_LABELS, type ContractView } from '@opshub/shared';
import { Card, Field, Label, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { ContractActions, ContractStatusChip } from '@/features/contracts/contract-parts';
import { api } from '@/lib/api';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';

const day = (d: string) => formatDate(`${d}T12:00:00Z`);

export default async function ContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await api<ContractView>(`/contracts/${id}`);
  // Prices come only to Admin, the client's PM and whoever made the quotation; they also open the PDFs.
  const full = c.total !== undefined;
  return (
    <>
      <PageHeader
        title={`${c.number} · ${c.clientName}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <ContractStatusChip status={c.status} />
            <Link href="/contracts" className="text-link">
              All contracts
            </Link>
          </span>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-4 lg:col-span-2">
          <Card>
            <div className="flex items-center justify-between gap-2">
              <Label>Details</Label>
              {full ? (
                <span className="flex gap-4 text-[14px]">
                  <a href={`/api/v1/contracts/${c.id}/pdf?inline=1`} target="_blank" rel="noreferrer" className="text-link">
                    Open PDF
                  </a>
                  {c.signedAt ? (
                    <a href={`/api/v1/contracts/${c.id}/signed?inline=1`} target="_blank" rel="noreferrer" className="text-link">
                      Open signed PDF
                    </a>
                  ) : null}
                </span>
              ) : null}
            </div>
            <dl className="mt-3">
              <Field label="Client">
                <Link href={`/clients/${c.clientId}`} className="text-link">
                  {c.clientName}
                </Link>
              </Field>
              <Field label="From quotation">
                <Link href={`/quotes/${c.quotationId}`} className="text-link">
                  {c.quotationNumber}
                </Link>
                {c.madeByName ? ` by ${c.madeByName}` : ''}
              </Field>
              <Field label="Services">{c.services.join(', ')}</Field>
              {full ? (
                <Field label="Value">
                  {formatMoney(c.total, c.currency)}
                  {c.gstPercent ? <span className="text-muted"> with GST ({formatMoney(c.subtotal, c.currency)} before GST)</span> : null}
                </Field>
              ) : null}
              <Field label="Send to">{c.contactLabel ?? 'Not picked yet'}</Field>
              <Field label="Starts">{c.startsOn ? day(c.startsOn) : 'When the client signs'}</Field>
              <Field label="Runs for">{c.months ? `${c.months} month${c.months === 1 ? '' : 's'}` : 'No set length'}</Field>
              {c.sentAt ? (
                <Field label="Emailed">
                  {formatDateTime(c.sentAt)}
                  {c.sentByName ? ` by ${c.sentByName}` : ''}
                </Field>
              ) : null}
              {c.signLinkExpiresAt ? <Field label="Signing link">{new Date(c.signLinkExpiresAt) > new Date() ? `Works until ${formatDate(c.signLinkExpiresAt)}` : 'Has run out. Email a new one.'}</Field> : null}
              {c.signedOn ? (
                <Field label="Signed on">
                  {day(c.signedOn)}
                  {c.signedOnline ? ' · online by the client' : ''}
                  {c.signedUploadedByName ? ` · uploaded by ${c.signedUploadedByName}` : ''}
                </Field>
              ) : null}
              {c.cancelledAt ? <Field label="Cancelled">{formatDateTime(c.cancelledAt)}</Field> : null}
              {c.cancelReason ? <Field label="Why cancelled">{c.cancelReason}</Field> : null}
              {c.invoices.length ? (
                <Field label="Invoice requests">
                  <span className="grid gap-1">
                    {c.invoices.map((i) => (
                      <Link key={i.id} href={`/billing/${i.id}`} className="text-link">
                        {BILLING_STATUS_LABELS[i.status]}
                      </Link>
                    ))}
                  </span>
                </Field>
              ) : null}
            </dl>
            {full ? null : <p className="mt-2 text-[13px] text-muted">Prices and the PDF are shown to Admin, the client PM and whoever made the quotation.</p>}
          </Card>
          <Card data-testid="contract-terms">
            <Label>Contract terms</Label>
            <ol className="mt-3 grid gap-3 text-[14px]">
              {c.clauses.map((s, i) => (
                <li key={i}>
                  <p className="font-semibold">
                    {i + 1}. {s.title}
                  </p>
                  <ul className="list-disc pl-5 text-muted">
                    {s.items.map((x, n) => (
                      <li key={n}>{x}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-[13px] text-muted">The PDF also has the scope, prices and terms from the quotation.</p>
          </Card>
        </div>
        <ContractActions key={`${c.status}-${c.ownClauses}`} contract={c} />
      </div>
    </>
  );
}
