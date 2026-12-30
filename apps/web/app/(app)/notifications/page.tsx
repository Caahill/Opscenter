import { categoryOf, type NotificationCategory, type NotificationListView } from '@opshub/shared';
import { Button, Card, Chip, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { api, getMe } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { MarkAllRead, OpenAlert } from './alert-actions';
import { Icon, type IconName } from '@/components/icons';

const KINDS: Array<{ title: string; hint: string; icon: IconName; tint: string }> = [
  { title: 'Mentions', hint: 'Someone wrote @ your name', icon: 'chat', tint: 'bg-surface text-body' },
  { title: 'New tasks', hint: 'A task is given to you', icon: 'check', tint: 'bg-surface text-link' },
  { title: 'Client messages', hint: 'A client wrote to us', icon: 'inbox', tint: 'bg-leaf-soft text-leaf-ink' },
  { title: 'Billing and leave', hint: 'Bills, renewals and leave', icon: 'billing', tint: 'bg-warning-soft text-warning-ink' },
];

/** Filter tabs: each groups one or more notification categories (PRD 5.3). */
const TABS: Array<{ key: string; label: string; categories: NotificationCategory[] | null }> = [
  { key: 'all', label: 'All', categories: null },
  { key: 'mentions', label: 'Mentions', categories: ['MENTION'] },
  { key: 'tasks', label: 'Tasks', categories: ['ASSIGNMENT', 'DUE'] },
  { key: 'clients', label: 'Clients', categories: ['CLIENT_MESSAGE'] },
  { key: 'billing', label: 'Billing', categories: ['BILLING'] },
  { key: 'leave', label: 'Leave', categories: ['TEAM'] },
];

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const [me, list, sp] = await Promise.all([getMe(), api<NotificationListView>('/notifications'), searchParams]);
  const tab = TABS.find((t) => t.key === sp.type) ?? TABS[0]!;
  const inTab = (t: (typeof TABS)[number], kind: string) => !t.categories || t.categories.includes(categoryOf(kind));
  const items = list.items.filter((n) => inTab(tab, n.kind));
  return (
    <>
      <PageHeader
        title="Alerts"
        description="Mentions, assignments, client messages, billing and leave. Choose what also reaches you by email or as pop-ups in Notification settings."
        actions={
          <div className="flex flex-wrap gap-2">
            {list.unread ? <MarkAllRead /> : null}
            <Button asChild variant="outline">
              <Link href="/settings/notifications">Settings</Link>
            </Button>
          </div>
        }
      />
      <nav aria-label="Alert type" className="mb-3 flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => {
          const on = t.key === tab.key;
          const unread = list.items.filter((n) => !n.readAt && inTab(t, n.kind)).length;
          return (
            <Link
              key={t.key}
              href={t.key === 'all' ? '/notifications' : `/notifications?type=${t.key}`}
              aria-current={on ? 'page' : undefined}
              className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-[14px] font-medium ${on ? 'border-body text-body' : 'border-transparent text-muted hover:text-body'}`}
            >
              {t.label}
              {unread ? <Chip tone="accent">{unread}</Chip> : null}
            </Link>
          );
        })}
      </nav>
      <Card className="p-0">
        {items.length === 0 ? (
          <>
            <div className="flex flex-col items-center px-5 py-12 text-center">
              <span aria-hidden className="flex size-14 items-center justify-center rounded-2xl bg-leaf-soft text-leaf-ink">
                <Icon name="bell" size={24} />
              </span>
              <p className="mt-3 font-display text-[18px] font-semibold">{tab.key === 'all' ? 'You are all caught up!' : `No ${tab.label.toLowerCase()} alerts`}</p>
              <p className="mt-1 max-w-md text-[14px] text-muted">
                {tab.key === 'all' ? 'No new alerts. When someone mentions you, gives you a task, or a client writes, it shows here.' : 'Nothing here right now. Other alerts are under All.'}
              </p>
              <Link href="/settings/notifications" className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border-strong bg-canvas px-3.5 text-[14px] font-medium hover:bg-surface">
                <Icon name="settings" size={16} /> Choose what I get by email
              </Link>
            </div>
            {/* What kinds of alerts come here (screen review). */}
            <div className="border-t border-border px-5 py-4">
              <p className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-muted">What you will see here</p>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {KINDS.map((k) => (
                  <li key={k.title} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5">
                    <span aria-hidden className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${k.tint}`}>
                      <Icon name={k.icon} size={16} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold">{k.title}</span>
                      <span className="block text-[12.5px] text-muted">{k.hint}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((n) => (
              <li key={n.id} className="flex gap-3 px-5 py-3" data-testid="alert">
                <span aria-hidden className={`mt-2 h-2 w-2 shrink-0 rounded-full ${n.readAt ? 'bg-transparent' : 'bg-accent'}`} />
                <div className="min-w-0 flex-1">
                  <OpenAlert id={n.id} link={n.link} title={n.title} unread={!n.readAt} />
                  {n.body ? <p className="text-[14px] text-muted">{n.body}</p> : null}
                  <p className="font-mono text-[12px] text-muted">{formatDateTime(n.createdAt, me.timezone)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
