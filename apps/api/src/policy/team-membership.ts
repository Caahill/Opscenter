// A person belongs to their main team (User.teamId) and to any extra teams (User.extraTeams), added
// 22 Dec 2026 because people work in two teams. Every "who is in this team" and "which teams is this
// person in" question goes through these two helpers, so both kinds of membership always count.
import type { Prisma } from '@opshub/db';

/** People in any of these teams, as main team or extra team. */
export function inTeams(teamIds: readonly string[]): Prisma.UserWhereInput {
  const ids = [...teamIds];
  return { OR: [{ teamId: { in: ids } }, { extraTeams: { some: { id: { in: ids } } } }] };
}

/** Teams this person leads or belongs to (main or extra). */
export function teamsOf(userId: string): Prisma.TeamWhereInput {
  return { OR: [{ leaderId: userId }, { members: { some: { id: userId } } }, { extraMembers: { some: { id: userId } } }] };
}

/** Teams this person belongs to (main or extra), not counting teams they only lead. */
export function memberTeamsOf(userId: string): Prisma.TeamWhereInput {
  return { OR: [{ members: { some: { id: userId } } }, { extraMembers: { some: { id: userId } } }] };
}
