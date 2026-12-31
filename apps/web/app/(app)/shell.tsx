'use client';
import { DEPARTMENT_LABELS, ROLE_LABELS, type BoardCountView, type MeView, type NotificationView } from '@opshub/shared';
import {
  Button,
  buttonVariants,
  Chip,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tooltip,
  TooltipProvider,
} from '@opshub/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { send } from '@/lib/client';
import { Icon, type IconName } from '@/components/icons';
import { LiveRefresh, useRealtime } from '@/lib/realtime';
import { Reminders } from '@/features/home/reminders';
import { QuickSearch, type SearchPage } from '@/features/search/quick-search';
import { BOARD_GROUPS, BOARD_SHORT } from '@/features/boards/board-groups';

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Shown only if /me lists this permission. Navigation only; the API still enforces access. */
  needs?: string;
  /** Left out for people who are only Team Members: My tasks and Home already show it (PRD 1.5, 3.3). */
  notForMembers?: boolean;
}

interface NavGroup {
  title?: string;
  items: NavItem[];
}

/** Grouped by what people do: their own day, delivery work, then clients and money. */
const GROUPS: NavGroup[] = [
  {
    items: [
      { href: '/', label: 'Home', icon: 'home' },
      { href: '/my-tasks', label: 'My tasks', icon: 'tasks', needs: 'task.read' },
      { href: '/daily-log', label: 'Daily Log', icon: 'log', needs: 'worklog.write' },
      { href: '/weekly-plan', label: 'Weekly Plan', icon: 'week', needs: 'worklog.write' },
      { href: '/chat', label: 'Chat', icon: 'chat' },
      { href: '/pods', label: 'Pods', icon: 'calendar', needs: 'pods.read' },
    ],
  },
  {
    title: 'Work',
    items: [
      { href: '/tasks', label: 'Tasks', icon: 'list', needs: 'task.read', notForMembers: true },
      { href: '/boards', label: 'Boards', icon: 'boards', needs: 'board.read' },
      { href: '/planner', label: 'Planner', icon: 'planner', needs: 'planner.read' },
      { href: '/capacity', label: 'Capacity', icon: 'capacity', needs: 'capacity.read', notForMembers: true },
      { href: '/team-dashboard', label: 'Team dashboard', icon: 'pulse', needs: 'mis.read' },
      { href: '/team-mis', label: 'Team MIS', icon: 'mis', needs: 'mis.read' },
      { href: '/leave', label: 'Leave', icon: 'leave', needs: 'leave.read' },
      { href: '/hr', label: 'Recruitment', icon: 'users', needs: 'recruit.read' },
    ],
  },
  {
    title: 'Clients',
    items: [
      { href: '/clients', label: 'Clients', icon: 'clients', needs: 'client.read' },
      { href: '/rankings', label: 'Rankings', icon: 'rank', needs: 'rankings.read' },
      { href: '/content', label: 'Content Tracker', icon: 'log', needs: 'content.tracker' },
      { href: '/social', label: 'Social Media Tracker', icon: 'log', needs: 'social.tracker' },
      { href: '/design', label: 'Design Tracker', icon: 'log', needs: 'social.tracker' },
      { href: '/inbox', label: 'Inbox', icon: 'inbox', needs: 'inbox.read' },
      { href: '/billing', label: 'Billing', icon: 'billing', needs: 'billing.read' },
      { href: '/accounts', label: 'Accounts', icon: 'billing', needs: 'accounts.manage' },
      { href: '/quotes', label: 'Quotations', icon: 'billing', needs: 'quote.read' },
      { href: '/contracts', label: 'Contracts', icon: 'file', needs: 'quote.read' },
      { href: '/incentives', label: 'Incentives', icon: 'billing', needs: 'incentive.read' },
      { href: '/ndas', label: 'NDAs', icon: 'file', needs: 'nda.read' },
      { href: '/search', label: 'Search', icon: 'search', needs: 'client.read' },
    ],
  },
];
const NAV_KEY = 'opshub.nav.closed';

