import type { ChatChannelView, UserView } from '@opshub/shared';
import { api, getMe } from '@/lib/api';
import { ChatFrame } from './chat-frame';
import { ChatHello } from './chat-hello';

export default async function ChatPage() {
  const [me, channels, users] = await Promise.all([getMe(), api<ChatChannelView[]>('/chat/channels'), api<UserView[]>('/users')]);
  return (
    <ChatFrame me={me} channels={channels} users={users}>
      <ChatHello title="Pick a chat to start" hint="Choose a project or a person on the left, or start a new chat. Clients are never in these channels." />
    </ChatFrame>
  );
}
