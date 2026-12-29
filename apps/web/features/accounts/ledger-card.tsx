'use client';
// Payments on an invoice request (PRD 4.11): total, part payments with TDS, GST and the tracker remark.
import { GST_PERCENT, indiaToday, type BillingRequestDetailView } from '@opshub/shared';
import { Button, Card, FieldLabel, Input, Label, useConfirm } from '@opshub/ui';
import { useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';
import { formatDate, formatMoney } from '@/lib/format';

const paise = (s: string) => Math.round((Number(s) || 0) * 100);
const text = (p: number) => (p / 100).toFixed(2);

export function LedgerCard({ request: r }: { request: BillingRequestDetailView }) {
  const { ledger: l } = r;
  const { run, busy, error } = useAction();
  const [confirm, dialog] = useConfirm();
  const [editing, setEditing] = useState(false);
  const canEdit = r.can.includes('LEDGER');
  const suggested = r.invoiceDetails.market === 'IN' && r.amount !== undefined ? text(Math.round((paise(r.amount) * GST_PERCENT) / 100)) : '0.00';
  const [form, setForm] = useState({ gst: '', remark: '' });
  // Someone who may not see the amount gets none of this.
  if (l.total === undefined || l.outstanding === undefined || r.status === 'CANCELLED') return null;
  if (!canEdit && !l.payments?.length && l.gst === null) return null;
  const line = (label: string, value: string | undefined, strong = false) => (
    <>
      <dt className={strong ? 'font-semibold' : 'text-muted'}>{label}</dt>
      <dd className={`text-right font-mono ${strong ? 'font-semibold' : ''}`}>{formatMoney(value, r.currency)}</dd>
    </>
  );
  return (
    <Card data-testid="ledger">
      <Label>Payments</Label>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-1 text-[14px]">
        {line('Amount before GST', r.amount)}
        {l.gst === null ? (
          <>
            <dt className="text-muted">GST</dt>
            <dd className="text-right text-muted">Not set</dd>
          </>
        ) : (
          line('GST', l.gst)
        )}
        {line('Total', l.total)}
        {line('Paid', l.paid)}
        {line('TDS', l.tds)}
        {line('Outstanding', l.outstanding, true)}
      </dl>
      {l.payments?.length ? (
        <ul className="mt-3 grid gap-2 border-t border-surface-alt pt-3 text-[13px]">
          {l.payments.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-2" data-testid="payment-row">
              <span>
                {formatDate(p.receivedOn)}: {formatMoney(p.amount, r.currency)}
                {paise(p.tds) ? `, TDS ${formatMoney(p.tds, r.currency)}` : ''}
                {p.note ? <span className="block text-muted">{p.note}</span> : null}
                {p.recordedByName ? <span className="block text-muted">Recorded by {p.recordedByName}</span> : null}
              </span>
              {canEdit ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={async () => {
                    const description = r.status === 'PAID' ? 'The request goes back to Invoiced.' : 'It counts as outstanding again.';
                    if (await confirm({ title: 'Remove this payment?', description, confirmLabel: 'Remove' })) void run(() => send('DELETE', `/billing-requests/${r.id}/payments/${p.id}`));
                  }}
                >
                  Remove
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canEdit && r.status === 'INVOICED' ? <PaymentForm key={`${l.outstanding}-${l.gst}`} request={r} suggestedGst={suggested} /> : null}
      {l.remark ? <p className="mt-3 text-[13px] text-muted">Remark: {l.remark}</p> : null}
      {canEdit && !editing ? (
        <Button
          className="mt-3"
          variant="tertiary"
          onClick={() => {
            setForm({ gst: l.gst ?? suggested, remark: l.remark ?? '' });
            setEditing(true);
          }}
        >
          {r.status === 'PAID' ? 'Change remark' : 'GST and remark'}
        </Button>
      ) : null}
      {canEdit && editing ? (
        <form
          className="mt-3 grid gap-2 border-t border-surface-alt pt-3"
          aria-label="GST and remark"
          onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            if (await run(() => send('PATCH', `/billing-requests/${r.id}/ledger`, { remark: form.remark, ...(r.status === 'PAID' ? {} : { gst: form.gst.trim() || null }) }))) setEditing(false);
          }}
        >
          {r.status === 'PAID' ? null : (
            <label className="grid gap-1">
              <FieldLabel>GST amount</FieldLabel>
              <Input aria-label="GST amount" inputMode="decimal" value={form.gst} onChange={(e) => setForm({ ...form, gst: e.target.value })} />
            </label>
          )}
          <label className="grid gap-1">
            <FieldLabel>Remark, for Accounts only</FieldLabel>
            <Input aria-label="Remark" value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <Button type="submit" variant="tertiary" disabled={busy}>
              Save
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
              Back
            </Button>
          </div>
        </form>
      ) : null}
      {error ? (
        <p className="mt-2 text-[14px] text-error" role="alert">
          {error}
        </p>
      ) : null}
      {dialog}
    </Card>
  );
}

function PaymentForm({ request: r, suggestedGst }: { request: BillingRequestDetailView; suggestedGst: string }) {
  const { run, busy, error } = useAction();
  const needsGst = r.ledger.gst === null;
  const [gst, setGst] = useState(needsGst ? suggestedGst : '');
  const [tds, setTds] = useState('');
  /** null: everything left after TDS, until someone types an amount. */
  const [typed, setTyped] = useState<string | null>(null);
  const [receivedOn, setReceivedOn] = useState(indiaToday());
  const [note, setNote] = useState('');
  const due = paise(r.ledger.outstanding!) + (needsGst ? paise(gst) : 0);
  const amount = typed ?? text(Math.max(0, due - paise(tds)));
  return (
    <form
      className="mt-3 grid gap-2 border-t border-surface-alt pt-3"
      aria-label="Record payment"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void run(() => send('POST', `/billing-requests/${r.id}/payments`, { receivedOn, amount, tds: tds.trim() || '0', note, ...(needsGst ? { gst: gst.trim() || '0' } : {}) }));
      }}
    >
      {needsGst ? (
        <label className="grid gap-1">
          <FieldLabel>GST on this invoice</FieldLabel>
          <Input aria-label="GST on this invoice" inputMode="decimal" value={gst} onChange={(e) => setGst(e.target.value)} />
        </label>
      ) : null}
      <label className="grid gap-1">
        <FieldLabel>TDS kept by the client</FieldLabel>
        <Input aria-label="TDS" inputMode="decimal" placeholder="0" value={tds} onChange={(e) => setTds(e.target.value)} />
      </label>
      <label className="grid gap-1">
        <FieldLabel>Amount received</FieldLabel>
        <Input aria-label="Amount received" required inputMode="decimal" value={amount} onChange={(e) => setTyped(e.target.value)} />
      </label>
      <label className="grid gap-1">
        <FieldLabel>Received on</FieldLabel>
        <Input type="date" aria-label="Received on" required max={indiaToday()} value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
      </label>
      <Input aria-label="Payment note" placeholder="Note, e.g. bank reference" value={note} onChange={(e) => setNote(e.target.value)} />
      <Button type="submit" disabled={busy}>
        Record payment
      </Button>
      {error ? (
        <p className="text-[14px] text-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