const ADMIN: NavItem[] = [
  { href: '/admin/users', label: 'Users', icon: 'users', needs: 'user.manage' },
  { href: '/admin/teams', label: 'Teams', icon: 'teams', needs: 'team.manage' },
  { href: '/admin/sales-levels', label: 'Sales levels', icon: 'teams', needs: 'user.manage' },
  { href: '/admin/pipelines', label: 'Pipelines', icon: 'pipelines', needs: 'pipeline.manage' },
  { href: '/admin/packages', label: 'Packages', icon: 'packages', needs: 'pipeline.manage' },
  { href: '/admin/quote-templates', label: 'Quotation templates', icon: 'billing', needs: 'quote.prices' },
  { href: '/admin/quote-prices', label: 'Quotation prices', icon: 'billing', needs: 'quote.prices' },
  { href: '/admin/incentive-rates', label: 'Incentive rates', icon: 'billing', needs: 'incentive.manage' },
  { href: '/admin/mailboxes', label: 'Mailboxes', icon: 'mail', needs: 'mailbox.manage' },
  { href: '/admin/import', label: 'Import', icon: 'upload', needs: 'data.import' },
  { href: '/admin/duplicates', label: 'Duplicate clients', icon: 'users', needs: 'client.merge' },
  { href: '/admin/audit', label: 'Audit log', icon: 'audit', needs: 'audit.read' },
];

/** One row of the side menu; the open page is the dark one. */
const navRow = (active: boolean) =>
  `flex min-h-[42px] items-center gap-3.5 rounded-md px-[15px] text-[15px] transition-colors ${
    active ? 'bg-nav-active font-semibold tracking-[-0.03em] text-white shadow-nav' : 'font-medium text-body hover:bg-white/70'
  }`;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

