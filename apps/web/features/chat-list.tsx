'use client';
import type { ChatChannelView, ChatKind } from '@opshub/shared';
import { Avatar, Input } from '@opshub/ui';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { avatarName, chatTitle, membersText } from '@/features/chat-names';
import { formatDateTime } from '@/lib/format';

const FILTERS: Array<{ id: 'ALL' | ChatKind; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'PROJECT', label: 'Projects' },
  { id: 'DIRECT', label: 'People' },
  { id: 'GROUP', label: 'Groups' },
  { id: 'TEAM', label: 'Teams' },
];

/** The chat list: search, a filter per kind, unread first in each group. Used beside the open chat too. */
export function ChatList({
  channels,
  activeId,
  timezone,
  heading,
  action,
  footer,
}: {
  channels: ChatChannelView[];
  activeId?: string;
  timezone: string;
  /** "Chat": the page title on the list page, plain text beside an open chat. */
  heading: ReactNode;
  /** Beside the title: New group. */
  action?: ReactNode;
  /** Under the list: Message a colleague. */
  footer?: ReactNode;
}) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'ALL' | ChatKind>('ALL');
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return channels
      .filter((c) => (kind === 'ALL' || c.kind === kind) && (!needle || c.name.toLowerCase().includes(needle)))
      .sort((a, b) => Number(Boolean(b.unread)) - Number(Boolean(a.unread)) || (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));
  }, [channels, q, kind]);

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pt-[22px] pb-2">
        <div className="mb-[17px] flex flex-wrap items-center justify-between gap-2">
          {heading}
          {action}
        </div>
        <label htmlFor="chat-search" className="sr-only">
          Search chats
        </label>
        <Input id="chat-search" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-3.5 flex flex-wrap gap-1.5" role="group" aria-label="Show">
          {/* Projects shows only while an old project chat is still in the list. */}
          {FILTERS.filter((f) => f.id !== 'PROJECT' || channels.some((c) => c.kind === 'PROJECT')).map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={kind === f.id}
              onClick={() => setKind(f.id)}
              className={`min-h-10 rounded-full border px-[13px] text-[14.5px] font-medium ${kind === f.id ? 'border-primary bg-primary font-semibold text-on-primary' : 'border-border-strong bg-canvas text-body hover:bg-surface'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="flex-1 px-6 py-6 text-[15px] text-muted">{q ? `No chat matches "${q}".` : 'No chats here yet.'}</p>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-5 py-2" data-testid="channels">
          {shown.map((c) => {
            const { title, detail } = chatTitle(c);
            return (
            <li key={c.id} data-testid="channel" data-unread={c.unread ? 'true' : undefined}>
              <Link
                href={`/chat/${c.id}`}
                aria-current={c.id === activeId ? 'page' : undefined}
                className={`flex min-h-[60px] items-center gap-3 rounded-section px-3 py-2 ${c.id === activeId ? 'bg-surface-alt' : 'hover:bg-surface'}`}
              >
                <Avatar name={avatarName(c.name)} size={40} className={c.id === activeId ? '' : 'bg-muted'} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className={`truncate text-[16px] leading-snug tracking-[-0.01em] ${c.unread ? 'font-bold' : 'font-semibold'}`} title={c.name}>
                      {title}</p>
                    {c.unread ? <span className="rounded-full bg-error-solid px-2 text-[12px] font-semibold text-white">{c.unread}</span> : null}
                  </div>
                  <p className="truncate text-[14px] leading-snug text-muted">
                    {detail ? `${detail} · ` : ''}
                    {c.lastMessagePreview ?? membersText(c.memberCount)}
                  </p>
                  {c.lastMessageAt ? <p className="text-[12px] text-muted">{formatDateTime(c.lastMessageAt, timezone)}</p> : null}
                </div>
              </Link>
            </li>
            );
          })}
        </ul>
      )}
      {footer ? <div className="px-5 pt-2 pb-[22px]">{footer}</div> : null}
    </div>
  );
}
