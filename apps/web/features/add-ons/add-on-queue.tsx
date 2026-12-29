'use client';
// PRD 4.7: open add-on requests for the people who get quotation reminders (and Admin), on Quotations.
import { DEPARTMENT_LABELS, type AddOnView } from '@opshub/shared';
import { Button, buttonVariants, Card, Input, Label } from '@opshub/ui';
import Link from 'next/link';
import { useState } from 'react';
import { send, useAction } from '@/lib/client';
import { formatDate } from '@/lib/format';
import { AddOnChip } from './add-on-card';

export function AddOnQueue({ requests, canQuote }: { requests: AddOnView[]; canQuote: boolean }) {
  const { run, error, busy } = useAction();
  const [declining, setDeclining] = useState<string | null>(null);
  const [note, setNote] = useState('');
  if (requests.length === 0) return null;

  return (
    <Card id="add-ons" className="mb-4" data-testid="add-on-queue">
      <Label>Add-on requests</Label>
      <p className="mt-1 text-[12px] text-muted">The team asked for more than the client&apos;s package gives. Make a quotation, or mark it not needed.</p>
      <ul className="mt-3 divide-y divide-surface-alt text-[14px]">
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0">
              <p>
                <span className="font-semibold">
                  {r.item} x {r.quantity}
                </span>{' '}
                · {r.clientName} · {DEPARTMENT_LABELS[r.department]}
              </p>
              <p className="text-muted">{r.reason}</p>
              <p className="text-[12px] text-muted">
                Asked by {r.requestedByName ?? 'someone'}, {formatDate(r.createdAt)}
                {r.quoteNumber && r.quotationId ? (
                  <>
                    {' · '}
                    <Link href={`/quotes/${r.quotationId}`} className="text-link">
                      {r.quoteNumber}
                    </Link>
                  </>
                ) : null}
              </p>
              {declining === r.id ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Input aria-label="Why it is not needed" placeholder="Why (optional)" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className="w-64" />
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const ok = await run(() => send('POST', `/add-ons/${r.id}/decline`, note.trim() ? { note: note.trim() } : {}));
                      if (ok) {
                        setDeclining(null);
                        setNote('');
                      }
                    }}
                  >
                    Mark not needed
                  </Button>
                  <Button type="button" variant="tertiary" onClick={() => setDeclining(null)}>
                    Cancel
                  </Button>
                </div>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <AddOnChip status={r.status} />
              {r.status === 'OPEN' && declining !== r.id ? (
                <>
                  {canQuote ? (
                    <Link href={`/quotes/new?addOn=${r.id}`} className={buttonVariants({ size: 'sm' })}>
                      Make quotation
                    </Link>
                  ) : null}
                  <Button type="button" size="sm" variant="tertiary" onClick={() => { setDeclining(r.id); setNote(''); }}>
                    Not needed
                  </Button>
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
    </Card>
  );
}
