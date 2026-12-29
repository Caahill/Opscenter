import type { QuoteView } from '@opshub/shared';
import { QUOTE_UNIT_LABELS } from '@opshub/shared';
import { Card, Field, Label, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { Fragment } from 'react';
import { api } from '@/lib/api';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { QuoteActions, QuoteStatusChip } from '@/features/quotes/quote-parts';

export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = await api<QuoteView>(`/quotes/${id}`);
  // Prices come only to Admin, the client's PM and whoever made it; they also open the PDF.
  const full = q.total !== undefined;
  return (
    <>
      <PageHeader
        title={`${q.number} · ${q.clientName}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <QuoteStatusChip status={q.status} />
            {q.isLead ? <span className="text-muted">Lead</span> : null}
            <Link href="/quotes" className="text-link">
              All quotations
            </Link>
          </span>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-4 lg:col-span-2">
          <Card>
            <div className="flex items-center justify-between gap-2">
              <Label>Services</Label>
              {full ? (
                <a href={`/api/v1/quotes/${q.id}/pdf?inline=1`} target="_blank" rel="noreferrer" className="text-[14px] text-link">
                  Open PDF
                </a>
              ) : null}
            </div>
            <ul className="mt-2 divide-y divide-surface-alt" data-testid="quote-items">
              {q.items.map((i) => (
                <li key={i.id} className="py-3 text-[14px]">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-semibold">{i.name}</span>
                    <span>
                      <span className="text-muted">{QUOTE_UNIT_LABELS[i.unit]}</span>
                      {i.price !== undefined ? <span className="ml-3 font-semibold">{formatMoney(i.price, q.currency)}</span> : null}
                    </span>
                  </div>
                  {i.description ? <p className="mt-1 whitespace-pre-line text-[13px] text-muted">{i.description}</p> : null}
                  {i.timeline.length ? (
                    <p className="mt-1 text-[13px] text-muted">
                      {i.timeline.map((p) => `${p.phase} (${p.weeks} wk)`).join(' · ')}
                    </p>
                  ) : null}
                  {i.scope ? (
                    <details className="mt-1 text-[13px]">
                      <summary className="cursor-pointer text-muted">Scope and terms{i.scope.plan ? `: ${i.scope.plan}` : ''}</summary>
                      <div className="mt-2 grid gap-3">
                        {i.scope.included.length ? (
                          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                            {i.scope.included.map((r, n) => (
                              <Fragment key={n}>
                                <dt>{r.label}</dt>
                                <dd className="text-right text-muted">{r.value || 'Included'}</dd>
                              </Fragment>
                            ))}
                          </dl>
                        ) : null}
                        {[...i.scope.sections, { title: 'What we need from the client', items: i.scope.clientNeeds }, { title: 'Terms', items: i.scope.terms }]
                          .filter((s) => s.items.length)
                          .map((s, n) => (
                            <div key={n}>
                              <p className="font-semibold">{s.title}</p>
                              <ul className="list-disc pl-5 text-muted">
                                {s.items.map((x, k) => (
                                  <li key={k}>{x}</li>
                                ))}
                              </ul>
                            </div>
                          ))}
                      </div>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
            {full ? (
              <dl className="ml-auto mt-2 grid w-72 grid-cols-2 gap-1 text-[14px]" data-testid="quote-totals">
                <dt className="text-muted">Subtotal</dt>
                <dd className="text-right">{formatMoney(q.subtotal, q.currency)}</dd>
                {q.gstPercent ? (
                  <>
                    <dt className="text-muted">GST ({q.gstPercent}%)</dt>
                    <dd className="text-right">{formatMoney(q.tax, q.currency)}</dd>
                  </>
                ) : null}
                <dt className="font-semibold">Total</dt>
                <dd className="text-right font-semibold">{formatMoney(q.total, q.currency)}</dd>
              </dl>
            ) : (
              <p className="mt-2 text-[13px] text-muted">Prices are shown to Admin, the client PM and whoever made this quotation.</p>
            )}
          </Card>
          <Card>
            <Label>Details</Label>
            <dl className="mt-3">
              <Field label="Client">
                <Link href={`/clients/${q.clientId}`} className="text-link">
                  {q.clientName}
                </Link>
              </Field>
              <Field label="Send to">{q.contactLabel ?? 'Not picked yet'}</Field>
              <Field label="Made by">
                {q.createdByName} on {formatDate(q.createdAt)}
              </Field>
              <Field label="Valid until">{formatDate(`${q.validUntil}T12:00:00Z`)}</Field>
              {q.notes ? <Field label="Notes">{q.notes}</Field> : null}
              {q.sentAt ? (
                <Field label="Emailed">
                  {formatDateTime(q.sentAt)}
                  {q.sentByName ? ` by ${q.sentByName}` : ''}
                </Field>
              ) : null}
              {q.repliedAt ? <Field label="Client replied">{formatDateTime(q.repliedAt)}</Field> : null}
              {q.lastReminderAt ? <Field label="Last reminder">{formatDateTime(q.lastReminderAt)}</Field> : null}
              {q.closedAt ? <Field label={q.status === 'WON' ? 'Won' : q.status === 'LOST' ? 'Lost' : 'Cancelled'}>{formatDateTime(q.closedAt)}</Field> : null}
              {q.contractId ? (
                <Field label="Contract">
                  <Link href={`/contracts/${q.contractId}`} className="text-link">
                    {q.contractNumber}
                  </Link>
                </Field>
              ) : null}
              {q.lostReason ? <Field label="Why lost">{q.lostReason}</Field> : null}
            </dl>
            {q.status === 'SENT' || q.status === 'REPLIED' ? (
              <p className="mt-2 text-[13px] text-muted">
                The email is in the client&apos;s thread in the{' '}
                <Link href="/inbox" className="text-link">
                  Inbox
                </Link>
                . A reply from the client marks this quotation replied.
              </p>
            ) : null}
          </Card>
        </div>
        <QuoteActions quote={q} />
      </div>
    </>
  );
}
