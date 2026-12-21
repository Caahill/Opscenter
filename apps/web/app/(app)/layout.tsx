import type { ChatChannelView, NotificationListView } from '@opshub/shared';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { api, getMe, isDevAuth, isPasswordAuth, realtimeUrl } from '@/lib/api';
import { RealtimeProvider } from '@/lib/realtime';
import { Shell } from './shell';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const me = await getMe();
  if (me.mustChangePassword) redirect('/change-password');
  const [alerts, channels] = await Promise.all([api<NotificationListView>('/notifications?unread=true'), api<ChatChannelView[]>('/chat/channels')]);
  return (
    <RealtimeProvider url={realtimeUrl()}>
      <Shell me={me} devAuth={isDevAuth()} passwordAuth={isPasswordAuth()} unread={alerts.unread} chatUnread={channels.reduce((n, c) => n + c.unread, 0)}>
        {children}
      </Shell>
    </RealtimeProvider>
  );
}
