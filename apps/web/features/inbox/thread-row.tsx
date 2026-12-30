import { emailPreview, type ThreadSummaryView } from '@opshub/shared';
import { Chip, Masked } from '@opshub/ui';
import Link from 'next/link';
import { formatDateTime } from '@/lib/format';

export const threadHref = (key: string) => `/inbox/${encodeURIComponent(key)}`;

export function ThreadRow({ t, timezone }: { t: ThreadSummaryView; timezone: string }) {
  return (
    <li data-testid="thread-row" data-unread={t.unread ? 'true' : undefined}>
      <Link href={threadHref(t.threadKey)} className="flex gap-3 px-5 py-3.5 hover:bg-surface/60 sm:px-7">
        <span aria-hidden className={`mt-2 size-2.5 shrink-0 rounded-full ${t.unread ? 'bg-accent' : 'bg-transparent'}`} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className={`truncate text-[16px] tracking-[-0.02em] ${t.unread ? 'font-bold' : 'font-medium'}`}>
              {t.sender}
              {t.unread ? <span className="sr-only"> (unread)</span> : null}
            </p>
            <span className={`text-[13.5px] ${t.unread ? 'font-semibold text-body' : 'text-muted'}`}>{formatDateTime(t.lastAt, timezone)}</span>
          </div>
          <p className={`truncate text-[15px] ${t.unread ? 'font-semibold' : ''}`}>
            {t.subject ? <Masked value={t.subject} /> : <span className="text-muted">{t.channel === 'WHATSAPP' ? 'WhatsApp chat' : '(no subject)'}</span>}
            {t.messageCount > 1 ? <span className="ml-1 text-[13.5px] text-muted">({t.messageCount})</span> : null}
          </p>
          <p className="truncate text-[14.5px] text-muted">{emailPreview(t.snippet)}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Chip tone="muted">
              {t.channel === 'WHATSAPP' ? 'WhatsApp' : 'Email'}
            </Chip>
            {t.needsTriage ? <Chip tone="accent">Needs a decision</Chip> : null}
            {t.unmatched ? <Chip tone="warning">Unmatched</Chip> : null}
            {t.mailboxLabel ? <span className="text-[13px] text-muted">{t.mailboxLabel}</span> : null}
          </div>
        </div>
      </Link>
    </li>
  );
}
