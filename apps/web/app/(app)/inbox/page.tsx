import type { InboxSettingsView, InboxView, MeView, ThreadListView } from '@opshub/shared';
import { Button, buttonVariants, Card, Chip, cn } from '@opshub/ui';
import Link from 'next/link';
import { api, isDevAuth } from '@/lib/api';
import { AutoRefresh } from '@/components/auto-refresh';
import { LiveRefresh } from '@/lib/realtime';
import { SimulatePanel } from './simulate-panel';
import { DevTools } from '@/components/dev-tools';
import { Icon, type IconName } from '@/components/icons';
import { ThreadRow } from '@/features/inbox/thread-row';

const VIEWS: Array<{ key: InboxView; label: string; icon: IconName; needs?: string }> = [
  { key: 'all', label: 'All', icon: 'inbox' },
  { key: 'triage', label: 'Needs a decision', icon: 'flag' },
  { key: 'unmatched', label: 'Unmatched', icon: 'help', needs: 'inbox.link' },
  { key: 'sent', label: 'Sent', icon: 'send' },
];
const CHANNELS = [
  { key: 'EMAIL', label: 'Email', icon: 'mail', source: 'Gmail' },
  { key: 'WHATSAPP', label: 'WhatsApp', icon: 'chat', source: 'WhatsApp' },
] as const;

