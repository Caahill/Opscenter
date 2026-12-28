'use client';
// PRD 4.7: on a project, anyone working on it asks for more than the package gives (e.g. 2 extra blogs
// to push rankings). Sales is alerted and quotes it; the result comes back here and as an alert.
import { ADD_ON_STATUS_LABELS, type AddOnStatus, type AddOnView } from '@opshub/shared';
import { Button, Card, Chip, Input, Label, Textarea } from '@opshub/ui';
import { useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';
import { formatDate } from '@/lib/format';

const TONE: Record<AddOnStatus, 'muted' | 'accent' | 'success' | 'warning'> = { OPEN: 'warning', QUOTED: 'accent', WON: 'success', DECLINED: 'muted' };

export function AddOnChip({ status }: { status: AddOnStatus }) {
  return (
    <Chip tone={TONE[status]} className="px-2 py-0 text-[11px]">
      {ADD_ON_STATUS_LABELS[status]}
    </Chip>
  );
}

export function AddOnCard({ projectId, requests, canAsk, packageName }: { projectId: string; requests: AddOnView[]; canAsk: boolean; packageName: string | null }) {
  const { run, error, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [form, setForm] = useState({ item: '', quantity: '1', reason: '' });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => send('POST', `/projects/${projectId}/add-ons`, { item: form.item, quantity: Number(form.quantity), reason: form.reason }));
    if (ok) {
      setOpen(false);
      setDone(true);
      setForm({ item: '', quantity: '1', reason: '' });
    }
  }

  return (
    <Card id="add-ons">
      <div className="flex items-center justify-between gap-2">
        <Label className="whitespace-nowrap">Add-ons</Label>
        {canAsk && !open ? (
          <Button type="button" variant="tertiary" onClick={() => { setOpen(true); setDone(false); }}>
            Ask for add-on
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-[12px] text-muted">
        Need more than the package{packageName ? ` (${packageName})` : ''} gives? Ask here and Sales makes a quotation for the client.
      </p>
      {done ? <p className="mt-2 text-[14px] text-success" role="status">Sent to Sales. You will get an alert when the client decides.</p> : null}
      {open ? (
        <form onSubmit={submit} className="mt-3 grid gap-2" aria-label="Ask for add-on">
          <div className="grid grid-cols-[1fr_88px] gap-2">
            <label className="grid gap-1 text-[13px] font-semibold">
              What is needed
              <Input required maxLength={80} autoFocus placeholder="e.g. Blogs" value={form.item} onChange={(e) => setForm({ ...form, item: e.target.value })} />
            </label>
            <label className="grid gap-1 text-[13px] font-semibold">
              How many
              <Input required type="number" min={1} max={500} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
            </label>
          </div>
          <label className="grid gap-1 text-[13px] font-semibold">
            Why
            <Textarea required maxLength={500} className="min-h-16" placeholder="e.g. 2 more blogs to push rankings for the main keywords" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              Send to Sales
            </Button>
            <Button type="button" variant="tertiary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {requests.length > 0 ? (
        <ul className="mt-3 space-y-2 text-[14px]">
          {requests.map((r) => (
            <li key={r.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  {r.item} x {r.quantity}
                </span>
                <AddOnChip status={r.status} />
              </div>
              <p className="text-[12px] text-muted">
                {r.requestedByName ?? 'Someone'}, {formatDate(r.createdAt)}
                {r.quoteNumber ? ` · ${r.quoteNumber}` : ''}
                {r.closeNote ? ` · ${r.closeNote}` : ''}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
    </Card>
  );
}
