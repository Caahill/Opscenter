import {
  BILLING_REASON_LABELS,
  BILLING_STATUS_LABELS,
  DEPARTMENT_LABELS,
  DURATION_LABELS,
  INVOICE_TYPE_LABELS,
  paymentTermsLabel,
  STATUS_LABELS,
  type BillingRequestDetailView,
  type Duration,
  type MeView,
  type SalesPersonView,
} from '@opshub/shared';
import { Card, Chip, Field, Label, Masked, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { LedgerCard } from '@/features/accounts/ledger-card';
import { RequestIncentive } from '@/features/incentives/incentive-parts';
import { api } from '@/lib/api';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { BillingMessages, OwnerActions, ProcessActions } from './billing-actions';
import { ApproveInvoice, InvoiceStatus, RequestProgress, SendInvoice, UploadInvoice } from './invoice-actions';

export default async function BillingRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, r] = await Promise.all([api<MeView>('/me'), api<BillingRequestDetailView>(`/billing-requests/${id}`)]);
  const people = me.permissions.includes('incentive.manage') ? await api<SalesPersonView[]>('/sales-team') : null;
  const contact = r.billingContact;
  const d = r.invoiceDetails;
  // Admin and the client's PM can fill gaps under Clients; others ask them.
  const canFix = me.roles.some((role) => role === 'ADMIN' || role === 'PM');
  const missing = (
    <span className="text-muted">
      Not filled in
      {canFix ? (
        <>
          {' '}
          <Link href={`/clients/${r.clientId}`} className="text-link">
            Add it
          </Link>
        </>
      ) : null}
    </span>
  );
  const show = (v: string | null | undefined, multiline = false) => (v === undefined ? <Masked value={undefined} /> : v ? <Masked value={v} multiline={multiline} /> : missing);
  const acts = r.can.some((c) => c === 'UPLOAD' || c === 'APPROVE' || c === 'SEND');

  return (
    <>
      <PageHeader
        title={`${r.clientName} · ${DEPARTMENT_LABELS[r.department]}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Chip tone="accent">{BILLING_STATUS_LABELS[r.status]}</Chip>
            <span>{BILLING_REASON_LABELS[r.reason]}</span>
            <span className="font-mono text-[12px] text-muted">raised by {r.raisedByName} on {formatDate(r.createdAt)}</span>
          </span>
        }
        actions={
          <Link href={`/billing?tab=${r.status}`} className="inline-flex min-h-9 items-center rounded-full border border-border-strong bg-canvas px-3.5 text-[14px] font-medium hover:bg-surface">
            Back to billing
          </Link>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card>
            <p className="font-mono text-[26px] font-semibold" data-testid="billing-amount">
              <Masked value={r.amount === undefined ? undefined : formatMoney(r.amount, r.currency)} />
            </p>
            <p className="mt-2 whitespace-pre-wrap text-[15px]">{r.description}</p>
            <dl className="mt-4">
              <Field label="Project">
                {/* Pre-Sales asks for invoices on clients they do not work on, so no link for them. */}
                {me.roles.some((role) => role === 'ADMIN' || role === 'PM' || role === 'ACCOUNTS') ? (
                  <Link href={`/projects/${r.projectId}`} className="text-link">
                    {DEPARTMENT_LABELS[r.department]}
                    {r.packageName ? ` · ${r.packageName}` : ''}
                  </Link>
                ) : (
                  <span>
                    {DEPARTMENT_LABELS[r.department]}
                    {r.packageName ? ` · ${r.packageName}` : ''}
                  </span>
                )}
              </Field>
              <Field label="PM">{r.pmName}</Field>
              <Field label="Asked by">{r.raisedByName}</Field>
              <Field label="Asked for">{INVOICE_TYPE_LABELS[r.invoiceType ?? 'TAX']}</Field>
              {r.invoiceNo ? <Field label={r.invoiceType ? INVOICE_TYPE_LABELS[r.invoiceType] : 'Invoice'}>{r.invoiceNo}{r.invoicedAt ? `, ${formatDate(r.invoicedAt)}` : ''}</Field> : null}
              {r.paidAt ? <Field label="Paid">{formatDate(r.paidAt)}</Field> : null}
              {r.cancelledAt ? <Field label="Cancelled">{formatDate(r.cancelledAt)}{r.cancelReason ? `: ${r.cancelReason}` : ''}</Field> : null}
            </dl>
            <InvoiceStatus request={r} />
          </Card>

          <Card data-testid="invoice-details">
            <Label>Invoice details</Label>
            <p className="mt-1 text-[13px] text-muted">From the client&apos;s record under Clients.</p>
            <dl className="mt-3">
              <Field label="Company name">{d.companyName}</Field>
              <Field label="Owner (client name)">{contact ? <Masked value={contact.name} /> : missing}</Field>
              <Field label="Contact number">{contact ? show(contact.phone) : missing}</Field>
              <Field label="Email">{contact ? show(contact.email) : missing}</Field>
              <Field label="Address">{show(d.billingAddress, true)}</Field>
              <Field label="GST number">{d.market === 'IN' ? show(d.taxId) : d.taxId ? <Masked value={d.taxId} /> : <span className="text-muted">Not needed outside India</span>}</Field>
              <Field label="Amount before GST">
                <Masked value={r.amount === undefined ? undefined : formatMoney(r.amount, r.currency)} />
              </Field>
              <Field label="Package">
                {DEPARTMENT_LABELS[r.department]}
                {d.packageName ? ` · ${d.packageName}` : ''}
              </Field>
              <Field label="Package details">{show(d.packageDetails, true)}</Field>
              <Field label="Duration">{d.duration ? (DURATION_LABELS[d.duration as Duration] ?? d.duration) : missing}</Field>
              <Field label="Payment terms">{d.paymentTerms === undefined ? <Masked value={undefined} /> : d.paymentTerms ? paymentTermsLabel(d.paymentTerms) : missing}</Field>
              <Field label="URL">{d.website ? <span className="font-mono text-[13px]">{d.website}</span> : missing}</Field>
              <Field label="Sales person">{d.salesPersonName ?? missing}</Field>
            </dl>
          </Card>

          <Card>
            <Label>Work billed</Label>
            {r.tasks.length === 0 ? <p className="mt-2 text-[14px] text-muted">No tasks listed ({BILLING_REASON_LABELS[r.reason].toLowerCase()}).</p> : null}
            <ul className="mt-2 space-y-1 text-[14px]">
              {r.tasks.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{t.title}</span>
                  <span className="font-mono text-[12px] text-muted">{STATUS_LABELS[t.statusType]}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <Label>Messages with {me.roles.includes('ACCOUNTS') ? (r.raisedByName ?? 'the PM') : 'Accounts'}</Label>
            <ul className="mt-2 space-y-3">
              {r.messages.map((m) => (
                <li key={m.id} data-testid="billing-message">
                  <p className="text-[13px]">
                    <span className="font-semibold">{m.authorName}</span> <span className="font-mono text-[12px] text-muted">{formatDateTime(m.createdAt, me.timezone)}</span>
                  </p>
                  <p className="whitespace-pre-wrap text-[15px]">{m.body}</p>
                </li>
              ))}
              {r.messages.length === 0 ? <li className="text-[14px] text-muted">No messages yet.</li> : null}
            </ul>
            <BillingMessages requestId={r.id} />
          </Card>
        </div>

        <div className="space-y-4">
          {acts ? null : <RequestProgress request={r} />}
          {r.can.includes('SEND') ? <SendInvoice request={r} /> : null}
          {r.can.includes('APPROVE') ? <ApproveInvoice request={r} /> : null}
          {r.can.includes('UPLOAD') ? <UploadInvoice request={r} /> : null}
          <LedgerCard request={r} />
          {r.can.includes('PROCESS') ? <ProcessActions request={r} /> : null}
          {r.can.includes('EDIT') ? <OwnerActions request={r} /> : null}
          <RequestIncentive requestId={r.id} incentive={r.incentive} people={people} cancelled={r.status === 'CANCELLED'} />
        </div>
      </div>
    </>
  );
}
