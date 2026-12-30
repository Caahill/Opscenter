import type { AccountsDashboardView, AdminDashboardView, HrDashboardView, MeDashboardView, MyNudgesView, PmDashboardView, Role, TlDashboardView } from '@opshub/shared';
import { Button, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { api, getMe } from '@/lib/api';
import { tipsFor } from '@/lib/guide';
import { LiveRefresh } from '@/lib/realtime';
import { GettingStarted } from '@/features/home/getting-started';
import { ManagerHome } from '@/features/home/manager-home';
import { MyDay } from '@/features/home/my-day';
import { OutToday } from '@/features/home/out-today';
import { AccountsDashboard, AdminDashboard, HrDashboard, MeDashboard, PmDashboard, TlDashboard } from '@/features/home/dashboards';

/** Which dashboards each role sees on Home (PRD 6.2). Everyone with tasks also sees their own work. */
const BY_ROLE: Partial<Record<Role, 'admin' | 'pm' | 'tl' | 'accounts' | 'hr'>> = { ADMIN: 'admin', PM: 'pm', TEAM_LEADER: 'tl', ACCOUNTS: 'accounts', HR: 'hr' };

export default async function HomePage() {
  const me = await getMe();
  const kinds = new Set(me.roles.map((r) => BY_ROLE[r]).filter(Boolean));
  // Admin keeps no Daily Log, so "your day" is for everyone else who logs work.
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
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(new Date()));
  const heading = `${hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}, ${firstName}`;
  const hasWork = me.permissions.includes('task.read') && !kinds.has('admin');

  return (
    <>
      <LiveRefresh events={['inbox.message_new', 'notification.new']} />
      {tl && nudges ? <ManagerHome me={me} tl={tl} nudges={nudges} /> : null}
      {nudges ? (
        <div className={tl ? 'mt-10' : ''}>
          <MyDay me={me} mine={mine} nudges={nudges} heading={tl ? 'Your own day' : heading} as={tl ? 'h2' : 'h1'} hasWork={hasWork} />
        </div>
      ) : (
        <PageHeader
          title={heading}
          description="Here is what needs your attention today."
          actions={
            canAssign ? (
              <Button asChild>
                <Link href="/my-tasks">Assign a task</Link>
              </Button>
            ) : null
          }
        />
      )}
      {!nudges && !admin && (hasWork || !kinds.size) ? <MeDashboard d={mine} timezone={tz} /> : null}
      {admin ? <AdminDashboard d={admin} timezone={tz} /> : null}
      {pm ? <PmDashboard d={pm} timezone={tz} /> : null}
      {tl ? <TlDashboard d={tl} timezone={tz} /> : null}
      {accounts ? <AccountsDashboard d={accounts} timezone={tz} /> : null}
      {hr ? <HrDashboard d={hr} timezone={tz} /> : null}
      <OutToday className="mt-2" hideWhenEmpty />
      <GettingStarted tips={tipsFor(me.roles, me.permissions)} className="mt-2" />
    </>
  );
}
