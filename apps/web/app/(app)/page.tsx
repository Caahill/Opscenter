import type { AccountsDashboardView, AdminDashboardView, HrDashboardView, MeDashboardView, MyNudgesView, PmDashboardView, Role, TlDashboardView } from '@opshub/shared';
import { Button, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { NeedsAction } from '@/features/home/needs-action';
import { api, getMe } from '@/lib/api';
import { tipsFor } from '@/lib/guide';
import { LiveRefresh } from '@/lib/realtime';
import { GettingStarted } from '@/features/home/getting-started';
import { OutToday } from '@/features/home/out-today';
import { AccountsDashboard, AdminDashboard, HrDashboard, MeDashboard, PmDashboard, TlDashboard } from '@/features/home/dashboards';

/** Which dashboards each role sees on Home (PRD 6.2). Everyone with tasks also sees their own work. */
const BY_ROLE: Partial<Record<Role, 'admin' | 'pm' | 'tl' | 'accounts' | 'hr'>> = { ADMIN: 'admin', PM: 'pm', TEAM_LEADER: 'tl', ACCOUNTS: 'accounts', HR: 'hr' };

export default async function HomePage() {
  const me = await getMe();
  const kinds = new Set(me.roles.map((r) => BY_ROLE[r]).filter(Boolean));
  // Admin keeps no Daily Log, so the action box is for everyone else who logs work.
  const logs = me.permissions.includes('worklog.write') && !kinds.has('admin');
  const canAssign = me.permissions.includes('task.assign');
  const [mine, admin, pm, tl, accounts, hr, nudges] = await Promise.all([
    api<MeDashboardView>('/dashboards/me'),
    kinds.has('admin') ? api<AdminDashboardView>('/dashboards/admin') : null,
    kinds.has('pm') ? api<PmDashboardView>('/dashboards/pm') : null,
    kinds.has('tl') ? api<TlDashboardView>('/dashboards/tl') : null,
    kinds.has('accounts') ? api<AccountsDashboardView>('/dashboards/accounts') : null,
    kinds.has('hr') ? api<HrDashboardView>('/dashboards/hr') : null,
    logs ? api<MyNudgesView>('/me/nudges').catch(() => null) : null,
  ]);
  const tz = me.timezone;
  const firstName = me.name.split(' ')[0] ?? me.name;
  const greeting = () => {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(new Date()));
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  };
  const hasWork = me.permissions.includes('task.read') && !kinds.has('admin');

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${firstName}`}
        description="Here’s what needs your attention today."
        actions={
          logs || canAssign ? (
            <div className="flex flex-wrap gap-2">
              {logs ? (
                <Button asChild>
                  <Link href="/daily-log">Log my work</Link>
                </Button>
              ) : null}
              {canAssign ? (
                <Button asChild variant="outline">
                  <Link href="/my-tasks">Assign a task</Link>
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />
      {/* Needs your action on the left, the Getting started checklist beside it (screen review). */}
      <div className={`mb-6 grid items-start gap-6 ${nudges ? 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]' : ''}`}>
        {nudges ? <NeedsAction n={nudges} className="mb-0" /> : null}
        <GettingStarted tips={tipsFor(me.roles, me.permissions)} />
      </div>
      <OutToday className="mb-6" hideWhenEmpty />
      <LiveRefresh events={['inbox.message_new', 'notification.new']} />

      {admin ? <AdminDashboard d={admin} timezone={tz} /> : null}
      {pm ? <PmDashboard d={pm} timezone={tz} /> : null}
      {tl ? <TlDashboard d={tl} timezone={tz} /> : null}
      {hasWork || (!admin && !pm && !tl && !accounts && !hr) ? <MeDashboard d={mine} timezone={tz} /> : null}
      {accounts ? <AccountsDashboard d={accounts} timezone={tz} /> : null}
      {hr ? <HrDashboard d={hr} timezone={tz} /> : null}
    </>
  );
}
