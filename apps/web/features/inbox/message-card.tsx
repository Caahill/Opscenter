import { emailParts, emailPreview, splitQuotedText, TRIAGE_CATEGORY_LABELS, type MessageView } from '@opshub/shared';
import { Chip, Masked } from '@opshub/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDateTime } from '@/lib/format';

const list = (v: string[] | string | undefined) => (Array.isArray(v) ? v.join(', ') : v);

/**
 * Email text as a mail app shows it: long "<https://...>" tracking links become a short link with
 * the site's name, and "[image: Alt]" shows the alt text. Masked tokens still render as labels.
 */
function EmailText({ value }: { value: unknown }) {
  if (typeof value !== 'string' || !value) return <Masked value={value} multiline />;
  return (
    <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">
      {emailParts(value).map((p, i) =>
        p.kind === 'link' ? (
          <a key={i} href={p.href} target="_blank" rel="noreferrer noopener nofollow" title={p.href} className="text-link underline underline-offset-2">
            {p.label}
          </a>
        ) : p.kind === 'image' ? (
          p.alt ? (
            <span key={i} className="rounded bg-surface-alt px-1 text-[13px] text-muted">
              {p.alt}
            </span>
          ) : null
        ) : p.text ? (
          <Masked key={i} value={p.text} />
        ) : null,
      )}
    </span>
  );
}

/**
 * One message as the API served it: real addresses and the original body for the client's PM and
 * Admin, labels and masked text for everyone else. Nothing is hidden or added here: a folded
 * message and the quoted history are still on the page, one click away (as in Gmail).
 */
export function MessageCard({ m, timezone, collapsed = false, children }: { m: MessageView; timezone: string; collapsed?: boolean; children?: ReactNode }) {
  // Every message has the same card; only what arrived since you last opened the thread stands out.
  const body = m.body ?? m.snippet;
  const { main, quoted } = typeof body === 'string' ? splitQuotedText(body) : { main: body, quoted: null };
  // The folded row previews only what this email says, not the history it quotes.
  const preview = typeof main === 'string' ? emailPreview(main) : m.snippet;
  return (
    <details
      open={!collapsed}
      data-testid="message"
      data-unread={m.unread ? 'true' : undefined}
      className={`group rounded-xl border bg-canvas ${m.unread ? 'border-accent shadow-card ring-2 ring-pale-purple' : 'border-border'}`}
    >
      <summary className="flex cursor-pointer list-none items-start justify-between gap-2 rounded-xl p-4 hover:bg-surface-alt/50 group-open:pb-0 group-open:hover:bg-transparent [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{m.sender}</p>
          <p className="truncate text-[14px] text-muted group-open:hidden">{preview}</p>
          <p className="hidden font-mono text-[12px] text-muted group-open:block">
            {m.from !== undefined && m.from !== m.sender ? (
              <>
                <Masked value={m.from} />
                {' · '}
              </>
            ) : null}
            to <Masked value={list(m.to)} />
            {m.cc && (Array.isArray(m.cc) ? m.cc.length : true) ? (
              <>
                {' · cc '}
                <Masked value={list(m.cc)} />
              </>
            ) : null}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {m.unread ? <Chip tone="accent" className="px-2 py-0 text-[11px]">New</Chip> : null}
          <Chip tone="muted" className="px-2 py-0 text-[11px]">
            {m.channel === 'WHATSAPP' ? 'WhatsApp' : 'Email'}
          </Chip>
          {m.category && m.triageState === 'CONFIRMED' ? <Chip tone="accent" className="px-2 py-0 text-[11px]">{TRIAGE_CATEGORY_LABELS[m.category]}</Chip> : null}
          {m.triageState === 'DISMISSED' ? <Chip tone="muted" className="px-2 py-0 text-[11px]">No action</Chip> : null}
          <span className="font-mono text-[12px] text-muted">{formatDateTime(m.sentAt, timezone)}</span>
        </div>
      </summary>
      <div className="px-4 pb-4">
        {m.subject ? <p className="mt-2 font-semibold">{m.subject}</p> : null}
        <div className="mt-2 text-[15px] leading-relaxed" data-testid="message-body">
          <EmailText value={main} />
        </div>
        {quoted ? (
          <details className="mt-2">
            <summary className="inline-flex cursor-pointer list-none items-center rounded-md border border-border px-2 text-[14px] leading-6 text-muted hover:border-border-strong [&::-webkit-details-marker]:hidden" title="Show quoted text">
              <span aria-hidden>···</span>
              <span className="sr-only">Show quoted text</span>
            </summary>
            <div className="mt-2 border-l-2 border-border pl-3 text-[14px] leading-relaxed text-muted">
              <EmailText value={quoted} />
            </div>
          </details>
        ) : null}
        {m.attachments.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {m.attachments.map((a) => (
              <li key={a.index}>
                <a href={`/api/v1/inbox/messages/${m.id}/attachments/${a.index}`} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 font-mono text-[12px] hover:border-border-strong">
                  {a.fileName}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        {m.taskId && m.triageState === 'CONFIRMED' ? (
          <p className="mt-3 text-[14px]">
            <Link href={`/tasks/${m.taskId}`} className="text-link">
              Open the task
            </Link>
            {m.triagedByName ? <span className="text-muted"> · triaged by {m.triagedByName}</span> : null}
          </p>
        ) : null}
        {children}
      </div>
    </details>
  );
}
