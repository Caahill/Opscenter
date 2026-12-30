import type { ChatChannelView, ChatHistoryView, UserView } from '@opshub/shared';
import { Avatar, buttonVariants, Chip } from '@opshub/ui';
import { Icon } from '@/components/icons';
import { avatarName, chatTitle, membersText } from '@/features/chat-names';
import Link from 'next/link';
import { api, apiIfVisible, getMe } from '@/lib/api';
import { ChatFrame } from '../chat-frame';
import { GroupSettings } from '../group-dialogs';
import { ChatRoom } from './chat-room';

const KIND_LABEL = { DIRECT: 'Direct message', GROUP: 'Group', TEAM: 'Team channel', PROJECT: 'Project channel' } as const;

export default async function ChannelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, history, channels, users] = await Promise.all([getMe(), api<ChatHistoryView>(`/chat/channels/${id}/messages`), api<ChatChannelView[]>('/chat/channels'), api<UserView[]>('/users')]);
  const c = history.channel;
  // A project channel links to the project only for people who can open it.
  const project = c.projectId ? await apiIfVisible<{ id: string }>(`/projects/${c.projectId}`) : null;
  const colleagues = users.filter((u) => u.active).map((u) => ({ id: u.id, name: u.name }));
  const { title, detail } = chatTitle(c);
  return (
    <ChatFrame me={me} channels={channels} users={users} activeId={id}>
      <header className="flex min-h-[76px] flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-canvas px-4 py-3 md:px-7">
        <Link href="/chat" aria-label="All chats" className={`${buttonVariants({ variant: 'ghost', size: 'icon' })} -ml-2 md:hidden`}>
          <Icon name="chevron" size={18} className="rotate-180" />
        </Link>
        <Avatar name={avatarName(c.name)} size={42} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] leading-snug font-semibold tracking-[-0.02em]" title={c.name}>
            {title}
          </h1>
          <p className="text-[14.5px] leading-snug text-muted">
            {detail ?? KIND_LABEL[c.kind]} · {membersText(c.memberCount)}
            {project ? (
              <>
                {' · '}
                <Link href={`/projects/${c.projectId}`} className="text-link underline underline-offset-2">
                  Open project
                </Link>
              </>
            ) : null}
          </p>
        </div>
        <Chip tone="success" className="hidden xl:inline-flex">
          Clients are never in this channel
        </Chip>
        {c.kind === 'GROUP' ? <GroupSettings key={`${c.name}:${c.memberCount}`} channel={c} colleagues={colleagues} meId={me.id} /> : null}
      </header>
      <ChatRoom key={id} initial={history} meId={me.id} timezone={me.timezone} />
    </ChatFrame>
  );
}
