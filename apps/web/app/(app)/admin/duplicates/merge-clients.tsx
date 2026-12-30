'use client';
// Pick the client to keep and the one to merge into it, check what moves, then merge.
import { CLIENT_STATUS_LABELS, type ClientMergeView, type ClientView, type DuplicateGroupView, type MergeClientView } from '@opshub/shared';
import { Button, Card, Chip, EmptyState, FieldLabel, Label, SearchSelect, useConfirm } from '@opshub/ui';
import Link from 'next/link';
import { useState } from 'react';
import { send, useAction } from '@/lib/client';
import { plural } from '@/lib/format';

const about = (c: MergeClientView) =>
  [c.website && c.website !== c.companyName ? c.website : null, CLIENT_STATUS_LABELS[c.status], plural(c.projects, 'project'), plural(c.contacts, 'contact'), plural(c.messages, 'message'), `PM: ${c.pmName}`].filter(Boolean).join(' · ');

export function MergeClients({ groups, clients }: { groups: DuplicateGroupView[]; clients: ClientView[] }) {
  const [keepId, setKeepId] = useState('');
  const [removeId, setRemoveId] = useState('');
  const [preview, setPreview] = useState<ClientMergeView | null>(null);
  const [done, setDone] = useState<ClientMergeView | null>(null);
  const { run, error, busy } = useAction();
  const [confirm, confirmDialog] = useConfirm();
  const options = clients.map((c) => ({ value: c.id, label: c.companyName ?? 'Client', hint: c.website && c.website !== c.companyName ? c.website : undefined }));

  const check = async (keep: string, remove: string) => {
    setKeepId(keep);
    setRemoveId(remove);
    setDone(null);
    setPreview((await run(() => send<ClientMergeView>('POST', '/admin/client-duplicates/preview', { keepId: keep, removeId: remove }))) ?? null);
  };
  const merge = async () => {
    if (!preview) return;
    const { keep, remove } = preview;
    if (!(await confirm({ title: `Merge ${remove.companyName} into ${keep.companyName}?`, description: `Everything moves to ${keep.companyName} and the ${remove.companyName} record is deleted. This cannot be undone.`, confirmLabel: 'Merge' }))) return;
    const out = await run(() => send<ClientMergeView>('POST', '/admin/client-duplicates/merge', { keepId: keep.id, removeId: remove.id }));
    if (!out) return;
    setDone(out);
    setPreview(null);
    setKeepId('');
    setRemoveId('');
  };
  const pick = (set: (id: string) => void) => (id: string) => {
    set(id);
    setPreview(null);
    setDone(null);
  };

  return (
    <>
      <Card className="grid gap-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1">
            <FieldLabel htmlFor="keep-client">Client to keep</FieldLabel>
            <SearchSelect id="keep-client" aria-label="Client to keep" options={options.filter((o) => o.value !== removeId)} value={keepId} onChange={pick(setKeepId)} placeholder="Search clients" />
          </div>
          <div className="grid gap-1">
            <FieldLabel htmlFor="remove-client">Duplicate to merge into it</FieldLabel>
            <SearchSelect id="remove-client" aria-label="Duplicate to merge into it" options={options.filter((o) => o.value !== keepId)} value={removeId} onChange={pick(setRemoveId)} placeholder="Search clients" />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!keepId || !removeId || busy} onClick={() => check(keepId, removeId)}>
            Check what moves
          </Button>
          {preview ? (
            <Button variant="outline" disabled={busy} onClick={() => check(removeId, keepId)}>
              Swap
            </Button>
          ) : null}
        </div>
        {error ? <p className="text-[14px] text-error">{error}</p> : null}
        {done ? (
          <p className="text-[14px]" data-testid="merge-done">
            {done.remove.companyName} was merged into{' '}
            <Link href={`/clients/${done.keep.id}`} className="font-medium text-link hover:underline">
              {done.keep.companyName}
            </Link>
            .
          </p>
        ) : null}
        {preview ? (
          <div className="grid gap-2 rounded-md border border-border p-3 text-[14px]" data-testid="merge-preview">
            <p>
              <span className="font-medium">Keep:</span> {preview.keep.companyName} <span className="text-muted">({about(preview.keep)})</span>
            </p>
            <p>
              <span className="font-medium">Merge and delete:</span> {preview.remove.companyName} <span className="text-muted">({about(preview.remove)})</span>
            </p>
            <p>
              <span className="font-medium">Moves:</span> {preview.moves.length ? preview.moves.map((m) => `${m.what} ${m.count}`).join(', ') : 'nothing, the duplicate is empty'}
            </p>
            {preview.filled.length ? (
              <p>
                <span className="font-medium">Filled in on the client you keep:</span> {preview.filled.join(', ')}
              </p>
            ) : null}
            {preview.warnings.map((w) => (
              <p key={w} className="text-warning-ink">
                {w}
              </p>
            ))}
            <div>
              <Button disabled={busy} onClick={merge}>
                Merge
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <Card className="grid gap-3 p-4">
        <div className="flex items-center justify-between">
          <Label>Look like the same client</Label>
          <Chip>{groups.length}</Chip>
        </div>
        {groups.length ? (
          <ul className="grid gap-3">
            {groups.map(({ clients: [first, ...rest] }) => (
              <li key={first!.id} className="grid gap-2 rounded-md border border-border p-3 text-[14px]" data-testid="duplicate-group">
                <div>
                  <p className="font-medium">{first!.companyName}</p>
                  <p className="text-[13px] text-muted">{about(first!)}</p>
                </div>
                {rest.map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p>{c.companyName}</p>
                      <p className="text-[13px] text-muted">{about(c)}</p>
                    </div>
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => (window.scrollTo({ top: 0, behavior: 'smooth' }), check(first!.id, c.id))}>
                      Check
                    </Button>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No likely duplicates" hint="Clients are compared by website and name. You can still pick any two above." />
        )}
      </Card>
      {confirmDialog}
    </>
  );
}
