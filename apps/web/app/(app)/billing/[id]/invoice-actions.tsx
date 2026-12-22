'use client';
// Invoice approval (PRD 4.4): Accounts uploads the invoice PDF, the person who asked approves it or
// sends it back with what to change, then Accounts emails it to the client from Gmail and marks it
// sent (22 Dec 2026).
import { DEPARTMENT_LABELS, INVOICE_TYPE_LABELS, INVOICE_TYPES, invoiceEmail, type BillingRequestDetailView, type InvoiceType } from '@opshub/shared';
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
        {again ? `${request.raisedByName ?? 'The person who asked'} has not approved it yet.` : `${request.raisedByName ?? 'The person who asked'} approves it, then you send it to the client.`}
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
      <p className="mt-1 text-[13px] text-muted">Check the invoice. When you approve, Accounts is told to send it to the client.</p>
      <div className="mt-3 grid gap-2">
        <Button
          type="button"
          disabled={busy}
          onClick={async () => {
            const yes = await confirm({ title: 'Approve this invoice?', description: `${request.invoiceType ? INVOICE_TYPE_LABELS[request.invoiceType] : 'Invoice'} ${request.invoiceNo ?? ''} for ${request.clientName}. Accounts is told to send it to the client.`, confirmLabel: 'Approve' });
            if (yes) await run(() => send('POST', `/billing-requests/${request.id}/approve`));
          }}
        >
          Approve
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

/** Accounts, once approved: open the client's thread in Gmail, attach the PDF, paste the email, mark it sent. */
export function SendInvoice({ request }: { request: BillingRequestDetailView }) {
  const { run, error, busy } = useAction();
  const [confirm, dialog] = useConfirm();
  const [copied, setCopied] = useState<'no' | 'yes' | 'manual'>('no');
  const [showEmail, setShowEmail] = useState(false);
  const contact = request.billingContact;
  const email = typeof contact?.email === 'string' && contact.email.includes('@') ? contact.email : null;
  const name = typeof contact?.name === 'string' ? contact.name : null;
  const mail = invoiceEmail({ invoiceType: request.invoiceType ?? 'TAX', invoiceNo: request.invoiceNo, contactName: name, service: DEPARTMENT_LABELS[request.department] });
  // A Gmail search for the client's address opens their thread; the address stays in the page (after #).
  const gmail = email ? `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(email)}` : null;
  return (
    <Card className="border-accent/40">
      <Label>Send it to the client</Label>
      <p className="mt-1 text-[13px] text-muted">
        Approved by {request.approvedByName ?? 'the person who asked'}. Reply on the client&apos;s thread in Gmail with the PDF attached, then mark it sent here.
      </p>
      <ol className="mt-3 grid gap-2 text-[14px]">
        <li>
          {gmail ? (
            <Button asChild className="w-full">
              <a href={gmail} target="_blank" rel="noreferrer">
                1. Open in Gmail
              </a>
            </Button>
          ) : (
            <p className="text-muted">1. No billing contact email on this client. Ask the PM to add one under Clients.</p>
          )}
        </li>
        <li>
          <Button asChild variant="tertiary" className="w-full">
            <a href={`/api/v1/billing-requests/${request.id}/invoice`} download={request.invoiceFileName ?? 'invoice.pdf'}>
              2. Download PDF
            </a>
          </Button>
        </li>
        <li>
          <Button
            type="button"
            variant="tertiary"
            className="w-full"
            onClick={async () => {
              const text = `${mail.subject}\n\n${mail.body}`;
              try {
                await navigator.clipboard.writeText(text);
                setCopied('yes');
              } catch {
                // Some browsers block the clipboard: show the email selected, ready for Ctrl+C.
                setShowEmail(true);
                setCopied('manual');
                setTimeout(() => {
                  const box = document.getElementById(`invoice-email-${request.id}`) as HTMLTextAreaElement | null;
                  box?.focus();
                  box?.select();
                }, 0);
              }
            }}
          >
            {copied === 'yes' ? 'Copied' : '3. Copy email'}
          </Button>
          {copied === 'manual' ? <p className="mt-1 text-[13px] text-muted">Your browser blocked copying. The email is selected below: press Ctrl+C.</p> : null}
        </li>
        <li>
          <Button
            type="button"
            className="w-full"
            disabled={busy}
            onClick={async () => {
              const yes = await confirm({ title: 'Mark this invoice sent?', description: `Only once you have emailed it to ${request.clientName}. ${request.raisedByName ?? 'The person who asked'} is told it went out.`, confirmLabel: 'Mark as sent' });
              if (yes) await run(() => send('POST', `/billing-requests/${request.id}/sent`));
            }}
          >
            4. Mark as sent
          </Button>
        </li>
      </ol>
      <details className="mt-3 text-[13px]" open={showEmail} onToggle={(e) => setShowEmail((e.target as HTMLDetailsElement).open)}>
        <summary className="cursor-pointer text-muted">See the email</summary>
        <textarea
          id={`invoice-email-${request.id}`}
          readOnly
          aria-label="Invoice email"
          onFocus={(e) => e.currentTarget.select()}
          className="mt-2 h-72 w-full rounded-md border border-border bg-canvas p-2 font-sans text-[13px]"
          value={`${mail.subject}\n\n${mail.body}`}
        />
      </details>
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
      {dialog}
    </Card>
  );
}

/** For whoever is waiting on someone else: where the request stands and who acts next. */
export function RequestProgress({ request }: { request: BillingRequestDetailView }) {
  const asker = request.raisedByName ?? 'the person who asked';
  const text: Partial<Record<BillingRequestDetailView['status'], string>> = {
    REQUESTED: `Request sent to Accounts on ${formatDate(request.createdAt)}. You get a notification when the invoice is ready to check.`,
    AWAITING_APPROVAL: `The invoice is ready. Waiting for ${asker} to approve it.`,
    APPROVED: `Approved. Accounts is sending it to the client.`,
    INVOICED: request.sentAt ? `Sent to the client on ${formatDate(request.sentAt)}. Waiting for payment.` : 'Invoiced. Waiting for payment.',
  };
  const line = text[request.status];
  if (!line) return null;
  return (
    <Card data-testid="request-progress">
      <Label>Where it stands</Label>
      <p className="mt-2 text-[14px]">{line}</p>
    </Card>
  );
}

/** Where the invoice stands: the PDF (previewed on the page), who made it, approved it and sent it. */
export function InvoiceStatus({ request }: { request: BillingRequestDetailView }) {
  const [preview, setPreview] = useState(request.status === 'AWAITING_APPROVAL' && request.can.includes('APPROVE'));
  if (!request.invoiceFileName) return null;
  return (
    <div className="mt-4 rounded-md border border-border p-3 text-[14px]" data-testid="invoice-status">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a href={`/api/v1/billing-requests/${request.id}/invoice?inline=1`} target="_blank" rel="noreferrer" className="font-semibold text-link">
          {request.invoiceFileName}
        </a>
        <Button type="button" variant="tertiary" onClick={() => setPreview((v) => !v)}>
          {preview ? 'Hide preview' : 'View invoice'}
        </Button>
      </div>
      {preview ? (
        <iframe title="Invoice preview" src={`/api/v1/billing-requests/${request.id}/invoice?inline=1`} className="mt-3 h-[640px] w-full rounded-md border border-border bg-surface" />
      ) : null}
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
        {request.status === 'APPROVED' ? <li>Waiting for Accounts to send it to the client</li> : null}
        {request.sentAt ? <li>Sent to the client on {formatDate(request.sentAt)}</li> : null}
      </ul>
    </div>
  );
}
