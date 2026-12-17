// Ranking run slots (PRD 6.4): the reminder when a slot opens and moving repeating slots on, like
// SERP Console's run slot ticker. The worker runs tickRankingSlots every minute. Idempotent: one
// reminder per person per occurrence (dedupe key), and a slot moves on only after its window ends.
import type { Department, PrismaClient } from '@prisma/client';

export const SLOT_DURATIONS = [60, 120, 180, 240, 360] as const;
export const SLOT_REPEATS = [7, 15] as const;

/** The next start at or after `after` for a repeating slot. */
export function nextOccurrence(startsAt: Date, repeatDays: number, after: Date): Date {
  const step = repeatDays * 86_400_000;
  let t = startsAt.getTime();
  if (t <= after.getTime()) t += Math.ceil((after.getTime() - t + 1) / step) * step;
  return new Date(t);
}

export const slotEnd = (s: { startsAt: Date; durationMinutes: number }) => new Date(s.startsAt.getTime() + s.durationMinutes * 60_000);

/** Active clients of a team: those with a project in its department and tracking not paused. Empty ids means all of them. */
export function slotClientWhere(department: Department, clientIds: string[]) {
  return {
    status: 'ACTIVE' as const,
    projects: { some: { department } },
    // Paused in Rankings > Client management.
    NOT: { rankingSettings: { some: { department, active: false } } },
    ...(clientIds.length ? { id: { in: clientIds } } : {}),
  };
}

export async function tickRankingSlots(prisma: PrismaClient, now = new Date()) {
  let reminded = 0;
  let moved = 0;
  const due = await prisma.rankingSlot.findMany({ where: { startsAt: { lte: now }, notifiedAt: null } });
  for (const slot of due) {
    if (now < slotEnd(slot)) {
      const [clients, people] = await Promise.all([
        prisma.client.count({ where: slotClientWhere(slot.department, slot.clientIds) }),
        prisma.user.findMany({
          where: { active: true, OR: [{ team: { department: slot.department } }, { leads: { some: { department: slot.department } } }, { id: slot.createdById }] },
          select: { id: true },
        }),
      ]);
      const dedupeKey = `ranking-slot:${slot.id}:${slot.startsAt.toISOString()}`;
      for (const u of people) {
        await prisma.notification.upsert({
          where: { userId_dedupeKey: { userId: u.id, dedupeKey } },
          update: {},
          create: {
            userId: u.id,
            kind: 'RANKING_SLOT_OPEN',
            category: 'TEAM',
            title: `Your run slot has started: ${clients} ${clients === 1 ? 'client' : 'clients'} ready`,
            body: 'Open Run slots and press Start all to run its clients.',
            link: '/rankings/slots',
            data: { slotId: slot.id },
            dedupeKey,
          },
        });
        reminded++;
      }
    }
    await prisma.rankingSlot.update({ where: { id: slot.id }, data: { notifiedAt: now } });
  }
  const repeating = await prisma.rankingSlot.findMany({ where: { repeatDays: { not: null }, startsAt: { lte: now } } });
  for (const slot of repeating) {
    if (now < slotEnd(slot)) continue;
    await prisma.rankingSlot.update({ where: { id: slot.id }, data: { startsAt: nextOccurrence(slot.startsAt, slot.repeatDays!, now), notifiedAt: null } });
    moved++;
  }
  return { reminded, moved };
}
