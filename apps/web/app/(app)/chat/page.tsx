import { ROLE_LABELS, type ChatChannelView, type UserView } from '@opshub/shared';
import { Card, PageHeader } from '@opshub/ui';
import { api, getMe } from '@/lib/api';
import { ChatList } from '@/features/chat-list';
import { Icon } from '@/components/icons';
import { NewGroupDialog } from './group-dialogs';
import { NewDirectMessage } from './new-direct';

export default async function ChatPage() {
  const [me, channels, users] = await Promise.all([getMe(), api<ChatChannelView[]>('/chat/channels'), api<UserView[]>('/users')]);
  const colleagues = users.filter((u) => u.active && u.id !== me.id).map((u) => ({ id: u.id, name: u.name }));
  const roleOf = (id: string) => users.find((u) => u.id === id)?.roles.map((r) => ROLE_LABELS[r]).join(', ');
  return (
    <>
      <PageHeader title="Chat" description="Direct messages, groups, your team and every project you work on. Clients are never in these channels." />
      <div className="grid gap-4 md:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="h-[70vh] overflow-hidden p-0">
          <ChatList channels={channels} timezone={me.timezone} />
        </Card>
        <Card className="flex flex-col items-center justify-center gap-4 py-12 text-center">
          <span aria-hidden className="flex size-14 items-center justify-center rounded-2xl bg-surface-alt text-muted">
            <Icon name="chat" size={24} />
          </span>
          <div>
            <h2 className="font-display text-[19px] font-[650]">Pick a chat to start</h2>
            <p className="mt-1 max-w-sm text-[14px] text-muted">Choose a project or a person on the left, or start a new chat. Type @ to call someone, and # to link a task, project or client.</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <NewDirectMessage colleagues={colleagues} />
            <NewGroupDialog colleagues={colleagues.map((c) => ({ ...c, hint: roleOf(c.id) }))} />
          </div>
        </Card>
      </div>
    </>
  );
}
