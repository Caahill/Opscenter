import type { ChatChannelView, ChatHistoryView, UserView } from '@opshub/shared';
import { buttonVariants, Card, PageHeader } from '@opshub/ui';
import { ChatList } from '@/features/chat-list';
import Link from 'next/link';
import { api, apiIfVisible, getMe } from '@/lib/api';
import { GroupSettings } from '../group-dialogs';
import { ChatRoom } from './chat-room';

const KIND_LABEL = { DIRECT: 'Direct message', GROUP: 'Group', TEAM: 'Team channel', PROJECT: 'Project channel' } as const;

export default async function ChannelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, history, channels] = await Promise.all([getMe(), api<ChatHistoryView>(`/chat/channels/${id}/messages`), api<ChatChannelView[]>('/chat/channels')]);
  const c = history.channel;
  // A project channel links to the project only for people who can open it.
  const project = c.projectId ? await apiIfVisible<{ id: string }>(`/projects/${c.projectId}`) : null;
  const users = c.kind === 'GROUP' ? await api<UserView[]>('/users') : [];
  const colleagues = users.filter((u) => u.active).map((u) => ({ id: u.id, name: u.name }));
  return (
    <>
      <PageHeader
        title={c.name}
        description={
          <>
            {KIND_LABEL[c.kind]} · {c.memberCount} {c.memberCount === 1 ? 'member' : 'members'}
            {project ? (
              <>
                {' · '}
                <Link href={`/projects/${c.projectId}`} className="text-link">
                  Open project
                </Link>
              </>
            ) : null}
          </>
        }
        actions={
          <>
            {c.kind === 'GROUP' ? <GroupSettings key={`${c.name}:${c.memberCount}`} channel={c} colleagues={colleagues} meId={me.id} /> : null}
            <Link href="/chat" className={`${buttonVariants({ variant: 'ghost' })} md:hidden`}>
              All chats
            </Link>
          </>
        }
      />
      <div className="grid gap-4 md:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="hidden h-[70vh] overflow-hidden p-0 md:block">
          <ChatList channels={channels} activeId={id} timezone={me.timezone} />
        </Card>
        <ChatRoom key={id} initial={history} meId={me.id} timezone={me.timezone} />
      </div>
    </>
  );
}
