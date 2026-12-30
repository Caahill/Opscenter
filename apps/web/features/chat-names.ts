// How a chat's name is shown: a project channel is stored as "Client · SEO"; the list and the header
// show the client on the first line and the rest beside the number of members.
import type { ChatChannelView } from '@opshub/shared';

export function chatTitle(c: Pick<ChatChannelView, 'kind' | 'name'>): { title: string; detail: string | null } {
  const at = c.kind === 'PROJECT' ? c.name.lastIndexOf(' · ') : -1;
  return at > 0 ? { title: c.name.slice(0, at), detail: c.name.slice(at + 3) } : { title: c.name, detail: null };
}

/** "Client · SEO" gives CS. Signs between words are skipped. */
export const avatarName = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w))
    .join(' ') || '#';

export const membersText = (n: number) => `${n} ${n === 1 ? 'member' : 'members'}`;
