import type { InboxSettingsView, InboxView, MeView, ThreadListView } from '@opshub/shared';
import { Card, Chip, EmptyState, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { api, isDevAuth } from '@/lib/api';
import { AutoRefresh } from '@/components/auto-refresh';
import { LiveRefresh } from '@/lib/realtime';
import { SimulatePanel } from './simulate-panel';
import { DevTools } from '@/components/dev-tools';
import { Icon } from '@/components/icons';
import { ThreadRow } from '@/features/inbox/thread-row';

const VIEWS: Array<{ key: InboxView; label: string; needs?: string }> = [
  { key: 'all', label: 'All' },
  { key: 'triage', label: 'Needs a decision' },
  { key: 'unmatched', label: 'Unmatched', needs: 'inbox.link' },
  { key: 'sent', label: 'Sent' },
];

/** PRD 2.1 to 2.3: one inbox for email and WhatsApp, matched to clients, in the viewer's scope. */
export default async function InboxPage({ searchParams }: { searchParams: Promise<{ view?: string; channel?: string; before?: string }> }) {
  const sp = await searchParams;
  const view = (VIEWS.find((v) => v.key === sp.view)?.key ?? 'all') as InboxView;
  const channel = sp.channel === 'EMAIL' || sp.channel === 'WHATSAPP' ? sp.channel : undefined;
  // Only a real timestamp pages back; anything else (an old or hand-edited link) is ignored.
  const before = sp.before && !Number.isNaN(Date.parse(sp.before)) ? sp.before : undefined;
  const qs = new URLSearchParams({ view, ...(channel ? { channel } : {}), ...(before ? { before } : {}) });
  const [me, list, settings] = await Promise.all([
    api<MeView>('/me'),
    api<ThreadListView>(`/inbox/threads?${qs}`),
    api<InboxSettingsView>('/inbox/settings').catch(() => null),
  ]);
  const notConnected = settings ? [settings.gmailMode !== 'live' ? 'Gmail' : null, settings.whatsappMode !== 'live' ? 'WhatsApp' : null].filter(Boolean) : [];
  const can = (p: string) => me.permissions.includes(p);
  // Undefined values are dropped here: URLSearchParams would turn them into the text "undefined".
  const href = (patch: Record<string, string | undefined>) => {
    const merged: Record<string, string | undefined> = { view, channel, ...patch };
    const next = new URLSearchParams(Object.entries(merged).filter((e): e is [string, string] => Boolean(e[1])));
    return `/inbox?${next}`;
  };

  return (
    <>
      {/* New messages arrive live; the slow refresh catches anything missed while offline. */}
      <LiveRefresh events={['inbox.message_new']} />
      <AutoRefresh seconds={120} />
      <PageHeader
        title="Inbox"
        description="Client email and WhatsApp in one place, matched to the client. Addresses and numbers are shown only to the client's PM and Admin."
        actions={
          <>
            {can('inbox.import') ? (
              <Link href="/inbox/import" className="inline-flex min-h-9 items-center rounded-md border border-border px-3 text-[14px] hover:border-border-strong">
                Import WhatsApp chat
              </Link>
            ) : null}
            {can('inbox.send') ? (
              <Link href="/inbox/compose" className="inline-flex min-h-9 items-center rounded-md bg-primary px-3 text-[14px] font-semibold text-on-primary hover:bg-deep-panel">
                New message
              </Link>
            ) : null}
          </>
        }
      />

      {notConnected.length ? (
        <div role="status" className="mb-4 flex flex-wrap items-start gap-3 rounded-lg border border-[#fed7aa] bg-[#fff8f0] px-4 py-3" data-testid="inbox-not-connected">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#fff4e5] text-[#c2410c]">
            <Icon name="alert" size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold">{notConnected.join(' and ')} {notConnected.length > 1 ? 'are' : 'is'} not connected yet</p>
            <p className="mt-0.5 text-[14px] text-muted">
              New client messages will appear here once the Admin connects {notConnected.length > 1 ? 'them' : 'it'}. You can still import a WhatsApp chat export.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 self-center">
            {notConnected.map((n) => (
              <span key={n} className="rounded-full border border-[#fed7aa] bg-white px-2.5 py-0.5 text-[12.5px] font-medium text-[#c2410c]">
                {n} · Off
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {VIEWS.filter((v) => !v.needs || can(v.needs)).map((v) => (
          <Link key={v.key} href={href({ view: v.key, before: undefined })}>
            <Chip tone={view === v.key ? 'accent' : 'neutral'}>{v.label}</Chip>
          </Link>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {(['EMAIL', 'WHATSAPP'] as const).map((c) => (
          <Link key={c} href={href({ channel: channel === c ? undefined : c, before: undefined })}>
            <Chip tone={channel === c ? 'accent' : 'muted'}>{c === 'EMAIL' ? 'Email' : 'WhatsApp'}</Chip>
          </Link>
        ))}
        <Link href="/search" className="ml-auto text-[14px] text-link">
          Search messages
        </Link>
      </div>

      <Card className="p-0">
        {list.threads.length === 0 ? (
          <EmptyState
            title={view === 'triage' ? 'Nothing waiting for triage' : 'No messages here'}
            hint={view === 'triage' ? 'Every client message has been dealt with.' : 'Client emails and WhatsApp messages you can see will appear here.'}
          />
        ) : (
          <ul className="divide-y divide-surface-alt">
            {list.threads.map((t) => (
              <ThreadRow key={t.threadKey} t={t} timezone={me.timezone} />
            ))}
          </ul>
        )}
      </Card>
      {list.nextBefore ? (
        <p className="mt-3 text-right">
          <Link href={href({ before: list.nextBefore })} className="text-[14px] text-link">
            Older
          </Link>
        </p>
      ) : null}

      {isDevAuth() ? (
        <DevTools>
          <SimulatePanel />
        </DevTools>
      ) : null}
    </>
  );
}
