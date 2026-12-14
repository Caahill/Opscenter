'use client';
// The task's right-hand panel, laid out like ClickUp's: comments and client emails in one feed, and
// a box at the bottom with Comment and Email tabs. Emails go to contacts, never typed addresses: the
// API fills in the address when it sends (AGENTS.md rule 6). Replies in a thread land back here.
import type { CommentView, ContactView, MailboxView, SendResultView, ThreadView } from '@opshub/shared';
import { Button, Masked, NativeSelect, Textarea } from '@opshub/ui';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { ReplyBox } from '@/features/inbox/reply-box';
import { formatDateTime } from '@/lib/format';
import { send, sendForm, useAction } from '@/lib/client';

type Item = { kind: 'comment'; at: string; c: CommentView } | { kind: 'email'; at: string; t: ThreadView };

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

function MailIcon() {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full border border-border bg-surface-alt text-muted" aria-hidden>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </svg>
    </span>
  );
}

function EmailItem({ t, timezone, contacts, mailboxes, canEmail }: { t: ThreadView; timezone: string; contacts: ContactView[]; mailboxes: MailboxView[]; canEmail: boolean }) {
  const [open, setOpen] = useState(false);
  const [replying, setReplying] = useState(false);
  const [first, ...replies] = t.messages;
  if (!first) return null;
  const last = t.messages.at(-1)!;
  return (
    <li className="flex gap-3" data-testid="feed-email" aria-label={`Email ${first.subject ?? ''}`}>
      <MailIcon />
      <div className="min-w-0 flex-1">
        <p className="text-[13px]">
          <span className="font-semibold">{first.direction === 'OUTBOUND' ? (first.mailboxLabel ?? first.sender) : first.sender}</span>{' '}
          <span className="text-muted">{formatDateTime(first.sentAt, timezone)}</span>
        </p>
        <p className="mt-0.5 text-[15px] font-semibold">{first.subject || 'No subject'}</p>
        <p className="text-[12px] text-muted">
          {first.direction === 'OUTBOUND' && first.sentByName ? `Sent by ${first.sentByName} · ` : ''}to <Masked value={Array.isArray(first.to) ? first.to.join(', ') : first.to} />
        </p>
        <div className="mt-2 rounded-lg border border-border bg-canvas p-3 text-[14px] leading-relaxed">
          <Masked value={first.body ?? first.snippet} multiline />
        </div>
        {replies.length ? (
          <button type="button" className="mt-2 text-[13px] font-medium text-link" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? 'Hide replies' : `${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`} · last {formatDateTime(last.sentAt, timezone)}
          </button>
        ) : null}
        {open ? (
          <ul className="mt-2 space-y-2 border-l-2 border-border pl-3">
            {replies.map((m) => (
              <li key={m.id} data-testid="feed-reply">
                <p className="text-[13px]">
                  <span className="font-semibold">{m.direction === 'OUTBOUND' ? (m.sentByName ?? m.mailboxLabel ?? m.sender) : m.sender}</span>{' '}
                  <span className="text-muted">{formatDateTime(m.sentAt, timezone)}</span>
                </p>
                <div className="text-[14px] leading-relaxed">
                  <Masked value={m.body ?? m.snippet} multiline />
                </div>
              </li>
            ))}
          </ul>
        ) : null}
        {canEmail ? (
          replying ? (
            <div className="mt-2">
              <ReplyBox thread={t} replyTo={last} contacts={contacts.filter((c) => c.email !== null)} mailboxes={mailboxes} templates={[]} />
              <button type="button" className="mt-1 text-[13px] text-muted hover:text-body" onClick={() => setReplying(false)}>
                Cancel reply
              </button>
            </div>
          ) : (
            <button type="button" className="mt-2 ml-3 text-[13px] font-medium text-muted hover:text-body" onClick={() => setReplying(true)}>
              Reply
            </button>
          )
        ) : null}
      </div>
    </li>
  );
}

