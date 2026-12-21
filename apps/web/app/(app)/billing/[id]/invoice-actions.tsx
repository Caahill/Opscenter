'use client';
// Invoice approval (PRD 4.4): Accounts uploads the invoice PDF, the person who asked approves it (it
// is then emailed to the client's billing contact) or sends it back with what to change.
import { INVOICE_TYPE_LABELS, INVOICE_TYPES, type BillingRequestDetailView, type InvoiceType } from '@opshub/shared';
import { Button, Card, Input, Label, NativeSelect, Textarea, useConfirm } from '@opshub/ui';
import { useState, type FormEvent } from 'react';
import { send, SendError, useAction } from '@/lib/client';
import { formatDate } from '@/lib/format';

const today = () => new Date().toISOString().slice(0, 10);

async function uploadInvoice(id: string, invoiceType: InvoiceType, invoiceNo: string, invoicedAt: string, file: File) {
  const form = new FormData();
  form.append('invoiceType', invoiceType);
  form.append('invoiceNo', invoiceNo);
  form.append('invoicedAt', invoicedAt);
  form.append('file', file);
  const res = await fetch(`/api/v1/billing-requests/${id}/invoice`, { method: 'POST', body: form, credentials: 'same-origin' });
  const body = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  if (!res.ok) throw new SendError(res.status, body?.error?.code ?? 'ERROR', (body?.error?.message ?? `Upload failed (${res.status})`).replace(/^file: /, ''));
  return body;
}

/** Accounts: the invoice PDF, while it is Requested or waiting for approval (a corrected one replaces it). */
export function UploadInvoice({ request }: { request: BillingRequestDetailView }) {
  const { run, error, busy } = useAction();
  const [invoiceType, setInvoiceType] = useState<InvoiceType>(request.invoiceType ?? 'TAX');
  const [invoiceNo, setInvoiceNo] = useState(request.invoiceNo ?? '');
  const [invoicedAt, setInvoicedAt] = useState(today());
  const [file, setFile] = useState<File | null>(null);
  const again = request.status === 'AWAITING_APPROVAL';
  return (
    <Card>
      <Label>{again ? 'Upload a corrected invoice' : 'Upload the invoice'}</Label>
      <p className="mt-1 text-[13px] text-muted">
        {again ? `${request.raisedByName ?? 'The person who asked'} has not approved it yet.` : `${request.raisedByName ?? 'The person who asked'} approves it, then it is emailed to the client's billing contact.`}
      </p>
      <form
        className="mt-3 grid gap-2"
        aria-label="Upload invoice"
        onSubmit={async (e: FormEvent) => {
          e.preventDefault();
          if (!file) return;
          const ok = await run(() => uploadInvoice(request.id, invoiceType, invoiceNo, invoicedAt, file));
          if (ok) setFile(null);
        }}
      >
        {request.invoiceType ? (
          <p className="text-[14px]">
            {request.raisedByName ?? 'The person who asked'} asked for a <span className="font-semibold">{INVOICE_TYPE_LABELS[request.invoiceType]}</span>.
          </p>
        ) : (
          <label className="text-[13px] text-muted">
            Invoice type
            <NativeSelect aria-label="Invoice type" value={invoiceType} onChange={(e) => setInvoiceType(e.target.value as InvoiceType)}>
              {INVOICE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {INVOICE_TYPE_LABELS[t]}
                </option>
              ))}
            </NativeSelect>
          </label>
        )}
        <Input aria-label="Invoice number" placeholder="Invoice number" required value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} />
        <label className="text-[13px] text-muted">
          Invoice date
          <Input type="date" value={invoicedAt} onChange={(e) => setInvoicedAt(e.target.value)} />
        </label>
        <label className="text-[13px] text-muted">
          Invoice PDF
          <Input type="file" accept="application/pdf,.pdf" aria-label="Invoice PDF" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <Button type="submit" disabled={busy || !file || !invoiceNo.trim()}>
          {again ? 'Replace and ask again' : 'Send for approval'}
        </Button>
      </form>
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
    </Card>
  );
}

/** The person who asked (or Admin): approve and email it, or send it back to Accounts. */
export function ApproveInvoice({ request }: { request: BillingRequestDetailView }) {
  const { run, error, busy } = useAction();
  const [confirm, dialog] = useConfirm();
  const [note, setNote] = useState('');
  const [back, setBack] = useState(false);
  return (
    <Card className="border-accent/40">
      <Label>Your approval</Label>
      <p className="mt-1 text-[13px] text-muted">
        Check the invoice. When you approve, it is emailed to the client&apos;s billing contact.
      </p>
      <div className="mt-3 grid gap-2">
        <Button
          type="button"
          disabled={busy}
          onClick={async () => {
            const yes = await confirm({ title: 'Approve and email this invoice?', description: `${request.invoiceType ? INVOICE_TYPE_LABELS[request.invoiceType] : 'Invoice'} ${request.invoiceNo ?? ''} goes to ${request.clientName}'s billing contact now. This cannot be undone.`, confirmLabel: 'Approve and send' });
            if (yes) await run(() => send('POST', `/billing-requests/${request.id}/approve`));
          }}
        >
          Approve and send
        </Button>
        {back ? (
          <form
            className="grid gap-2"
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              const ok = await run(() => send('POST', `/billing-requests/${request.id}/changes`, { note }));
              if (ok) {
                setNote('');
                setBack(false);
              }
            }}
          >
            <Textarea className="min-h-16" aria-label="What to change" placeholder="What should Accounts change?" required value={note} onChange={(e) => setNote(e.target.value)} />
            <Button type="submit" variant="tertiary" disabled={busy || !note.trim()}>
              Send back to Accounts
            </Button>
          </form>
        ) : (
          <Button type="button" variant="tertiary" disabled={busy} onClick={() => setBack(true)}>
            Needs changes
          </Button>
        )}
      </div>
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
      {dialog}
    </Card>
  );
}

/** Where the invoice stands: the PDF, who made it, who approved it and when it was emailed. */
export function InvoiceStatus({ request }: { request: BillingRequestDetailView }) {
  if (!request.invoiceFileName) return null;
  return (
    <div className="mt-4 rounded-md border border-border p-3 text-[14px]" data-testid="invoice-status">
      <a href={`/api/v1/billing-requests/${request.id}/invoice`} target="_blank" rel="noreferrer" className="font-semibold text-link">
        {request.invoiceFileName}
      </a>
      <ul className="mt-1 space-y-0.5 text-[13px] text-muted">
        {request.invoiceUploadedAt ? (
          <li>
            Uploaded by {request.invoiceUploadedByName ?? 'Accounts'} on {formatDate(request.invoiceUploadedAt)}
          </li>
        ) : null}
        {request.status === 'AWAITING_APPROVAL' ? <li>Waiting for {request.raisedByName ?? 'the person who asked'} to approve</li> : null}
        {request.approvedAt ? (
          <li>
            Approved by {request.approvedByName ?? 'the person who asked'} on {formatDate(request.approvedAt)}
          </li>
        ) : null}
        {request.sentAt ? <li>Emailed to the client&apos;s billing contact on {formatDate(request.sentAt)}</li> : null}
      </ul>
    </div>
  );
}
