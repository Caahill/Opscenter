'use client';
// The buttons on a ranking run (PRD 6.4), each doing what it does in SERP Console: Start run, Make
// urgent, Cancel run, Rerun failed, Upload verified Excel and Delete run.
import type { RankingReportView } from '@opshub/shared';
import { Button, Card, Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Field, Input, useConfirm } from '@opshub/ui';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { send, SendError, upload, useAction } from '@/lib/client';

export const XLSX_ACCEPT = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const Err = ({ text }: { text: string | null }) => (text ? <p className="text-[13px] text-error" role="alert">{text.replace(/^file: /, '')}</p> : null);
const words = (n: number) => `${n} ${n === 1 ? 'keyword' : 'keywords'}`;

function Reason({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Why is it urgent?">
      <Input aria-label="Why is it urgent?" maxLength={200} value={value} onChange={(e) => onChange(e.target.value)} placeholder="For example: report is due today" />
      <span className="mt-1 block text-[12px] font-normal text-muted">The other team sees this reason, so leave the client&apos;s name out.</span>
    </Field>
  );
}

/** After the upload: nothing is checked until someone presses Start run. */
export function StartRunBar({ id, rows }: { id: string; rows: number }) {
  const [urgent, setUrgent] = useState(false);
  const [reason, setReason] = useState('');
  const { run, busy, error } = useAction();
  return (
    <Card className="grid gap-3" role="group" aria-label="Start this run">
      <p className="font-medium">Check {words(rows)} on Google?</p>
      <label className="flex items-center gap-2 text-[14px]">
        <Checkbox checked={urgent} onCheckedChange={(v) => setUrgent(v === true)} aria-label="Urgent" />
        Urgent, put it at the front of the line
      </label>
      {urgent ? <Reason value={reason} onChange={setReason} /> : null}
      <Err text={error} />
      <div>
        <Button disabled={busy || (urgent && reason.trim().length < 3)} onClick={() => run(() => send('POST', `/rankings/queue/${id}/start`, { urgent, ...(urgent ? { reason } : {}) }))}>
          {busy ? 'Starting…' : urgent ? 'Start as urgent' : 'Start run'}
        </Button>
      </div>
    </Card>
  );
}

export function MakeUrgentButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const { run, busy, error } = useAction();
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Make urgent
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move to the front of the line</DialogTitle>
            <DialogDescription>This run is checked next, before the others that are waiting.</DialogDescription>
          </DialogHeader>
          <Reason value={reason} onChange={setReason} />
          <Err text={error} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={busy || reason.trim().length < 3}
              onClick={async () => {
                if (await run(() => send('POST', `/rankings/queue/${id}/urgent`, { reason }))) setOpen(false);
              }}
            >
              Move to front
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function CancelRunButton({ id, again }: { id: string; again?: boolean }) {
  const { run, busy, error } = useAction();
  const [confirm, dialog] = useConfirm();
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          const description = again ? 'The keywords checked so far keep their ranks.' : 'No more keywords are checked, and the run gets no results.';
          if (await confirm({ title: 'Cancel this run?', description, confirmLabel: 'Cancel run', destructive: true })) await run(() => send('POST', `/rankings/queue/${id}/cancel`));
        }}
      >
        Cancel run
      </Button>
      <Err text={error} />
      {dialog}
    </>
  );
}

export function RerunFailedButton({ id, failed }: { id: string; failed: number }) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  const [confirm, dialog] = useConfirm();
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          if (!(await confirm({ title: `Check ${words(failed)} again?`, description: 'Only the keywords that could not be checked. The finished ones keep their ranks.', confirmLabel: 'Rerun failed' }))) return;
          if (await run(() => send('POST', `/rankings/queue/${id}/rerun-failed`))) router.push(`/rankings/new/${id}`);
        }}
      >
        Rerun failed ({failed})
      </Button>
      <Err text={error} />
      {dialog}
    </>
  );
}

/** `path` is runs/<checkId> for a run with results, queue/<id> for one without. */
export function DeleteRunButton({ path, name, sent, icon }: { path: string; name: string; sent?: boolean; icon?: boolean }) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  const [confirm, dialog] = useConfirm();
  const act = async () => {
    const description = `${name}. This also deletes the report made from this run${sent ? ', even though it was already sent to the client' : ''}. It cannot be undone.`;
    if (!(await confirm({ title: 'Delete run?', description, confirmLabel: 'Delete run', destructive: true }))) return;
    if ((await run(() => send('DELETE', `/rankings/${path}`))) && !icon) router.push('/rankings/runs');
  };
  return (
    <>
      {icon ? (
        <button type="button" disabled={busy} onClick={act} title="Delete run" aria-label={`Delete run: ${name}`} className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-alt hover:text-error">
          <Icon name="trash" size={16} />
        </button>
      ) : (
        <Button size="sm" variant="danger" disabled={busy} onClick={act}>
          Delete run
        </Button>
      )}
      <Err text={error} />
      {dialog}
    </>
  );
}

/** The corrected download, back in: replaces the ranks and opens the report email. */
export function VerifiedUploadButton({ checkId }: { checkId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const { run, busy, error, setError } = useAction();
  const [confirm, dialog] = useConfirm();

  const put = (file: File, resend: boolean) =>
    run(async () => {
      try {
        return await upload<RankingReportView>(`/rankings/runs/${checkId}/verified`, file, { resend: String(resend) });
      } catch (e) {
        if (e instanceof SendError && e.code === 'ALREADY_SENT') return 'ask' as const;
        throw e;
      }
    });

  const pick = async (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    setError(null);
    let r = await put(file, false);
    if (r === 'ask') {
      const yes = await confirm({
        title: 'This report was already sent',
        description: 'The new ranks make a corrected report. When you send it, the client gets another email, with "(Updated)" in the subject.',
        confirmLabel: 'Correct the report',
      });
      if (!yes) return;
      r = await put(file, true);
    }
    if (r && r !== 'ask') router.push(`/rankings/reports/${r.id}`);
  };

  return (
    <>
      <input ref={input} type="file" accept={XLSX_ACCEPT} className="hidden" aria-label="Verified Excel" onChange={(e) => pick(e.target.files?.[0])} />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()} title="Correct the ranks in the downloaded Excel, then upload it here">
        <Icon name="upload" size={15} /> {busy ? 'Uploading…' : 'Upload verified Excel'}
      </Button>
      <Err text={error} />
      {dialog}
    </>
  );
}