export function Shell({
  me,
  devAuth,
  passwordAuth,
  unread,
  chatUnread,
  logMissed = 0,
  boards = null,
  children,
}: {
  me: MeView;
  devAuth: boolean;
  passwordAuth: boolean;
  unread: number;
  chatUnread: number;
  /** Daily Log days not filled in yet, shown as a red count beside Daily Log. */
  logMissed?: number;
  /** Open projects per board for the grouped Boards menu; null when the counts could not load. */
  boards?: BoardCountView[] | null;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<NotificationView | null>(null);
  // Collapsed menu sections ('boards' and each board group), kept per browser.
  const [closed, setClosed] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(NAV_KEY) ?? '[]');
      if (Array.isArray(saved)) setClosed(saved.filter((k): k is string => typeof k === 'string'));
    } catch {
      /* ignore a bad saved value */
    }
  }, []);
  const toggle = (key: string) =>
    setClosed((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      localStorage.setItem(NAV_KEY, JSON.stringify(next));
      return next;
    });
  // A new alert shows briefly in the corner; the counts refresh through LiveRefresh below.
  useRealtime('notification.new', (n) => setToast(n as NotificationView));
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);
  const isAdmin = me.roles.includes('ADMIN');
  const memberOnly = me.roles.length > 0 && me.roles.every((r) => r === 'TEAM_MEMBER');
  const allowed = (i: NavItem) =>
    (!isAdmin || (i.href !== '/daily-log' && i.href !== '/team-dashboard' && i.href !== '/team-mis')) &&
    (!i.needs || me.permissions.includes(i.needs)) && !(i.notForMembers && memberOnly);
  const admin = ADMIN.filter(allowed);

  async function logout() {
    await send('POST', '/auth/logout').catch(() => null);
    router.push('/login');
    router.refresh();
  }

  const link = (i: NavItem) => {
    const active = i.href === '/' ? pathname === '/' : pathname.startsWith(i.href);
    const count = i.href === '/chat' ? chatUnread : i.href === '/daily-log' ? logMissed : 0;
    const red = i.href === '/daily-log';
    return (
      <Link
        key={i.href}
        href={i.href}
        onClick={() => setOpen(false)}
        aria-current={active ? 'page' : undefined}
        className={navRow(active)}
      >
        <Icon name={i.icon} />
        <span className="min-w-0 flex-1 truncate">{i.label}</span>
        {count ? (
          <span
            className={`flex h-[19px] min-w-[21px] items-center justify-center rounded-[6px] px-1.5 text-[12px] font-bold ${red ? 'bg-error-solid text-white' : active ? 'bg-leaf text-leaf-ink' : 'bg-accent text-on-primary'}`}
            aria-label={red ? `${count} ${count === 1 ? 'day' : 'days'} not logged` : `${count} unread`}
          >
            {count}
          </span>
        ) : null}
      </Link>
    );
  };

  const you: NavItem[] = [
    { href: '/settings/notifications', label: 'Notification settings', icon: 'sliders' },
    { href: '/help', label: 'Help and tips', icon: 'help' },
    ...(devAuth ? [{ href: '/preview', label: 'Privacy preview', icon: 'eye' as const }] : []),
  ];
  const searchPages: SearchPage[] = [...GROUPS.flatMap((g) => g.items.filter(allowed)), ...admin, ...you].map(({ href, label, icon }) => ({ href, label, icon }));
  const roleLine = `${me.roles.map((r) => ROLE_LABELS[r]).join(' + ')}${me.teamName ? ` · ${me.teamName}` : ''}`;

  const counts = new Map((boards ?? []).map((b) => [b.department, b.open]));
  const onBoards = pathname.startsWith('/boards');
  // Closed until opened, as in the redesign; the choice is remembered.
  const boardsOpen = closed.includes('boards:open');
  const rowClass = (active: boolean) =>
    `flex min-h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-[14px] transition-colors ${
      active ? 'bg-white font-semibold text-body' : 'text-body hover:bg-white/70'
    }`;
  const boardsMenu = (
    <div key="/boards" className="flex flex-col gap-0.5">
      <button
        type="button"
        onClick={() => {
          toggle('boards:open');
          if (!onBoards && !boardsOpen) router.push('/boards');
        }}
        aria-expanded={boardsOpen}
        className={`${navRow(onBoards)} w-full text-left`}
      >
        <Icon name="boards" />
        <span className="flex-1">Boards</span>
        <Icon name="chevron" size={15} className={`transition-transform ${boardsOpen ? 'rotate-90' : ''}`} />
      </button>
      {boardsOpen
        ? BOARD_GROUPS.map((g) => {
            const key = `boards:${g.title}`;
            const open = !closed.includes(key);
            return (
              <div key={g.title} className="ml-5 flex flex-col gap-0.5 border-l border-track pl-1.5">
                <button type="button" onClick={() => toggle(key)} aria-expanded={open} className={rowClass(false)}>
                  <Icon name="folder" size={16} />
                  <span className="flex-1 truncate">{g.title}</span>
                  <Icon name="chevron" size={14} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
                </button>
                {open
                  ? g.departments.map((d) => {
                      const href = `/boards/${d}`;
                      const active = pathname.startsWith(href);
                      const n = counts.get(d);
                      return (
                        <Link
                          key={d}
                          href={href}
                          onClick={() => setOpen(false)}
                          aria-current={active ? 'page' : undefined}
                          title={DEPARTMENT_LABELS[d]}
                          className={`${rowClass(active)} pl-6`}
                        >
                          <Icon name="list" size={15} className={active ? 'text-accent' : undefined} />
                          <span className="flex-1 truncate">{BOARD_SHORT[d] ?? DEPARTMENT_LABELS[d]}</span>
                          {n ? (
                            <span className="text-[12px] tabular-nums text-muted" aria-label={`${n} open ${n === 1 ? 'project' : 'projects'}`}>
                              {n}
                            </span>
                          ) : null}
                        </Link>
                      );
                    })
                  : null}
              </div>
            );
          })
        : null}
    </div>
  );

  const heading = (title: string) => <p className="mt-3.5 mb-1 px-[15px] text-[14px] font-medium text-muted">{title}</p>;

  const nav = (
    <nav className="flex flex-col" aria-label="Main">
      {GROUPS.map((g, gi) => {
        const items = g.items.filter(allowed);
        if (items.length === 0) return null;
        return (
          <div key={g.title ?? gi} className="flex flex-col">
            {g.title ? heading(g.title) : null}
            {items.map((i) => (i.href === '/boards' ? boardsMenu : link(i)))}
          </div>
        );
      })}
      {admin.length > 0 ? (
        <>
          {heading('Admin')}
          {admin.map(link)}
        </>
      ) : null}
      {heading('You')}
      {you.map(link)}
    </nav>
  );

  return (
    <div className="mx-auto min-h-screen max-w-[1760px] lg:grid lg:grid-cols-[242px_minmax(0,1fr)]">
      <aside className="m-3.5 mr-0 hidden rounded-xxl border border-white bg-linear-to-br from-white/95 via-white/55 to-white/30 px-2.5 py-4 shadow-[0_10px_30px_-10px_rgb(20_23_31/0.18)] backdrop-blur-2xl lg:sticky lg:top-3.5 lg:block lg:h-[calc(100vh-28px)] lg:overflow-y-auto lg:[scrollbar-width:thin]">
        <Link href="/" className="flex items-center gap-3 px-1.5">
          <span aria-hidden className="flex size-[39px] items-center justify-center rounded-[11px] bg-primary text-[15px] font-bold text-leaf">
            OH
          </span>
          <span>
            <span className="block font-display text-[17.5px] font-semibold leading-tight tracking-[-0.02em]">Ops Hub</span>
            <span className="block text-[13.5px] leading-tight text-muted">SySpree Digital</span>
          </span>
        </Link>
        <div className="mt-[18px]">{nav}</div>
      </aside>

      <div className="min-w-0">
        <header className="flex items-center justify-between gap-3 px-4 pt-[18px] pb-3 lg:pr-6 lg:pl-[21px]">
          <Button
            variant="ghost"
            size="icon"
            type="button"
            className="bg-canvas lg:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={open ? 'Close menu' : 'Open menu'}
          >
            <Icon name="menu" size={19} />
          </Button>
          <div className="hidden min-w-0 flex-1 sm:block">
            <QuickSearch pages={searchPages} canClients={me.permissions.includes('client.read')} canTasks={me.permissions.includes('task.read')} can={{ capacity: !memberOnly && me.permissions.includes('capacity.read'), log: me.permissions.includes('worklog.write') }} />
          </div>
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            {devAuth ? (
              <Chip tone="warning" title="Demo sign-in: anyone with the site password can pick any user">
                Demo
              </Chip>
            ) : null}
            <TooltipProvider>
              <Tooltip label={unread ? `Alerts (${unread} unread)` : 'Alerts'}>
                <Link
                  href="/notifications"
                  aria-label={unread ? `Alerts, ${unread} unread` : 'Alerts'}
                  className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'relative size-[46px] bg-canvas')}
                >
                  <Icon name="bell" size={19} />
                  {unread ? (
                    <span className="absolute -top-0.5 -right-1 flex h-3.5 min-w-[18px] items-center justify-center rounded-full bg-error-solid px-1 text-[11px] font-bold text-white">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  ) : null}
                </Link>
              </Tooltip>

              <DropdownMenu>
                <Tooltip label={me.name}>
                  <DropdownMenuTrigger
                    aria-label={`Your profile: ${me.name}`}
                    className="flex items-center gap-2.5 rounded-full py-0.5 pr-1 pl-0.5 outline-none hover:bg-surface-alt focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-surface-alt md:pr-3"
                  >
                    <span aria-hidden className="flex size-[46px] shrink-0 items-center justify-center rounded-full bg-primary text-[17px] font-bold text-on-primary">
                      {initials(me.name)}
                    </span>
                    <span className="hidden min-w-0 text-left md:block">
                      <span className="block max-w-[170px] truncate text-[15.5px] font-semibold leading-tight">{me.name}</span>
                      <span className="block max-w-[170px] truncate text-[13.5px] leading-tight text-muted">{roleLine}</span>
                    </span>
                  </DropdownMenuTrigger>
                </Tooltip>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel className="flex items-center gap-3">
                    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-alt text-[13px] font-semibold">
                      {initials(me.name)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{me.name}</span>
                      <span className="block truncate text-xs font-normal text-muted">{roleLine}</span>
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => router.push('/settings/notifications')}>
                    <Icon name="settings" size={16} />
                    Notification settings
                  </DropdownMenuItem>
                  {passwordAuth ? (
                    <DropdownMenuItem onSelect={() => router.push('/change-password')}>
                      <Icon name="lock" size={16} />
                      Change password
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem onSelect={() => router.push('/help')}>
                    <Icon name="help" size={16} />
                    Help and tips
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem destructive onSelect={() => void logout()}>
                    <Icon name="logout" size={16} />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Tooltip label="Sign out">
                <Button variant="ghost" size="icon" type="button" onClick={logout} aria-label="Sign out" className="hidden size-[46px] bg-canvas sm:inline-flex">
                  <Icon name="logout" size={19} />
                </Button>
              </Tooltip>
            </TooltipProvider>
          </div>
        </header>
        {open ? <div className="mx-4 mb-3 rounded-xxl bg-card px-3 py-4 lg:hidden">{nav}</div> : null}
        <main className="px-4 pt-2 pb-10 lg:pr-6 lg:pl-[18px]">{children}</main>
      </div>
      <LiveRefresh events={['notification.new', 'chat.message_new']} />
      <Reminders me={me} />
      {toast ? (
        <div role="status" className="fixed right-4 bottom-4 z-20 w-[min(360px,calc(100vw-32px))] rounded-xxl bg-canvas p-5 shadow-panel" data-testid="toast">
          <Link href={toast.link ?? '/notifications'} onClick={() => setToast(null)} className="block font-semibold hover:text-link">
            {toast.title}
          </Link>
          {toast.body ? <p className="mt-1 text-[14px] text-muted">{toast.body}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
