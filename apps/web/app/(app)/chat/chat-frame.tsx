// The two panels of Chat: the list on the left, the open chat (or "Pick a chat") on the right. They
// fill the screen below the top bar. On a phone only one of them shows at a time.
import { ROLE_LABELS, type ChatChannelView, type MeView, type UserView } from '@opshub/shared';
import type { ReactNode } from 'react';
import { ChatList } from '@/features/chat-list';
import { NewGroupDialog } from './group-dialogs';
import { NewDirectMessage } from './new-direct';

export function ChatFrame({ me, channels, users, activeId, children }: { me: MeView; channels: ChatChannelView[]; users: UserView[]; activeId?: string; children: ReactNode }) {
  const colleagues = users.filter((u) => u.active && u.id !== me.id);
  const title = 'font-display text-[32px] leading-tight font-medium tracking-[-0.05em]';
  return (
    <div className="-mt-1.5 -mb-6 grid h-[calc(100dvh-110px)] min-h-[520px] gap-2 md:grid-cols-[320px_minmax(0,1fr)]">
      <div className={`min-h-0 min-w-0 rounded-section bg-card ${activeId ? 'hidden md:block' : ''}`}>
        <ChatList
          channels={channels}
          activeId={activeId}
          timezone={me.timezone}
          heading={activeId ? <p className={title}>Chat</p> : <h1 className={title}>Chat</h1>}
          action={<NewGroupDialog colleagues={colleagues.map((u) => ({ id: u.id, name: u.name, hint: u.roles.map((r) => ROLE_LABELS[r]).join(', ') }))} />}
          footer={<NewDirectMessage colleagues={colleagues.map((u) => ({ id: u.id, name: u.name }))} />}
        />
      </div>
      <div className={`min-h-0 min-w-0 flex-col overflow-hidden rounded-section bg-card ${activeId ? 'flex' : 'hidden md:flex'}`}>{children}</div>
    </div>
  );
}
