'use client';
import type { ChatChannelView, ChatKind } from '@opshub/shared';
import { Input } from '@opshub/ui';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { formatDateTime } from '@/lib/format';

const FILTERS: Array<{ id: 'ALL' | ChatKind; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'PROJECT', label: 'Projects' },
  { id: 'DIRECT', label: 'People' },
  { id: 'GROUP', label: 'Groups' },
  { id: 'TEAM', label: 'Teams' },
];

// A coloured letter picture per chat, the same colour every time for the same name (screen review).
// People are round; projects, groups and teams are rounded squares.
const COLOURS = ['bg-[#6647f0]', 'bg-[#0091ff]', 'bg-[#12a594]', 'bg-[#f76808]', 'bg-[#e5484d]', 'bg-[#d6409f]', 'bg-[#30a46c]', 'bg-[#101f52]'];
export function avatarClass(name: string, kind: ChatKind) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `${COLOURS[h % COLOURS.length]} text-white ${kind === 'DIRECT' ? 'rounded-full' : 'rounded-lg'}`;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '#';

/** The chat list: search, a filter per kind, unread first in each group. Used beside the open chat too. */
export function ChatList({ channels, activeId, timezone }: { channels: ChatChannelView[]; activeId?: string; timezone: string }) {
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
      <div className="border-b border-border p-3">
        <label htmlFor="chat-search" className="sr-only">
          Search chats
        </label>
        <Input id="chat-search" placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={kind === f.id}
              onClick={() => setKind(f.id)}
              className={`rounded-full px-2.5 py-1 text-[12.5px] font-medium ${kind === f.id ? 'bg-primary text-on-primary' : 'bg-surface-alt text-body hover:bg-surface-alt/70'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="px-4 py-6 text-[14px] text-muted">{q ? `No chat matches "${q}".` : 'No chats here yet.'}</p>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-surface-alt overflow-y-auto" data-testid="channels">
          {shown.map((c) => (
            <li key={c.id} data-testid="channel" data-unread={c.unread ? 'true' : undefined}>
              <Link
                href={`/chat/${c.id}`}
                aria-current={c.id === activeId ? 'page' : undefined}
                className={`flex gap-3 px-3 py-2.5 hover:bg-surface ${c.id === activeId ? 'bg-surface-alt' : ''}`}
              >
                <span aria-hidden className={`flex h-9 w-9 shrink-0 items-center justify-center text-[12px] font-bold ${avatarClass(c.name, c.kind)}`}>
                  {initials(c.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className={`truncate text-[14.5px] ${c.unread ? 'font-bold' : 'font-medium'}`}>{c.name}</p>
                    {c.unread ? <span className="rounded-full bg-error px-2 text-[12px] font-semibold text-white">{c.unread}</span> : null}
                  </div>
                  <p className="truncate text-[13px] text-muted">{c.lastMessagePreview ?? `${c.memberCount} ${c.memberCount === 1 ? 'member' : 'members'}`}</p>
                  {c.lastMessageAt ? <p className="text-[11px] text-muted">{formatDateTime(c.lastMessageAt, timezone)}</p> : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
