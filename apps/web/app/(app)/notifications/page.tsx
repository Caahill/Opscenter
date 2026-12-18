import { categoryOf, type NotificationCategory, type NotificationListView } from '@opshub/shared';
import { Button, Card, Chip, EmptyState, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { api, getMe } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { MarkAllRead, OpenAlert } from './alert-actions';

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
          <EmptyState
            title={tab.key === 'all' ? 'All caught up' : `No ${tab.label.toLowerCase()} alerts`}
            hint={tab.key === 'all' ? 'Nothing needs you right now. Mentions, new tasks, client messages and billing updates show up here.' : 'Nothing here right now. Other alerts are under All.'}
            action={<Chip tone="success">Nice work</Chip>}
          />
        ) : (
          <ul className="divide-y divide-surface-alt">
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
