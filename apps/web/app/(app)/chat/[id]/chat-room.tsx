'use client';
// One channel: history, live messages and the composer. Mentions are typed as @name or #record and
// sent as tokens; the API re-labels every token for each reader (PRD 5.2).
import { mentionToken, MENTION_TOKEN, type ChatHistoryView, type ChatMessageView, type MentionOptionView } from '@opshub/shared';
import { Avatar, Button } from '@opshub/ui';
import Link from 'next/link';
import { Icon } from '@/components/icons';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { getJson, send } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { useRealtime } from '@/lib/realtime';
import { chatTitle } from '@/features/chat-names';
import { ChatHello } from '../chat-hello';

/** Group events are stored as "_text_" (see chat.service announce). */
const isEvent = (body: string) => /^_[^_\n]+_$/.test(body);

const dayKey = (iso: string, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(iso));
const timeOf = (iso: string, timeZone: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(new Date(iso));

/** "Today", "Yesterday" or "Mon 23 Nov 2026", for the line between days. */
function dayLabel(iso: string, timeZone: string): string {
  const key = dayKey(iso, timeZone);
  const today = dayKey(new Date().toISOString(), timeZone);
  const yesterday = dayKey(new Date(Date.now() - 86_400_000).toISOString(), timeZone);
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone }).format(new Date(iso));
}

/** Message text with its mention tokens as links (or "no access" where the reader has none). */

/** Ready-made first messages for an empty chat (screen review). They only fill the box; nothing is sent. */
const QUICK = ['Hi team!', "Today's update: ", 'I have a question: '];
export function MessageBody({ m, mine = false }: { m: ChatMessageView; mine?: boolean }) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of m.body.matchAll(new RegExp(MENTION_TOKEN.source, 'g'))) {
    const [token, sigil, label, type, id] = match as unknown as [string, string, string, string, string];
    parts.push(m.body.slice(at, match.index));
    const mention = m.mentions.find((x) => x.type === type && x.id === id);
    if (!mention?.label) {
      parts.push(
        <span key={match.index} className={`rounded px-1 ${mine ? 'bg-white/15 text-on-primary/80' : 'bg-canvas text-muted'}`} title="You cannot open this record">
          {sigil}no access
        </span>,
      );
    } else if (mention.href) {
      parts.push(
        <Link key={match.index} href={mention.href} className={`font-semibold underline-offset-2 hover:underline ${mine ? 'text-on-primary underline' : 'text-link'}`}>
          {sigil}
          {label}
        </Link>,
      );
    } else {
      parts.push(
        <span key={match.index} className="font-semibold">
          {sigil}
          {label}
        </span>,
      );
    }
    at = match.index + token.length;
  }
  parts.push(m.body.slice(at));
  if (!m.body.trim()) return null;
  return <p className="whitespace-pre-wrap break-words text-[15px]">{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</p>;
}

const fileSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Files sent with a message: always downloads (members only; the API checks). */
function Files({ m, mine }: { m: ChatMessageView; mine: boolean }) {
  if (!m.attachments?.length) return null;
  return (
    <ul className={`grid gap-1.5 ${m.body.trim() ? 'mt-2' : ''}`}>
      {m.attachments.map((a) => (
        <li key={a.id}>
          <a
            href={`/api/v1/chat/attachments/${a.id}`}
            download={a.fileName}
            className={`flex max-w-72 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm ${mine ? 'bg-white/10 hover:bg-white/15' : 'border border-border bg-canvas hover:bg-surface'}`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
              <path d="M14 3v5h5" />
            </svg>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{a.fileName}</span>
              <span className={`block text-[11px] ${mine ? 'text-on-primary/60' : 'text-muted'}`}>{fileSize(a.size)} · Download</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The @word or #word being typed at the cursor, if any. */
function typing(text: string, cursor: number): { sigil: '@' | '#'; query: string; start: number } | null {
  const m = /(^|\s)([@#])([^\s@#]{1,40})$/.exec(text.slice(0, cursor));
  return m ? { sigil: m[2] as '@' | '#', query: m[3]!, start: cursor - m[3]!.length - 1 } : null;
}

/** Who reads what you post here, for a chat with no messages yet. */
const WHO_SEES: Record<ChatHistoryView['channel']['kind'], (title: string) => string> = {
  PROJECT: (t) => `Everyone working on ${t} can see what you post here.`,
  TEAM: (t) => `Everyone in ${t} can see what you post here.`,
  GROUP: (t) => `Everyone in ${t} can see what you post here.`,
  DIRECT: (t) => `Only you and ${t} can see what you post here.`,
};

export function ChatRoom({ initial, meId, timezone }: { initial: ChatHistoryView; meId: string; timezone: string }) {
  const router = useRouter();
  const channelId = initial.channel.id;
  const { title } = chatTitle(initial.channel);
  const [messages, setMessages] = useState(initial.messages);
  const [nextBefore, setNextBefore] = useState(initial.nextBefore);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<Array<{ shown: string; token: string }>>([]);
  const [file, setFile] = useState<File | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [options, setOptions] = useState<MentionOptionView[]>([]);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  const markRead = () => send('POST', `/chat/channels/${channelId}/read`).then(() => router.refresh(), () => null);
  useEffect(() => {
    void markRead();
    end.current?.scrollIntoView({ block: 'end' });
  }, [channelId]);

  useRealtime('chat.message_new', (payload) => {
    const m = payload as ChatMessageView;
    if (m.channelId !== channelId) return;
    setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
    if (m.authorId !== meId && document.visibilityState === 'visible') void markRead();
    setTimeout(() => end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 50);
  });

  const current = () => typing(text, box.current?.selectionStart ?? text.length);
  useEffect(() => {
    const t = current();
    if (!t) return setOptions([]);
    const handle = setTimeout(async () => {
      const list = await getJson<MentionOptionView[]>(`/chat/mention-options?q=${encodeURIComponent(t.query)}`).catch(() => []);
      setOptions(t.sigil === '@' ? list.filter((o) => o.type === 'user') : list.filter((o) => o.type !== 'user'));
      setActive(0);
    }, 150);
    return () => clearTimeout(handle);
  }, [text]);

  function choose(o: MentionOptionView) {
    const t = current();
    if (!t) return;
    const shown = `${o.type === 'user' ? '@' : '#'}${o.label}`;
    const next = `${text.slice(0, t.start)}${shown} ${text.slice(box.current?.selectionStart ?? text.length)}`;
    setText(next);
    setPicked((p) => [...p, { shown, token: mentionToken(o.type, o.id, o.label) }]);
    setOptions([]);
    box.current?.focus();
  }

  async function submit() {
    let body = text.trim();
    if (!body && !file) return;
    for (const p of picked) body = body.replace(p.shown, p.token);
    // Clear the box straight away, so the next message can be typed while this one is sending.
    const draft = { text, picked, file };
    setText('');
    setPicked([]);
    setFile(null);
    setBusy(true);
    setError(null);
    try {
      const m = draft.file ? await sendFile(draft.file, body) : await send<ChatMessageView>('POST', `/chat/channels/${channelId}/messages`, { body });
      setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
      setTimeout(() => end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }), 50);
    } catch (e) {
      // Not sent: put the text back (unless something new was typed meanwhile) and say why.
      setText((now) => (now ? now : draft.text));
      setPicked((now) => (now.length ? now : draft.picked));
      setFile((now) => now ?? draft.file);
      setError(e instanceof Error ? e.message : 'Could not send');
    } finally {
      setBusy(false);
    }
  }

  async function sendFile(f: File, caption: string): Promise<ChatMessageView> {
    const form = new FormData();
    form.append('file', f);
    if (caption) form.append('caption', caption);
    const res = await fetch(`/api/v1/chat/channels/${channelId}/files`, { method: 'POST', body: form, credentials: 'same-origin' });
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      throw new Error(res.status === 413 ? 'That file is too big to send.' : (err?.error?.message ?? `Could not send the file (${res.status})`));
    }
    return (await res.json()) as ChatMessageView;
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (options.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        choose(options[active]!);
        return;
      }
      if (e.key === 'Escape') return setOptions([]);
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
  }

  async function earlier() {
    if (!nextBefore) return;
    const page = await getJson<ChatHistoryView>(`/chat/channels/${channelId}/messages?before=${encodeURIComponent(nextBefore)}`);
    setMessages((list) => [...page.messages, ...list]);
    setNextBefore(page.nextBefore);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-7" data-testid="chat-messages">
        {nextBefore ? (
          <Button variant="link" size="inline" className="mb-4" type="button" onClick={earlier}>
            Load earlier messages
          </Button>
        ) : null}
        {messages.length === 0 && !nextBefore ? (
          <ChatHello title="Start the conversation" hint={WHO_SEES[initial.channel.kind](title)}>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {QUICK.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setText(q);
                    box.current?.focus();
                  }}
                  className="min-h-9 rounded-full border border-border-strong bg-canvas px-4 text-[14px] font-medium hover:bg-surface"
                >
                  {q}
                </button>
              ))}
            </div>
          </ChatHello>
        ) : null}
        <ul className="flex flex-col gap-1">
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const day = dayKey(m.createdAt, timezone);
            const newDay = !prev || dayKey(prev.createdAt, timezone) !== day;
            const separator = newDay ? (
              <li key={`day-${m.id}`} aria-hidden className="my-3 flex items-center gap-3 text-xs text-muted">
                <span className="h-px flex-1 bg-border" />
                {dayLabel(m.createdAt, timezone)}
                <span className="h-px flex-1 bg-border" />
              </li>
            ) : null;

            if (isEvent(m.body)) {
              // Group events ("created the group", "added Sana") read as a quiet line, not a bubble.
              return (
                <Fragment key={m.id}>
                  {separator}
                  <li data-testid="chat-message" className="my-2 text-center text-xs text-muted">
                    <span className="rounded-full bg-surface-alt px-3 py-1">
                      {m.authorId === meId ? 'You' : (m.authorName ?? 'Someone')} {m.body.slice(1, -1)} · {timeOf(m.createdAt, timezone)}
                    </span>
                  </li>
                </Fragment>
              );
            }

            const mine = m.authorId === meId;
            // Consecutive messages from one person within 5 minutes form one run: name and avatar once.
            const startsRun = newDay || !prev || isEvent(prev.body) || prev.authorId !== m.authorId || Date.parse(m.createdAt) - Date.parse(prev.createdAt) > 5 * 60_000;
            const name = m.authorName ?? 'Someone';
            return (
              <Fragment key={m.id}>
                {separator}
                <li data-testid="chat-message" data-mine={mine ? 'true' : undefined} className={`flex items-end gap-2 ${mine ? 'justify-end' : 'justify-start'} ${startsRun ? 'mt-3' : ''}`}>
                  {!mine ? (
                    <Avatar name={name} size={32} className={`bg-muted ${startsRun ? '' : 'invisible'}`} />
                  ) : null}
                  <div className={`flex max-w-[78%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    {startsRun && !mine ? <span className="mb-1 px-1 text-xs font-medium text-muted">{name}</span> : null}
                    <div
                      className={`rounded-xl px-4 py-2.5 ${
                        mine ? 'rounded-br-md bg-primary text-on-primary' : 'rounded-bl-md bg-surface text-body'
                      }`}
                    >
                      <span className="sr-only">{mine ? 'You' : name}: </span>
                      <MessageBody m={m} mine={mine} />
                      <Files m={m} mine={mine} />
                      <span className={`mt-0.5 block text-right text-[11.5px] ${mine ? 'text-on-primary/60' : 'text-muted'}`} title={formatDateTime(m.createdAt, timezone)}>
                        {timeOf(m.createdAt, timezone)}
                      </span>
                    </div>
                  </div>
                </li>
              </Fragment>
            );
          })}
        </ul>
        <div ref={end} />
      </div>
      <div className="relative px-4 pt-2 pb-4 md:px-7 md:pb-5">
        {options.length ? (
          <ul role="listbox" aria-label="Mention suggestions" className="absolute bottom-full left-4 mb-1 w-[min(360px,calc(100%-32px))] overflow-hidden rounded-xl border border-border bg-canvas p-1.5 shadow-panel md:left-7">
            {options.map((o, i) => (
              <li key={`${o.type}:${o.id}`} role="option" aria-selected={i === active}>
                <Button
                  type="button"
                  variant="ghost"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                  className={`h-auto w-full justify-between gap-3 rounded-lg px-3 py-2 text-left font-normal ${i === active ? 'bg-surface-alt' : ''}`}
                >
                  <span className="truncate">{o.label}</span>
                  <span className="text-xs text-muted">{o.hint ?? 'Person'}</span>
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <label htmlFor="chat-input" className="sr-only">
          Message
        </label>
        {file ? (
          <div className="mb-2 flex items-center gap-2 rounded-xl bg-surface px-4 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium">{file.name}</span> <span className="text-muted">· {fileSize(file.size)}</span>
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setFile(null)} aria-label={`Remove ${file.name}`}>
              Remove
            </Button>
          </div>
        ) : null}
        <div className="flex items-end gap-1 rounded-section border border-border-strong bg-canvas py-1.5 pr-1.5 pl-2 focus-within:border-body focus-within:ring-1 focus-within:ring-body">
          <input
            ref={picker}
            type="file"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              e.target.value = '';
            }}
          />
          <Button type="button" variant="ghost" size="icon" className="mb-0.5 shrink-0 rounded-full" aria-label="Attach a file" title="Attach a file" onClick={() => picker.current?.click()}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m21 12-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" />
            </svg>
          </Button>
          <textarea
            id="chat-input"
            ref={box}
            rows={1}
            placeholder={`Message ${title}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-[11px] text-[15.5px] leading-[1.4] outline-none placeholder:text-muted"
          />
          <Button onClick={submit} disabled={busy || (!text.trim() && !file)}>
            <Icon name="send" size={16} />
            Send
          </Button>
        </div>
        <p className="mt-2 px-2 text-[13px] text-muted">Client emails, numbers and logins are hidden when you send.</p>
        {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
      </div>
    </div>
  );
}