function EmailComposer({
  taskId,
  projectId,
  clientId,
  subject: defaultSubject,
  contacts,
  mailboxes,
  onSent,
}: {
  taskId: string;
  projectId: string | null;
  clientId: string;
  subject: string;
  contacts: ContactView[];
  mailboxes: MailboxView[];
  onSent: () => void;
}) {
  const { run, error, busy, setError } = useAction();
  const blank = { mailboxId: mailboxes[0]?.id ?? '', to: [] as string[], cc: [] as string[], subject: defaultSubject, body: '' };
  const [form, setForm] = useState(blank);
  const [showCc, setShowCc] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const reachable = contacts.filter((c) => c.email !== null);
  const byId = new Map(reachable.map((c) => [c.id, c]));
  const suggested = reachable.filter((c) => !form.to.includes(c.id) && !form.cc.includes(c.id));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.to.length) return setError('Add at least one person in To.');
    const ok = await run(() =>
      sendForm<SendResultView>(
        '/inbox/send',
        { channel: 'EMAIL', mode: 'NEW', clientId, projectId, taskId, mailboxId: form.mailboxId || undefined, contactIds: form.to, ccContactIds: form.cc, subject: form.subject.trim(), body: form.body },
        files,
      ),
    );
    if (ok) {
      setForm(blank);
      setFiles([]);
      setShowCc(false);
      onSent();
    }
  }

  const Chip = ({ id, field }: { id: string; field: 'to' | 'cc' }) => {
    const c = byId.get(id);
    if (!c) return null;
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-surface-alt px-2 py-0.5 text-[13px]">
        {c.email && c.email.includes('@') ? c.email : c.label}
        <button type="button" aria-label={`Remove ${c.label}`} className="text-muted hover:text-error" onClick={() => setForm({ ...form, [field]: form[field].filter((x) => x !== id) })}>
          ×
        </button>
      </span>
    );
  };

  return (
    <form onSubmit={submit} aria-label="Email the client" className="grid text-[14px]">
      <div className="flex items-center gap-2 border-b border-border py-2">
        <span className="text-muted">From:</span>
        {mailboxes.length ? (
          <NativeSelect aria-label="From" className="h-8 border-0 bg-transparent px-1 font-medium shadow-none" wrapperClassName="w-auto" value={form.mailboxId} onChange={(e) => setForm({ ...form, mailboxId: e.target.value })}>
            {mailboxes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label || m.address}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <span className="text-muted">No mailbox connected yet. Ask the Admin.</span>
        )}
      </div>
      <div className="flex items-start gap-2 border-b border-border py-2">
        <span className="pt-0.5 text-muted">To:</span>
        <div className="flex min-h-6 flex-1 flex-wrap gap-1">
          {form.to.map((id) => (
            <Chip key={id} id={id} field="to" />
          ))}
        </div>
        {!showCc ? (
          <button type="button" className="text-[13px] text-muted hover:text-body" onClick={() => setShowCc(true)}>
            Cc
          </button>
        ) : null}
      </div>
      {showCc ? (
        <div className="flex items-start gap-2 border-b border-border py-2">
          <span className="pt-0.5 text-muted">Cc:</span>
          <div className="flex min-h-6 flex-1 flex-wrap gap-1">
            {form.cc.map((id) => (
              <Chip key={id} id={id} field="cc" />
            ))}
            {!form.cc.length ? <span className="text-[12px] text-muted">Pick from the suggestions below</span> : null}
          </div>
        </div>
      ) : null}
      <div className="border-b border-border py-2">
        <p className="text-[12px] text-muted">Suggested emails:</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {suggested.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-label={`Add ${c.label}`}
              className="max-w-full truncate rounded-md border border-border px-2 py-0.5 text-[13px] hover:bg-surface-alt"
              onClick={() => setForm(showCc && form.to.length ? { ...form, cc: [...form.cc, c.id] } : { ...form, to: [...form.to, c.id] })}
            >
              {c.email && c.email.includes('@') ? c.email : c.label}
            </button>
          ))}
          {!reachable.length ? <span className="text-[13px] text-muted">This client has no contact with an email address yet. The PM adds them on the client page.</span> : null}
        </div>
      </div>
      <div className="flex items-center gap-2 border-b border-border py-2">
        <label htmlFor="task-email-subject" className="text-muted">
          Subject:
        </label>
        <input id="task-email-subject" className="flex-1 bg-transparent outline-none" required maxLength={250} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
      </div>
      <Textarea aria-label="Message" className="mt-2 min-h-28 border-0 px-0 shadow-none focus-visible:ring-0" placeholder="Write an email" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
      {files.length ? (
        <ul className="mb-2 flex flex-wrap gap-1.5 text-[12px]">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-md bg-surface-alt px-2 py-0.5">
              {f.name}
              <button type="button" aria-label={`Remove ${f.name}`} className="text-muted hover:text-error" onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex items-center gap-2 pt-1">
        <input ref={fileInput} type="file" multiple className="sr-only" aria-label="Attach files" onChange={(e) => setFiles([...files, ...(e.target.files ?? [])])} />
        <button type="button" aria-label="Attach files" className="grid size-8 place-items-center rounded-md text-muted hover:bg-surface-alt hover:text-body" onClick={() => fileInput.current?.click()}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m21.4 11.1-8.5 8.5a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" />
          </svg>
        </button>
        <Button type="submit" className="ml-auto" disabled={busy || !mailboxes.length || !form.subject.trim() || !form.body.trim()}>
          Send email
        </Button>
      </div>
      {error ? <p className="mt-2 text-[13px] text-error">{error}</p> : null}
    </form>
  );
}

