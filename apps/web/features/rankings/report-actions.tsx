'use client';
// The other buttons of a ranking report (PRD 6.4, as SERP Console): Compare against, Regenerate, Reject,
// Back to draft and Mark as sent manually.
import type { RankingReportView } from '@opshub/shared';
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Field, Input, NativeSelect, useConfirm } from '@opshub/ui';
import { useState } from 'react';
import { send, upload, useAction } from '@/lib/client';
import { rankDay } from './parts';

/** `save` keeps unsaved edits first; `changed` puts the new text into the editor. */
export function ReportActions({ report, save, changed }: { report: RankingReportView; save: () => Promise<unknown>; changed: (r: RankingReportView) => void }) {
  const { run, busy, error } = useAction();
  const [confirm, dialog] = useConfirm();
  const current = report.compareOptions.find((o) => o.date === report.periodStart)?.id ?? '';

  const compare = async (id: string) => {
    const r = await run(async () => {
      await save();
      return send<RankingReportView>('PATCH', `/rankings/reports/${report.id}`, { compareWith: id });
    });
    if (r) changed(r);
  };
  const regenerate = async () => {
    if (!(await confirm({ title: 'Write the email again?', description: 'The subject and text go back to the template. Your changes to them are lost. Contacts and files stay.', confirmLabel: 'Regenerate' }))) return;
    const r = await run(() => send<RankingReportView>('POST', `/rankings/reports/${report.id}/regenerate`));
    if (r) changed(r);
  };
  const reject = async () => {
    if (!(await confirm({ title: 'Reject this report?', description: 'It cannot be sent until someone takes it back to draft.', confirmLabel: 'Reject', destructive: true }))) return;
    await run(async () => {
      await save();
      return send('POST', `/rankings/reports/${report.id}/reject`);
    });
  };

  return (
    <Card className="grid gap-3">
      {report.compareOptions.length ? (
        <label className="grid gap-1 text-[13px] font-medium">
          Compare against
          <NativeSelect aria-label="Compare against" disabled={busy} value={current} onChange={(e) => e.target.value && compare(e.target.value)}>
            {current ? null : <option value="">{rankDay(report.periodStart)}</option>}
            {report.compareOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {rankDay(o.date)} ({o.label})
              </option>
            ))}
          </NativeSelect>
        </label>
      ) : null}
      <Button variant="outline" disabled={busy} onClick={regenerate}>
        Regenerate email
      </Button>
      <MarkSentButton report={report} />
      <Button variant="danger" disabled={busy} onClick={reject}>
        Reject
      </Button>
      {error ? <p className="text-[13px] text-error">{error}</p> : null}
      {dialog}
    </Card>
  );
}

export function ReopenButton({ id }: { id: string }) {
  const { run, busy, error } = useAction();
  return (
    <>
      <Button disabled={busy} onClick={() => run(() => send('POST', `/rankings/reports/${id}/reopen`))}>
        Back to draft
      </Button>
      {error ? <p className="text-[13px] text-error">{error}</p> : null}
    </>
  );
}

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

function MarkSentButton({ report }: { report: RankingReportView }) {
  const [open, setOpen] = useState(false);
  const [sentOn, setSentOn] = useState(today());
  const [file, setFile] = useState<File | null>(null);
  const { run, busy, error } = useAction();
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Mark as sent manually
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark as sent manually</DialogTitle>
            <DialogDescription>For a report the client already got another way. No email is sent from here.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <Field label="Date the client got it">
              <Input type="date" aria-label="Date the client got it" min={report.checkedOn} max={today()} value={sentOn} onChange={(e) => setSentOn(e.target.value)} />
            </Field>
            <Field label="The file the client got (Excel or PDF)">
              <Input type="file" aria-label="The file the client got" accept=".xlsx,.pdf,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </Field>
            <p className="text-[12px] text-muted">An Excel must hold at least half of this run&apos;s keywords. A PDF is kept as it is, without that check.</p>
            {error ? <p className="text-[13px] text-error">{error.replace(/^(file|sentOn): /, '')}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button
              disabled={busy || !file || !sentOn}
              onClick={async () => {
                if (file && (await run(() => upload(`/rankings/reports/${report.id}/sent-manually`, file, { sentOn })))) setOpen(false);
              }}
            >
              {busy ? 'Saving…' : 'Mark as sent'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
