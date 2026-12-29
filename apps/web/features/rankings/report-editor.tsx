'use client';
// Email draft and Approve & send for a ranking report (PRD 6.4), like SERP Console's. Recipients are
// picked by contact label; the API finds the addresses when it sends (AGENTS.md rule 6).
import type { RankingReportView, ReportVariant } from '@opshub/shared';
import {
  Button,
  Card,
  CardTitle,
  Checkbox,
  Chip,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Textarea,
  useConfirm,
} from '@opshub/ui';
import { useEffect, useState } from 'react';
import { formatDate } from '@/lib/format';
import { send, SendError, useAction } from '@/lib/client';
import { ReopenButton, ReportActions } from './report-actions';
import { ReportAttachments } from './report-attachments';

const TEMPLATES: Array<{ value: ReportVariant; label: string }> = [
  { value: 'REGULAR', label: 'Regular' },
  { value: 'GA', label: 'Google Analytics' },
];

export function ReportEditor({ report }: { report: RankingReportView }) {
  const [variant, setVariant] = useState<ReportVariant>(report.variant);
  const [subject, setSubject] = useState(report.subject);
  const [body, setBody] = useState(report.body);
  const [to, setTo] = useState<string[]>(report.contactIds);
  const [cc, setCc] = useState<string[]>(report.ccContactIds);
  const [confirm, setConfirm] = useState(false);
  const [saved, setSaved] = useState(false);
  const { run, busy, error } = useAction();
  const [sameSubject, setSameSubject] = useState(false);
  const [askTemplate, templateDialog] = useConfirm();
  const sent = report.status !== 'DRAFT';
  const label = (id: string) =>
    report.recipients.find((c) => c.contactId === id)?.label ?? 'Contact';
  const dirty =
    subject !== report.subject ||
    body !== report.body ||
    to.join() !== report.contactIds.join() ||
    cc.join() !== report.ccContactIds.join();

  // Closing or reloading the page with unsaved changes asks first.
  useEffect(() => {
    if (!dirty || sent) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, sent]);

  const fill = (r: RankingReportView) => {
    setVariant(r.variant);
    setSubject(r.subject);
    setBody(r.body);
  };
  const saveText = async () => {
    if (dirty) await send('PATCH', `/rankings/reports/${report.id}`, { subject, body, contactIds: to, ccContactIds: cc });
  };

  const save = () =>
    run(async () => {
      const r = await send<RankingReportView>('PATCH', `/rankings/reports/${report.id}`, {
        subject,
        body,
        contactIds: to,
        ccContactIds: cc,
      });
      setSaved(true);
      return r;
    });

  const template = async (next: ReportVariant) => {
    if (next === variant) return;
    if (!(await askTemplate({ title: 'Change the template?', description: 'The subject and text are written again. Your changes to them are lost.', confirmLabel: 'Change template' }))) return;
    const r = await run(() =>
      send<RankingReportView>('PATCH', `/rankings/reports/${report.id}`, {
        variant: next,
        contactIds: to,
        ccContactIds: cc,
      }),
    );
    if (r) fill(r);
  };

  const approve = async () => {
    const r = await run(async () => {
      await saveText();
      try {
        return await send<RankingReportView>('POST', `/rankings/reports/${report.id}/send`, { sameSubject });
      } catch (e) {
        // The client already got an email with this subject: the button becomes "Send anyway".
        if (e instanceof SendError && e.code === 'SAME_SUBJECT') return 'ask' as const;
        throw e;
      }
    });
    if (r === 'ask') setSameSubject(true);
    else if (r) setConfirm(false);
  };

  const toggle = (list: string[], set: (v: string[]) => void, id: string) => {
    setSaved(false);
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const attached = [
    ...(report.attachRanking ? [report.attachmentName] : []),
    ...report.files.map((f) => f.fileName),
  ];

  if (report.status === 'REJECTED') {
    return (
      <Card className="grid justify-items-start gap-3">
        <p className="flex flex-wrap items-center gap-2 text-[14px]">
          <Chip tone="danger">Rejected</Chip>
          This report does not go to the client.
        </p>
        <p className="text-[14px]">{report.subject}</p>
        <ReopenButton id={report.id} />
      </Card>
    );
  }

  if (sent) {
    return (
      <Card className="grid gap-3">
        <p className="flex flex-wrap items-center gap-2 text-[14px]">
          <Chip tone="success">{report.sentManually ? 'Sent manually' : 'Sent'}</Chip>
          {report.sentAt ? formatDate(report.sentAt) : ''}
          {report.sentByName ? ` by ${report.sentByName}` : ''}
        </p>
        <dl className="grid gap-2 text-[14px] sm:grid-cols-[120px_1fr]">
          <dt className="text-muted">To</dt>
          <dd>{report.contactIds.map(label).join(', ')}</dd>
          {report.ccContactIds.length ? (
            <>
              <dt className="text-muted">Cc</dt>
              <dd>{report.ccContactIds.map(label).join(', ')}</dd>
            </>
          ) : null}
          <dt className="text-muted">Subject</dt>
          <dd>{report.subject}</dd>
        </dl>
        <p className="whitespace-pre-wrap rounded-md bg-surface-alt p-3 text-[14px]">
          {report.body}
        </p>
        <p className="text-[13px] text-muted">
          {report.sentManually
            ? 'Marked as sent by hand. No email went from Ops Hub, so the text above was not sent.'
            : "The email is also in the client's inbox thread, so replies come back to Ops Hub."}
        </p>
        <ReportAttachments report={report} />
      </Card>
    );
  }

  const recipients = (
    title: string,
    list: string[],
    set: (v: string[]) => void,
    other: string[],
  ) => (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-[13px] font-medium">{title}</legend>
      {report.recipients.length === 0 ? (
        <p className="text-[13px] text-muted">
          This client has no contacts yet. Add one on the client page.
        </p>
      ) : null}
      {report.recipients.map((c) => (
        <label
          key={c.contactId}
          className={`flex items-center gap-2 text-[14px] ${!c.hasEmail || other.includes(c.contactId) ? 'text-muted' : ''}`}
        >
          <Checkbox
            checked={list.includes(c.contactId)}
            disabled={!c.hasEmail || other.includes(c.contactId)}
            onCheckedChange={() => toggle(list, set, c.contactId)}
            aria-label={`${title}: ${c.label}`}
          />
          {c.label}
          {!c.hasEmail ? <span className="text-[12px]">(no email)</span> : null}
        </label>
      ))}
    </fieldset>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="grid min-w-0 content-start gap-4">
        {report.sendCount ? (
          <p className="rounded-md bg-surface-alt px-3 py-2 text-[14px]">
            The client already got this report. This is the corrected one, and it has not been sent yet.
          </p>
        ) : null}
        <Card className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Email draft</CardTitle>
            <div
              role="group"
              aria-label="Template"
              className="inline-flex rounded-md border border-border p-0.5"
            >
              {TEMPLATES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  disabled={busy}
                  aria-pressed={variant === t.value}
                  onClick={() => template(t.value)}
                  className={`rounded px-3 py-1 text-[13px] font-medium ${variant === t.value ? 'bg-primary text-on-primary' : 'text-muted hover:text-ink'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <Field label="Subject">
            <Input
              value={subject}
              onChange={(e) => {
                setSaved(false);
                setSubject(e.target.value);
              }}
            />
          </Field>
          <Field label="Body">
            <Textarea
              rows={16}
              value={body}
              onChange={(e) => {
                setSaved(false);
                setBody(e.target.value);
              }}
            />
          </Field>
          {variant === 'GA' ? (
            <p className="text-[13px] text-muted">
              Replace the [bracketed] numbers with the client&apos;s Google Analytics figures before
              sending.
            </p>
          ) : null}
        </Card>
        <ReportAttachments report={report} />
      </div>
      <div className="grid content-start gap-4">
        <Card className="grid gap-4">
          {recipients('To', to, setTo, cc)}
          {recipients('Cc', cc, setCc, to)}
        </Card>
        <div className="grid gap-2">
          <Button variant="outline" disabled={busy || !dirty} onClick={save}>
            {saved && !dirty ? 'Saved' : 'Save draft'}
          </Button>
          <Button
            disabled={busy || to.length === 0 || /\[[a-z ]+\]/i.test(body)}
            onClick={() => {
              setSameSubject(false);
              setConfirm(true);
            }}
          >
            Approve and send
          </Button>
          {to.length === 0 ? (
            <p className="text-[12px] text-muted">Pick at least one contact to send to.</p>
          ) : null}
          {/\[[a-z ]+\]/i.test(body) ? (
            <p className="text-[12px] text-muted">Fill in the [bracketed] parts first.</p>
          ) : null}
          {error && !confirm ? <p className="text-[13px] text-error">{error}</p> : null}
        </div>
        <ReportActions report={report} save={saveText} changed={fill} />
        {templateDialog}
      </div>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Approve and send</DialogTitle>
            <DialogDescription>
              This email goes to the client now. It cannot be unsent.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid gap-2 text-[14px] sm:grid-cols-[110px_1fr]">
            <dt className="text-muted">Send to</dt>
            <dd>{to.map(label).join(', ')}</dd>
            <dt className="text-muted">Cc</dt>
            <dd>{cc.length ? cc.map(label).join(', ') : '-'}</dd>
            <dt className="text-muted">Subject</dt>
            <dd>{subject}</dd>
            <dt className="text-muted">Attached</dt>
            <dd>{attached.length ? attached.join(', ') : 'Nothing'}</dd>
          </dl>
          <p className="max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-surface-alt p-3 text-[13px]">
            {body}
          </p>
          {error ? <p className="text-[13px] text-error">{error}</p> : null}
          {sameSubject ? <p className="text-[13px] text-warning">An email with this subject was already sent to this client. Send it again?</p> : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={approve} disabled={busy}>
              {busy ? 'Sending…' : sameSubject ? 'Send anyway' : 'Send email'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