export function TaskActivity({
  taskId,
  projectId,
  clientId,
  subject,
  comments,
  threads,
  contacts,
  mailboxes,
  timezone,
  canEmail,
  showEmails,
}: {
  taskId: string;
  projectId: string | null;
  clientId: string | null;
  subject: string;
  comments: CommentView[];
  threads: ThreadView[];
  contacts: ContactView[];
  mailboxes: MailboxView[];
  timezone: string;
  canEmail: boolean;
  showEmails: boolean;
}) {
  const [tab, setTab] = useState<'comment' | 'email'>('comment');
  const [body, setBody] = useState('');
  const { run, error, busy } = useAction();
  const items = useMemo<Item[]>(
    () =>
      [
        ...comments.map((c): Item => ({ kind: 'comment', at: c.createdAt ?? '', c })),
        ...threads.map((t): Item => ({ kind: 'email', at: t.messages[0]?.sentAt ?? '', t })),
      ].sort((a, b) => a.at.localeCompare(b.at)),
    [comments, threads],
  );
  const emailTab = showEmails && canEmail && clientId;

  return (
    <section aria-label="Comments and emails" className="flex flex-col rounded-xl border border-border bg-surface lg:sticky lg:top-4 lg:max-h-[calc(100vh-7rem)]">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-[15px] font-semibold">Comments</h2>
        <span className="text-[12px] text-muted">
          {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
          {showEmails ? ` · ${threads.length} ${threads.length === 1 ? 'email' : 'emails'}` : ''}
        </span>
      </header>
      <ul className="min-h-40 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {items.map((it) =>
          it.kind === 'comment' ? (
            <li key={`c-${it.c.id}`} className="flex gap-3" data-testid="feed-comment">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-semibold text-on-primary" aria-hidden>
                {initials(it.c.authorName ?? '?')}
              </span>
              <div className="min-w-0">
                <p className="text-[13px]">
                  <span className="font-semibold">{it.c.authorName}</span> <span className="text-muted">{it.c.createdAt ? formatDateTime(it.c.createdAt, timezone) : ''}</span>
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-[14px]">{it.c.body}</p>
              </div>
            </li>
          ) : (
            <EmailItem key={`e-${it.t.threadKey}`} t={it.t} timezone={timezone} contacts={contacts} mailboxes={mailboxes} canEmail={canEmail} />
          ),
        )}
        {!items.length ? <li className="text-[14px] text-muted">No comments or emails yet.</li> : null}
      </ul>
      <div className="border-t border-border p-3">
        <div className="rounded-lg border border-border bg-canvas px-3 pb-2">
          <div role="tablist" aria-label="Write" className="flex gap-4 border-b border-border pt-2 text-[13px]">
            <button type="button" role="tab" aria-selected={tab === 'comment'} className={`-mb-px border-b-2 pb-1.5 ${tab === 'comment' ? 'border-primary font-semibold' : 'border-transparent text-muted'}`} onClick={() => setTab('comment')}>
              Comment
            </button>
            {emailTab ? (
              <button type="button" role="tab" aria-selected={tab === 'email'} className={`-mb-px border-b-2 pb-1.5 ${tab === 'email' ? 'border-primary font-semibold' : 'border-transparent text-muted'}`} onClick={() => setTab('email')}>
                Email
              </button>
            ) : null}
          </div>
          {tab === 'email' && emailTab ? (
            <EmailComposer taskId={taskId} projectId={projectId} clientId={clientId} subject={subject} contacts={contacts} mailboxes={mailboxes} onSent={() => setTab('comment')} />
          ) : (
            <form
              aria-label="Comment"
              className="grid"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await run(() => send('POST', `/tasks/${taskId}/comments`, { body }))) setBody('');
              }}
            >
              <Textarea aria-label="Write a comment" className="min-h-20 border-0 px-0 shadow-none focus-visible:ring-0" placeholder="Write a comment" value={body} onChange={(e) => setBody(e.target.value)} required />
              <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={busy || !body.trim()}>
                  Comment
                </Button>
              </div>
              {error ? <p className="text-[13px] text-error">{error}</p> : null}
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