/** One folder or channel in the left panel. The chip sits beside the link, not in its name. */
function Folder({ href, icon, label, on, chip }: { href: string; icon: IconName; label: string; on: boolean; chip?: string }) {
  return (
    <li className="relative">
      <Link href={href} aria-current={on ? 'page' : undefined} className={cn('flex min-h-11 items-center gap-3.5 rounded-full px-[15px] text-[16px] font-medium tracking-[-0.015em]', on ? 'bg-surface-alt' : 'hover:bg-surface', chip && 'pr-20')}>
        <Icon name={icon} size={17} className={on ? '' : 'text-muted'} />
        {label}
      </Link>
      {chip ? (
        <Chip tone="warning" className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2">
          {chip}
        </Chip>
      ) : null}
    </li>
  );
}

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
  const can = (p: string) => me.permissions.includes(p);
  // SEO, Advanced SEO and Web work by email only (PRD 2.6), so WhatsApp is not mentioned to them.
  const whatsapp = can('inbox.whatsapp');
  const notConnected = settings ? [settings.gmailMode !== 'live' ? 'Gmail' : null, whatsapp && settings.whatsappMode !== 'live' ? 'WhatsApp' : null].filter((n): n is string => Boolean(n)) : [];
  // Undefined values are dropped here: URLSearchParams would turn them into the text "undefined".
  const href = (patch: Record<string, string | undefined>) => {
    const merged: Record<string, string | undefined> = { view, channel, ...patch };
    const next = new URLSearchParams(Object.entries(merged).filter((e): e is [string, string] => Boolean(e[1])));
    return `/inbox?${next}`;
  };
  const importLink = whatsapp && can('inbox.import') ? (
    <Link href="/inbox/import" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-10 w-full px-3')}>
      Import a chat export
    </Link>
  ) : null;

  return (
    <>
      {/* New messages arrive live; the slow refresh catches anything missed while offline. */}
      <LiveRefresh events={['inbox.message_new']} />
      <AutoRefresh seconds={120} />
      <div className="grid gap-2 lg:min-h-[calc(100dvh-110px)] lg:grid-cols-[264px_minmax(0,1fr)]">
        <Card className="flex flex-col px-[18px] pt-6 pb-[22px]">
          <h1 className="px-[5px] font-display text-[32px] leading-[1.25] font-medium tracking-[-0.045em]">Inbox</h1>
          {can('inbox.send') ? (
            <Link href="/inbox/compose" className={cn(buttonVariants(), 'mt-5 w-full')}>
              <Icon name="pencil" size={16} /> New message
            </Link>
          ) : null}
          <nav aria-label="Inbox folders" className="mt-5">
            <ul className="flex flex-wrap gap-0.5 lg:grid">
              {VIEWS.filter((v) => !v.needs || can(v.needs)).map((v) => (
                <Folder key={v.key} href={href({ view: v.key, before: undefined })} icon={v.icon} label={v.label} on={view === v.key} />
              ))}
            </ul>
            {whatsapp ? (
              <>
                <p className="mt-5 mb-2 px-3 text-[13px] font-medium tracking-[0.06em] text-muted uppercase">Channels</p>
                <ul className="flex flex-wrap gap-0.5 lg:grid">
                  {CHANNELS.map((c) => (
                    <Folder
                      key={c.key}
                      href={href({ channel: channel === c.key ? undefined : c.key, before: undefined })}
                      icon={c.icon}
                      label={c.label}
                      on={channel === c.key}
                      chip={notConnected.includes(c.source) ? 'Off' : undefined}
                    />
                  ))}
                </ul>
              </>
            ) : null}
          </nav>
          {notConnected.length ? (
            <div role="status" className="mt-6 rounded-section bg-warning-soft p-[18px] text-warning-ink lg:mt-auto" data-testid="inbox-not-connected">
              <p className="flex items-center gap-2.5 text-[16px] leading-[1.35] font-semibold tracking-[-0.02em]">
                <Icon name="alert" size={17} className="shrink-0" />
                {notConnected.join(' and ')} {notConnected.length > 1 ? 'are' : 'is'} not connected yet
              </p>
              <p className="mt-2.5 mb-3 text-[14.5px] leading-[1.35]">New client messages will appear here once the Admin connects {notConnected.length > 1 ? 'them' : 'it'}.</p>
              {importLink}
            </div>
          ) : importLink ? (
            <div className="mt-6 lg:mt-auto">{importLink}</div>
          ) : null}
        </Card>

        <Card className="flex min-w-0 flex-col p-0">
          <div className="flex items-center gap-4 border-b border-border px-5 py-5 sm:px-7">
            <form action="/search" role="search" aria-label="Messages" className="relative min-w-0 flex-1">
              <Icon name="search" size={16} className="pointer-events-none absolute top-1/2 left-[18px] -translate-y-1/2" />
              <input
                name="q"
                aria-label="Search messages"
                placeholder="Search messages"
                className="h-11 w-full rounded-full border border-border-strong bg-canvas pr-4 pl-11 text-[15px] outline-none placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
              <Button type="submit" className="sr-only">
                Find messages
              </Button>
            </form>
            <Link href="/search?more=1" className="shrink-0 text-[15px] font-semibold underline underline-offset-4">
              More filters
            </Link>
          </div>
          {list.threads.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
              <span aria-hidden className="flex size-[60px] items-center justify-center rounded-2xl bg-primary text-on-primary">
                <Icon name="inbox" size={19} />
              </span>
              <p className="mt-4 font-display text-[28px] leading-[1.3] font-medium tracking-[-0.05em] sm:text-[32px]">{view === 'triage' ? 'Nothing waiting for a decision' : 'No messages here'}</p>
              <p className="mt-2 max-w-[400px] text-[15.5px] leading-[1.4] text-muted">
                {view === 'triage' ? 'Every client message has been dealt with.' : `Client emails${whatsapp ? ' and WhatsApp messages' : ''} you can see will appear here, matched to the client.`}
              </p>
              <p className="mt-5 flex items-center gap-2.5 text-[14.5px] text-muted">
                <Icon name="users" size={15} className="shrink-0" /> Addresses and numbers are shown only to the client&apos;s PM and Admin.
              </p>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {list.threads.map((t) => (
                  <ThreadRow key={t.threadKey} t={t} timezone={me.timezone} />
                ))}
              </ul>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3.5 sm:px-7">
                <p className="flex items-center gap-2.5 text-[14.5px] text-muted">
                  <Icon name="users" size={15} className="shrink-0" /> Addresses and numbers are shown only to the client&apos;s PM and Admin.
                </p>
                {list.nextBefore ? (
                  <Link href={href({ before: list.nextBefore })} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                    Older
                  </Link>
                ) : null}
              </div>
            </>
          )}
        </Card>
      </div>

      {isDevAuth() ? (
        <DevTools>
          <SimulatePanel />
        </DevTools>
      ) : null}
    </>
  );
}
