'use client';
// Upload previous ranking (PRD 6.4, like SERP Console's): a client's old ranking report in Excel. The
// newest date column is read and runs started in Ops Hub compare each keyword with it.
import type { RankingBaselineUploadedView, RankingClientView } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, useConfirm } from '@opshub/ui';
import { useRef, useState } from 'react';
import { send, SendError, useAction } from '@/lib/client';
import { formatDate } from '@/lib/format';
import { rankDay, teamLabel } from './parts';

async function uploadBaseline(clientId: string, department: string, file: File) {
  const form = new FormData();
  form.append('department', department);
  form.append('file', file);
  const res = await fetch(`/api/v1/rankings/manage/${clientId}/baseline`, { method: 'POST', body: form, credentials: 'same-origin' });
  const body = (await res.json().catch(() => null)) as (RankingBaselineUploadedView & { error?: { code: string; message: string } }) | null;
  if (!res.ok) throw new SendError(res.status, body?.error?.code ?? 'ERROR', (body?.error?.message ?? `Upload failed (${res.status})`).replace(/^file: /, ''));
  return body as RankingBaselineUploadedView;
}

export function PreviousRankingButton({ row }: { row: RankingClientView }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [done, setDone] = useState<RankingBaselineUploadedView | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { run, busy, error, setError } = useAction();
  const [confirm, dialog] = useConfirm();
  const b = row.baseline;

  const close = (o: boolean) => {
    setOpen(o);
    if (!o) {
      setFile(null);
      setDone(null);
      setError(null);
    }
  };

  return (
    <>
      <Button size="inline" variant="link" onClick={() => setOpen(true)}>
        Previous ranking
      </Button>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Previous ranking</DialogTitle>
            <DialogDescription>
              {row.clientName}, {teamLabel(row.department)}. Upload an old ranking report in Excel: a Keyword column and one column per date. Runs started in Ops Hub
              compare each keyword with the newest date.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 text-[14px]">
            {b ? (
              <div className="rounded-md bg-surface-2 px-3 py-2">
                <p className="font-medium">
                  In use: {rankDay(b.baselineOn)}, {b.keywords} {b.keywords === 1 ? 'keyword' : 'keywords'}
                </p>
                <p className="text-[13px] text-muted">
                  {b.sourceFilename}, uploaded {formatDate(b.uploadedAt)}
                  {b.uploadedByName ? ` by ${b.uploadedByName}` : ''}
                </p>
              </div>
            ) : (
              <p className="text-muted">None uploaded. Runs compare with the client&apos;s first run.</p>
            )}
            <label className="grid cursor-pointer place-items-center gap-1 rounded-xl border border-dashed border-border-strong px-4 py-5 text-center hover:bg-surface-alt">
              <span className="font-medium">{file ? file.name : 'Choose the old report (.xlsx)'}</span>
              <input
                ref={input}
                type="file"
                aria-label="Previous ranking Excel"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setDone(null);
                  setError(null);
                }}
              />
            </label>
            {error ? (
              <p className="text-[13px] text-error" role="alert">
                {error}
              </p>
            ) : null}
            {done ? (
              <p className="text-[13px]" role="status">
                Read {done.client.baseline?.keywords ?? 0} keywords from the column &quot;{done.dateLabel}&quot;
                {done.dates.length > 1 ? ` (newest of ${done.dates.length} dates)` : ''}.
              </p>
            ) : null}
          </div>
          <DialogFooter className="sm:justify-between">
            {b ? (
              <Button
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  if (await confirm({ title: 'Remove this previous ranking?', description: 'New runs compare with the one before it, or with the first run.', confirmLabel: 'Remove', destructive: true })) {
                    await run(() => send('DELETE', `/rankings/manage/${row.clientId}/baseline/${b.id}`));
                  }
                }}
              >
                Remove
              </Button>
            ) : (
              <span />
            )}
            <Button
              variant="primary"
              disabled={busy || !file}
              onClick={async () => {
                if (!file) return;
                const out = await run(() => uploadBaseline(row.clientId, row.department, file));
                if (out) {
                  setDone(out);
                  setFile(null);
                  if (input.current) input.current.value = '';
                }
              }}
            >
              {busy ? 'Uploading…' : 'Upload'}
            </Button>
          </DialogFooter>
          {dialog}
        </DialogContent>
      </Dialog>
    </>
  );
}
