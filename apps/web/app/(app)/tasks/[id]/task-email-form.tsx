'use client';
// Email a client from a task (like ClickUp's Email tab). Recipients are picked by contact, never by
// raw address: the API fills in the addresses when it sends (AGENTS.md rule 6). The message, and
// every reply to it, stays on this task.
import type { ContactView, MailboxView, SendResultView } from '@opshub/shared';
import { Button, Checkbox, FieldLabel, Input, NativeSelect, Textarea } from '@opshub/ui';
import { useState, type FormEvent } from 'react';
import { sendForm, useAction } from '@/lib/client';

export function TaskEmailForm({
  taskId,
  projectId,
  clientId,
  subject: defaultSubject,
  contacts,
  mailboxes,
  startOpen = false,
}: {
  taskId: string;
  projectId: string | null;
  clientId: string;
  subject: string;
  contacts: ContactView[];
  mailboxes: MailboxView[];
  startOpen?: boolean;
}) {
  const { run, error, busy, setError } = useAction();
  const [open, setOpen] = useState(startOpen);
  const blank = { mailboxId: mailboxes[0]?.id ?? '', to: [] as string[], cc: [] as string[], subject: defaultSubject, body: '' };
  const [form, setForm] = useState(blank);
  const [files, setFiles] = useState<File[]>([]);
  const reachable = contacts.filter((c) => c.email !== null);
  const toggle = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.to.length) return setError('Choose who to send it to.');
    const ok = await run(() =>
      sendForm<SendResultView>(
        '/inbox/send',
        {
          channel: 'EMAIL',
          mode: 'NEW',
          clientId,
          projectId,
          taskId,
          mailboxId: form.mailboxId || undefined,
          contactIds: form.to,
          ccContactIds: form.cc,
          subject: form.subject.trim(),
          body: form.body,
        },
        files,
      ),
    );
    if (ok) {
      setForm(blank);
      setFiles([]);
      setOpen(false);
    }
  }

  if (!open) {
    return (
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        New email
      </Button>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-border bg-canvas p-4" aria-label="Email the client">
      <div className="grid gap-2 sm:grid-cols-[5rem_1fr] sm:items-center">
        <FieldLabel htmlFor="task-email-from">From</FieldLabel>
        {mailboxes.length ? (
          <NativeSelect id="task-email-from" value={form.mailboxId} onChange={(e) => setForm({ ...form, mailboxId: e.target.value })}>
            {mailboxes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label ? `${m.label} (${m.address})` : m.address}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <p className="text-[14px] text-muted">No mailbox is connected yet. Ask the Admin to connect one.</p>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-[5rem_1fr]">
        <span className="text-[14px] font-medium">To</span>
        <div className="flex flex-wrap gap-3">
          {reachable.map((c) => (
            <label key={c.id} className="flex items-center gap-1.5 text-[14px]">
              <Checkbox aria-label={`To ${c.label}`} checked={form.to.includes(c.id)} onCheckedChange={(v) => setForm({ ...form, to: toggle(form.to, c.id, v === true), cc: form.cc.filter((x) => x !== c.id) })} />
              {c.label}
            </label>
          ))}
          {!reachable.length ? <span className="text-[14px] text-muted">This client has no contact with an email address. The PM adds them on the client page.</span> : null}
        </div>
      </div>

      {reachable.length > 1 ? (
        <div className="grid gap-2 sm:grid-cols-[5rem_1fr]">
          <span className="text-[14px] font-medium">Cc</span>
          <div className="flex flex-wrap gap-3">
            {reachable
              .filter((c) => !form.to.includes(c.id))
              .map((c) => (
                <label key={c.id} className="flex items-center gap-1.5 text-[14px]">
                  <Checkbox aria-label={`Cc ${c.label}`} checked={form.cc.includes(c.id)} onCheckedChange={(v) => setForm({ ...form, cc: toggle(form.cc, c.id, v === true) })} />
                  {c.label}
                </label>
              ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-[5rem_1fr] sm:items-center">
        <FieldLabel htmlFor="task-email-subject">Subject</FieldLabel>
        <Input id="task-email-subject" required maxLength={250} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
      </div>
      <Textarea className="min-h-40" aria-label="Message" placeholder="Write your email" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" multiple aria-label="Attach files" className="text-[13px]" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        <span className="ml-auto flex gap-2">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !mailboxes.length || !form.subject.trim() || !form.body.trim()}>
            Send email
          </Button>
        </span>
      </div>
      {error ? <p className="text-[14px] text-error">{error}</p> : null}
    </form>
  );
}
