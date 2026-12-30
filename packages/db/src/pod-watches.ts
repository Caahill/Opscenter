// "Tell me when it is free" (PRD 9). A person watches a busy space; once it is free they get one alert
// and the watch is gone. Run every minute by the worker (a booking that simply ends), and by the API
// straight after a booking is cancelled or moved. Text holds only the space and the time.
import type { PrismaClient } from '@prisma/client';
import { dayDate, formatPodTime, isPodWeekday, istDayOf, podDayBounds, podNow, POD_LOCATION } from '@opshub/shared';

export async function releasePodWatches(prisma: PrismaClient, now: Date): Promise<{ told: number; ids: string[] }> {
  const day = istDayOf(now);
  const { opens, closes } = podDayBounds(day);
  // A watch is for the day it was asked; it ends with the office day.
  await prisma.podWatch.deleteMany({ where: { createdAt: { lt: now >= closes ? now : new Date(`${day}T00:00:00+05:30`) } } });
  const watches = await prisma.podWatch.findMany({ where: { createdAt: { lte: now } }, include: { space: { select: { name: true, active: true } } } });
  if (!watches.length) return { told: 0, ids: [] };
  const [bookings, holiday] = await Promise.all([
    prisma.podBooking.findMany({
      where: { cancelledAt: null, spaceId: { in: [...new Set(watches.map((w) => w.spaceId))] }, startsAt: { lt: closes }, endsAt: { gt: opens } },
      select: { spaceId: true, startsAt: true, endsAt: true },
    }),
    prisma.holiday.findUnique({ where: { date_location: { date: dayDate(day), location: POD_LOCATION } }, select: { id: true } }),
  ]);
  const open = isPodWeekday(day) && !holiday;
  const ids: string[] = [];
  for (const w of watches) {
    if (!w.space.active) continue;
    const state = podNow(bookings.filter((b) => b.spaceId === w.spaceId), now, opens, closes, open);
    if (state.state !== 'FREE' || !state.until) continue;
    const until = formatPodTime(state.until);
    const id = await prisma.$transaction(async (tx) => {
      // Whoever removes the row sends the alert, so the worker and the API never both do.
      if (!(await tx.podWatch.deleteMany({ where: { id: w.id } })).count) return null;
      const n = await tx.notification.create({
        data: { userId: w.userId, kind: 'POD_FREE', category: 'OTHER', title: `${w.space.name} is free now`, body: `Free until ${until}. Book it before someone else does.`, link: '/pods', data: {} },
      });
      return n.id;
    });
    if (id) ids.push(id);
  }
  return { told: ids.length, ids };
}
