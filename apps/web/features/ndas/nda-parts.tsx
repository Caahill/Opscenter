'use client';
// NDA requests: the client's PM or the director asks (client page); the NDA maker uploads the PDF;
// whoever asked approves (it is emailed to the client contact) or sends it back with what to change.
import { NDA_STATUS_LABELS, type NdaStatus, type NdaView } from '@opshub/shared';
import { Button, Card, Chip, Input, Label, NativeSelect, Textarea, useConfirm } from '@opshub/ui';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { send, SendError, useAction } from '@/lib/client';
import { formatDate } from '@/lib/format';

const TONE: Record<NdaStatus, 'warning' | 'accent' | 'success' | 'muted'> = { REQUESTED: 'warning', AWAITING_APPROVAL: 'accent', SENT: 'success', CANCELLED: 'muted' };
export const NdaStatusChip = ({ status }: { status: NdaStatus }) => <Chip tone={TONE[status]}>{NDA_STATUS_LABELS[status]}</Chip>;

/** Client page: this client's NDAs, and Request NDA for the PM or the director. */
export function ClientNdas({ clientId, ndas, contacts, canRequest }: { clientId: string; ndas: NdaView[]; contacts: Array<{ id: string; label: string }>; canRequest: boolean }) {
  const { run, error, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState('');
  // Read on every render: a contact added on this page can be used straight away.
  const contactId = contacts.some((c) => c.id === picked) ? picked : (contacts[0]?.id ?? '');
  const [note, setNote] = useState('');
  return (
    <Card data-testid="client-ndas">
      <div className="flex items-center justify-between gap-2">
        <Label>NDA</Label>
        {canRequest && !open ? (
          <Button variant="tertiary" onClick={() => setOpen(true)} disabled={contacts.length === 0} title={contacts.length === 0 ? 'Add a contact with an email first' : undefined}>
            Request NDA
          </Button>
        ) : null}
      </div>
      <ul className="mt-3 divide-y divide-surface-alt text-[14px]">
        {ndas.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <Link href={`/ndas/${n.id}`} className="text-link">
              {formatDate(n.createdAt)} · to {n.contactLabel ?? 'contact'}
            </Link>
            <NdaStatusChip status={n.status} />
          </li>
        ))}
        {ndas.length === 0 ? <li className="py-2 text-muted">No NDA yet.</li> : null}
      </ul>
      {open ? (
        <form
          className="mt-3 grid gap-2 rounded-lg border border-border p-3"
          aria-label="Request NDA"
          onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            const ok = await run(() => send('POST', `/clients/${clientId}/ndas`, { contactId, ...(note.trim() ? { note } : {}) }));
            if (ok) {
              setOpen(false);
              setNote('');
            }
          }}
        >
          <label className="text-[13px] text-muted">
            Send it to
            <NativeSelect aria-label="Contact" value={contactId} onChange={(e) => setPicked(e.target.value)} required>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </NativeSelect>
          </label>
          <Textarea className="min-h-16" aria-label="Note for the NDA maker" placeholder="Anything the NDA needs (mutual or one-way, term, other party)" value={note} onChange={(e) => setNote(e.target.value)} />
          <p className="text-[13px] text-muted">The NDA maker is told. You approve it before it is emailed to the client.</p>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || !contactId}>
              Request NDA
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
    </Card>
  );
}

async function uploadNda(id: string, file: File) {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`/api/v1/ndas/${id}/file`, { method: 'POST', body: form, credentials: 'same-origin' });
  const body = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  if (!res.ok) throw new SendError(res.status, body?.error?.code ?? 'ERROR', (body?.error?.message ?? `Upload failed (${res.status})`).replace(/^file: /, ''));
  return body;
}

/** NDA page: upload (maker), approve or send back (whoever asked), cancel. */
export function NdaActions({ nda }: { nda: NdaView }) {
  const { run, error, busy } = useAction();
  const [confirm, dialog] = useConfirm();
  const [file, setFile] = useState<File | null>(null);
  const [changes, setChanges] = useState('');
  const can = (a: NdaView['can'][number]) => nda.can.includes(a);
  if (!nda.can.length) return null;
  return (
    <div className="grid gap-4">
      {can('UPLOAD') ? (
        <Card>
          <Label>{nda.status === 'AWAITING_APPROVAL' ? 'Upload a corrected NDA' : 'Upload the NDA'}</Label>
          <p className="mt-1 text-[13px] text-muted">{nda.requestedByName ?? 'The person who asked'} approves it, then it is emailed to the client.</p>
          <form
            className="mt-3 grid gap-2"
            aria-label="Upload NDA"
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              if (!file) return;
              const ok = await run(() => uploadNda(nda.id, file));
              if (ok) setFile(null);
            }}
          >
            <Input type="file" accept="application/pdf,.pdf" aria-label="NDA PDF" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <Button type="submit" disabled={busy || !file}>
              {nda.status === 'AWAITING_APPROVAL' ? 'Replace and ask again' : 'Send for approval'}
            </Button>
          </form>
        </Card>
      ) : null}
      {can('APPROVE') ? (
        <Card>
          <Label>Check the NDA</Label>
          <p className="mt-1 text-[13px] text-muted">Open the PDF. Approve to email it to the client now, or send it back with what to change.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              disabled={busy}
              onClick={async () => {
                const yes = await confirm({ title: 'Approve and email this NDA?', description: `It goes to ${nda.clientName}'s ${nda.contactLabel ?? 'contact'} now. This cannot be undone.`, confirmLabel: 'Approve and send' });
                if (yes) await run(() => send('POST', `/ndas/${nda.id}/approve`));
              }}
            >
              Approve and send
            </Button>
          </div>
          {can('CHANGES') ? (
            <div className="mt-3 grid gap-2">
              <Textarea className="min-h-16" aria-label="What to change" placeholder="What to change" value={changes} onChange={(e) => setChanges(e.target.value)} />
              <Button variant="tertiary" disabled={busy || !changes.trim()} onClick={async () => (await run(() => send('POST', `/ndas/${nda.id}/changes`, { note: changes }))) && setChanges('')}>
                Send back for changes
              </Button>
            </div>
          ) : null}
        </Card>
      ) : null}
      {can('CANCEL') ? (
        <div>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={async () => {
              if (await confirm({ title: 'Cancel this NDA request?', confirmLabel: 'Cancel request' })) await run(() => send('POST', `/ndas/${nda.id}/cancel`));
            }}
          >
            Cancel request
          </Button>
        </div>
      ) : null}
      {error ? <p className="text-[14px] text-error">{error}</p> : null}
      {dialog}
    </div>
  );
}
