// Quotation replies and reminders (PRD 4.6, 22 Dec 2026).
// markQuoteReplies: a sent quotation becomes REPLIED when a message from that client (email or
// WhatsApp) arrives after it was sent; whoever made it is told. Called when mail is stored and by the job.
// sendQuoteFollowups: daily 10:00 IST, a sent quotation with no reply for 3 or more calendar days
// (IST) since it was sent or last reminded alerts the people Admin ticked "Gets quotation reminders"
// (Extra access quote.followup), or the Admins when nobody is ticked. Idempotent per quotation and day.
import type { PrismaClient } from '@prisma/client';
import { QUOTE_REMINDER_DAYS, quoteNumber } from '@opshub/shared';

const istDay = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export async function markQuoteReplies(prisma: PrismaClient, clientId?: string | null): Promise<number> {
  const open = await prisma.quotation.findMany({
    where: { status: 'SENT', sentAt: { not: null }, ...(clientId ? { clientId } : {}) },
    select: { id: true, number: true, clientId: true, sentAt: true, createdById: true, client: { select: { companyName: true } } },
  });
  let marked = 0;
  for (const q of open) {
    const reply = await prisma.communication.findFirst({
      where: { clientId: q.clientId, direction: 'INBOUND', sentAt: { gt: q.sentAt! } },
      orderBy: { sentAt: 'asc' },
      select: { sentAt: true },
    });
    if (!reply) continue;
    const moved = await prisma.quotation.updateMany({ where: { id: q.id, status: 'SENT' }, data: { status: 'REPLIED', repliedAt: reply.sentAt } });
    if (!moved.count) continue;
    marked++;
    await prisma.notification.createMany({
      data: [
        {
          userId: q.createdById,
          kind: 'QUOTE',
          category: 'DUE',
          title: `${q.client.companyName} replied to quotation ${quoteNumber(q.number)}`,
          body: 'Read the reply in their email, then mark the quotation Won or Lost when it is decided.',
          link: `/quotes/${q.id}`,
          data: { quotationId: q.id },
          dedupeKey: `quote-reply:${q.id}`,
        },
      ],
      skipDuplicates: true,
    });
  }
  return marked;
}

export interface QuoteFollowupsResult extends Record<string, unknown> {
  date: string;
  replied: number;
  reminded: number;
  notified: number;
}

/** People who get quotation reminders: those Admin ticked, or the Admins when nobody is. */
async function followupIds(prisma: PrismaClient): Promise<string[]> {
  const ticked = await prisma.user.findMany({ where: { active: true, extraAccess: { has: 'quote.followup' } }, select: { id: true } });
  if (ticked.length) return ticked.map((u) => u.id);
  return (await prisma.user.findMany({ where: { active: true, roles: { has: 'ADMIN' } }, select: { id: true } })).map((u) => u.id);
}

export async function sendQuoteFollowups(prisma: PrismaClient, now: Date): Promise<QuoteFollowupsResult> {
  const today = istDay(now);
  const replied = await markQuoteReplies(prisma);
  const open = await prisma.quotation.findMany({
    where: { status: 'SENT', sentAt: { not: null } },
    select: { id: true, number: true, sentAt: true, lastReminderAt: true, client: { select: { companyName: true } } },
    orderBy: { sentAt: 'asc' },
  });
  const due = open.filter((q) => daysBetween(istDay(q.lastReminderAt ?? q.sentAt!), today) >= QUOTE_REMINDER_DAYS);
  if (!due.length) return { date: today, replied, reminded: 0, notified: 0 };

  const people = await followupIds(prisma);
  let notified = 0;
  for (const q of due) {
    const days = daysBetween(istDay(q.sentAt!), today);
    const created = await prisma.notification.createMany({
      data: people.map((userId) => ({
        userId,
        kind: 'QUOTE',
        category: 'DUE',
        title: `Quotation ${quoteNumber(q.number)} to ${q.client.companyName}: ${days} days, no reply yet`,
        body: 'Follow up with the client. Mark it Won or Lost once they decide.',
        link: `/quotes/${q.id}`,
        data: { quotationId: q.id },
        dedupeKey: `quote:${q.id}:${today}`,
      })),
      skipDuplicates: true,
    });
    notified += created.count;
    await prisma.quotation.updateMany({ where: { id: q.id, status: 'SENT' }, data: { lastReminderAt: now } });
  }
  return { date: today, replied, reminded: due.length, notified };
}
