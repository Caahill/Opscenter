import type { BoardCountView, ChatChannelView, MyNudgesView, NotificationListView } from '@opshub/shared';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { api, getMe, isDevAuth, isPasswordAuth, realtimeUrl } from '@/lib/api';
import { RealtimeProvider } from '@/lib/realtime';
import { Shell } from './shell';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const me = await getMe();
  if (me.mustChangePassword) redirect('/change-password');
  // Daily Log count in the menu (screen review): only for people who keep one; Admin does not.
  const logs = me.permissions.includes('worklog.write') && !me.roles.includes('ADMIN');
  const [alerts, channels, nudges, boards] = await Promise.all([
    api<NotificationListView>('/notifications?unread=true'),
    api<ChatChannelView[]>('/chat/channels'),
    logs ? api<MyNudgesView>('/me/nudges').catch(() => null) : null,
    me.permissions.includes('board.read') ? api<BoardCountView[]>('/boards').catch(() => null) : null,
  ]);
  const logMissed = nudges && nudges.prevMinutes < nudges.prevGoal ? 1 : 0;
  return (
    <RealtimeProvider url={realtimeUrl()}>
      <Shell me={me} devAuth={isDevAuth()} passwordAuth={isPasswordAuth()} unread={alerts.unread} chatUnread={channels.reduce((n, c) => n + c.unread, 0)} logMissed={logMissed} boards={boards}>
        {children}
      </Shell>
    </RealtimeProvider>
  );
}
