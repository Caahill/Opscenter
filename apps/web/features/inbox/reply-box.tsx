'use client';
// Reply, reply all or forward under a thread (PRD 2.5). Used on the thread page and on a task's Emails.
import type { ContactView, MailboxView, MessageView, SendResultView, ThreadView } from '@opshub/shared';
import { Button, Checkbox, NativeSelect, Textarea } from '@opshub/ui';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { sendForm, SendError, useAction } from '@/lib/client';

type Mode = 'REPLY' | 'REPLY_ALL' | 'FORWARD';

/** Replies go to the sender by role; the server fills in the real address (TechSpec 5.5). */
export function ReplyBox({ thread, replyTo, contacts, mailboxes, templates }: { thread: ThreadView; replyTo: MessageView; contacts: ContactView[]; mailboxes: MailboxView[]; templates: Array<{ name: string; language: string }> }) {
  const router = useRouter();
  const { run, error, busy, setError } = useAction();
  const email = thread.channel === 'EMAIL';
  const [mode, setMode] = useState<Mode>('REPLY');
  const [extra, setExtra] = useState<string[]>([]);
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [mailboxId, setMailboxId] = useState(thread.mailboxId ?? mailboxes[0]?.id ?? '');
  const [template, setTemplate] = useState('');
  const windowOpen = !thread.windowOpenUntil || new Date(thread.windowOpenUntil) > new Date();
  const replyToSender = replyTo.direction === 'INBOUND';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const t = templates.find((x) => `${x.name}:${x.language}` === template);
    const payload = {
      channel: thread.channel,
      mode,
      replyToId: replyTo.id,
      toSender: mode !== 'FORWARD' && replyToSender,
      contactIds: extra,
      mailboxId: email ? mailboxId || undefined : undefined,
      body,
      ...(t ? { template: { name: t.name, language: t.language, params: [] } } : {}),
    };
    const ok = await run(async () => {
      try {
        return await sendForm<SendResultView>('/inbox/send', payload, files);
      } catch (err) {
        if (err instanceof SendError && err.code === 'OUTSIDE_WINDOW') setTemplate(templates[0] ? `${templates[0].name}:${templates[0].language}` : '');
        throw err;
      }
    });
    if (ok) {
      setBody('');
      setFiles([]);
      setExtra([]);
      setError(null);
      router.refresh();
    }
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-border bg-canvas p-4" aria-label="Reply">
      <div className="flex flex-wrap items-center gap-2">
        {(email ? (['REPLY', 'REPLY_ALL', 'FORWARD'] as Mode[]) : (['REPLY'] as Mode[])).map((m) => (
          <Button key={m} type="button" variant={mode === m ? 'default' : 'secondary'} size="sm" onClick={() => setMode(m)} aria-pressed={mode === m} className="rounded-full">
            {m === 'REPLY' ? 'Reply' : m === 'REPLY_ALL' ? 'Reply all' : 'Forward'}
          </Button>
        ))}
        {email && mailboxes.length > 1 ? (
          <NativeSelect className="py-1 text-[13px]" wrapperClassName="ml-auto w-auto" aria-label="Send from" value={mailboxId} onChange={(e) => setMailboxId(e.target.value)}>
            {mailboxes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label || m.address}
              </option>
            ))}
          </NativeSelect>
        ) : null}
      </div>
      <p className="mt-2 text-[13px] text-muted">
        To: {mode !== 'FORWARD' && replyToSender ? replyTo.sender : 'choose below'}
        {extra.length ? ` + ${extra.length} more` : ''}
      </p>
      {contacts.length ? (
        <div className="mt-1 flex flex-wrap gap-2">
          {contacts.map((c) => (
            <label key={c.id} className="flex items-center gap-1 text-[13px]">
              <Checkbox checked={extra.includes(c.id)} onCheckedChange={(v) => setExtra(v === true ? [...extra, c.id] : extra.filter((x) => x !== c.id))} />
              {c.label}
            </label>
          ))}
        </div>
      ) : null}
      {!email && !windowOpen ? (
        <NativeSelect className="mt-2" aria-label="Template" value={template} onChange={(e) => setTemplate(e.target.value)}>
          <option value="">Approved template (required outside 24 hours)</option>
          {templates.map((t) => (
            <option key={`${t.name}:${t.language}`} value={`${t.name}:${t.language}`}>
              {t.name} ({t.language})
            </option>
          ))}
        </NativeSelect>
      ) : null}
      <Textarea className="mt-2 min-h-28" aria-label="Message" placeholder={email ? 'Write your reply' : 'WhatsApp message'} value={body} onChange={(e) => setBody(e.target.value)} />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {email ? <input type="file" multiple aria-label="Attach files" className="text-[13px]" onChange={(e) => setFiles([...(e.target.files ?? [])])} /> : null}
        <Button type="submit" disabled={busy || (!body.trim() && !template)} className="ml-auto">
          Send
        </Button>
      </div>
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
    </form>
  );
}
