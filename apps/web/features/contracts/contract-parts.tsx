'use client';
// Contracts (PRD 4.9): check and edit a draft, email it with a signing link (or upload the signed PDF), then ask for the invoice.
import { CONTRACT_STATUS_LABELS, quoteGaps, type ContractStatus, type ContractView, type QuoteSection } from '@opshub/shared';
import { Button, Card, Chip, Input, Label, NativeSelect, Textarea, useConfirm } from '@opshub/ui';
import Link from 'next/link';
import { useState } from 'react';
import { Gaps, SectionsEditor } from '@/features/quotes/quote-templates';
import { send, upload, useAction } from '@/lib/client';

const TONE: Record<ContractStatus, 'neutral' | 'warning' | 'success' | 'muted'> = { DRAFT: 'neutral', SENT: 'warning', SIGNED: 'success', CANCELLED: 'muted' };
export const ContractStatusChip = ({ status }: { status: ContractStatus }) => <Chip tone={TONE[status]}>{CONTRACT_STATUS_LABELS[status]}</Chip>;

const texts = (s: QuoteSection[]) => s.flatMap((x) => [x.title, ...x.items]);
/** Today in the browser's own calendar, YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString('en-CA');

export function ContractActions({ contract: c }: { contract: ContractView }) {
  const { run, error, busy } = useAction();
  const [confirm, dialog] = useConfirm();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [linkSent, setLinkSent] = useState(false);
  const can = (a: ContractView['can'][number]) => c.can.includes(a);
  if (!c.can.length) return null;
  const gaps = quoteGaps(texts(c.clauses));
  return (
    <div className="grid content-start gap-4">
      {can('EDIT') ? <DraftForm contract={c} /> : null}
      <Card className="grid gap-3">
        <Label>Next step</Label>
        {can('SEND') ? (
          <>
            {gaps.length ? (
              <div>
                <Gaps texts={texts(c.clauses)} />
                <p className="text-[13px] text-muted">Admin fills these in once under Quotation templates, Contract terms. You can also change the terms for this contract only.</p>
              </div>
            ) : null}
            {!c.contactId ? <p className="text-[13px] text-warning">Pick who it goes to first.</p> : null}
            <Button
              disabled={busy || gaps.length > 0 || !c.contactId}
              onClick={async () => {
                if (await confirm({ title: `Email contract ${c.number}?`, description: `The PDF and a private link to sign it online go to ${c.clientName}'s ${c.contactLabel ?? 'contact'} now. Open the PDF first to check it.`, confirmLabel: 'Send contract' }))
                  await run(() => send('POST', `/contracts/${c.id}/send`));
              }}
            >
              Send to client
            </Button>
          </>
        ) : null}
        {can('INVOICE') ? (
          <>
            <p className="text-[13px] text-muted">{c.invoices.length ? 'An invoice is already asked for. You can ask for another one, like the next part payment.' : 'The contract is signed. Ask Accounts for the invoice.'}</p>
            <Button asChild>
              <Link href={`/billing?contract=${c.id}`}>Ask for invoice</Link>
            </Button>
          </>
        ) : null}
        {can('LINK') ? (
          <>
            <p className="text-[13px] text-muted">The client signs with the link in our email. You are told as soon as they do.</p>
            <Button
              variant="tertiary"
              disabled={busy}
              onClick={async () => {
                if (await confirm({ title: `Email a new link for ${c.number}?`, description: `${c.clientName}'s ${c.contactLabel ?? 'contact'} gets a new link to sign online. The old link stops working.`, confirmLabel: 'Email new link' })) {
                  const ok = await run(() => send('POST', `/contracts/${c.id}/link`));
                  if (ok) setLinkSent(true);
                }
              }}
            >
              Email a new signing link
            </Button>
            {linkSent ? (
              <p role="status" className="text-[13px] text-muted">
                New link emailed.
              </p>
            ) : null}
          </>
        ) : null}
        {can('UPLOAD') ? <SignedForm contract={c} /> : null}
        {can('REOPEN') ? (
          <Button
            variant="tertiary"
            disabled={busy}
            onClick={async () => {
              if (await confirm({ title: `Change contract ${c.number}?`, description: 'It goes back to draft so you can correct it and send it again.', confirmLabel: 'Back to draft' })) await run(() => send('POST', `/contracts/${c.id}/reopen`));
            }}
          >
            Change and send again
          </Button>
        ) : null}
        {can('CANCEL') ? (
          cancelling ? (
            <div className="grid gap-2">
              <Textarea className="min-h-14" aria-label="Why it is cancelled" placeholder="Why it is cancelled" value={reason} onChange={(e) => setReason(e.target.value)} />
              <div className="flex gap-2">
                <Button variant="tertiary" disabled={busy || !reason.trim()} onClick={() => void run(() => send('POST', `/contracts/${c.id}/cancel`, { reason }))}>
                  Cancel contract
                </Button>
                <Button variant="ghost" onClick={() => setCancelling(false)}>
                  Back
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setCancelling(true)}>
              Cancel contract
            </Button>
          )
        ) : null}
        {error ? (
          <p className="text-[14px] text-error" role="alert">
            {error}
          </p>
        ) : null}
        {dialog}
      </Card>
    </div>
  );
}

function DraftForm({ contract: c }: { contract: ContractView }) {
  const { run, error, busy } = useAction();
  const [f, setF] = useState({ contactId: c.contactId ?? '', startsOn: c.startsOn ?? '', months: c.months ? String(c.months) : '' });
  const [clauses, setClauses] = useState<QuoteSection[] | null>(null);
  const [saved, setSaved] = useState(false);
  const months = f.months.trim();
  const badMonths = months !== '' && !(/^\d{1,3}$/.test(months) && Number(months) >= 1 && Number(months) <= 120);
  const bad = badMonths || Boolean(clauses?.some((s) => !s.title.trim()));
  const set = (patch: Partial<typeof f>) => {
    setSaved(false);
    setF({ ...f, ...patch });
  };
  return (
    <Card className="grid gap-3">
      <Label>Contract details</Label>
      <label className="text-[13px] text-muted">
        Send it to
        <NativeSelect aria-label="Send it to" value={f.contactId} onChange={(e) => set({ contactId: e.target.value })}>
          <option value="">Pick a contact</option>
          {c.contacts.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="text-[13px] text-muted">
        Start date
        <Input type="date" aria-label="Start date" value={f.startsOn} onChange={(e) => set({ startsOn: e.target.value })} />
        <span className="text-[12px]">Leave empty to start when the client signs.</span>
      </label>
      <label className="text-[13px] text-muted">
        Number of months
        <Input aria-label="Number of months" inputMode="numeric" placeholder="e.g. 12" value={f.months} onChange={(e) => set({ months: e.target.value })} />
        <span className={`text-[12px] ${badMonths ? 'text-error' : ''}`}>{badMonths ? 'Use a number from 1 to 120.' : 'Leave empty when there is no set length.'}</span>
      </label>
      {clauses ? (
        <SectionsEditor
          value={clauses}
          onChange={(x) => {
            setSaved(false);
            setClauses(x);
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="tertiary" onClick={() => setClauses(c.clauses)}>
            Change terms for this contract
          </Button>
          {c.ownClauses ? (
            <Button variant="ghost" disabled={busy} onClick={() => void run(() => send('PATCH', `/contracts/${c.id}`, { clauses: null }))}>
              Use standard terms
            </Button>
          ) : null}
        </div>
      )}
      <div className="flex items-center gap-2">
        <Button
          variant="tertiary"
          disabled={busy || bad}
          onClick={async () => {
            const ok = await run(() =>
              send('PATCH', `/contracts/${c.id}`, { contactId: f.contactId || null, startsOn: f.startsOn || null, months: months ? Number(months) : null, ...(clauses ? { clauses } : {}) }),
            );
            if (ok) {
              setClauses(null);
              setSaved(true);
            }
          }}
        >
          Save details
        </Button>
        {saved ? <span className="text-[13px] text-muted">Saved</span> : null}
      </div>
      {error ? (
        <p className="text-[14px] text-error" role="alert">
          {error}
        </p>
      ) : null}
    </Card>
  );
}

function SignedForm({ contract: c }: { contract: ContractView }) {
  const { run, error, busy } = useAction();
  const [file, setFile] = useState<File | null>(null);
  const [signedOn, setSignedOn] = useState(c.signedOn ?? today);
  const replacing = c.status === 'SIGNED';
  const form = (
    <form
      className="grid gap-2"
      aria-label="Upload signed contract"
      onSubmit={async (e) => {
        e.preventDefault();
        const el = e.currentTarget;
        if (file && (await run(() => upload(`/contracts/${c.id}/signed`, file, { signedOn })))) {
          setFile(null);
          el.reset();
        }
      }}
    >
      <Input type="file" accept="application/pdf,.pdf" aria-label="Signed PDF" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <label className="text-[13px] text-muted">
        Signed on
        <Input type="date" aria-label="Signed on" required max={today()} value={signedOn} onChange={(e) => setSignedOn(e.target.value)} />
      </label>
      <Button type="submit" variant={replacing ? 'tertiary' : undefined} disabled={busy || !file || !signedOn}>
        {replacing ? 'Replace signed PDF' : 'Upload and mark signed'}
      </Button>
      {error ? (
        <p className="text-[14px] text-error" role="alert">
          {error.replace(/^\w+: /, '')}
        </p>
      ) : null}
    </form>
  );
  return (
    <details>
      <summary className="cursor-pointer text-[13px] text-muted">{replacing ? 'Wrong file? Replace the signed PDF' : 'Got a signed PDF back by email? Upload it'}</summary>
      <div className="mt-2">{form}</div>
    </details>
  );
}
