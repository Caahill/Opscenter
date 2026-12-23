// social.reminders (added 21 Dec 2026): hourly; each person hears once a day, at the hour they
// picked (IST), about the Social Media posts waiting on them that are due within the days they
// picked, plus every client-approved post not scheduled yet (it is scheduled the same day). Team
// Leaders of the Social Media team also hear, from the 15th, which clients have no posts planned
// for next month. Idempotent: one notification per person per day. Design Tracker (23 Dec 2026):
// the designer and the reviewer also hear about work waiting on them, or on each other, for more
// than a day, whatever its due date.
import type { PrismaClient } from '@prisma/client';
import { istDayOf, socialFlags, socialWindow, SOCIAL_STEP_LABELS, type SocialStep } from '@opshub/shared';

export interface SocialRemindersResult extends Record<string, unknown> {
  date: string;
  hour: number;
  people: number;
  notified: number;
}

const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const day = (ymd: string) => fmt.format(new Date(`${ymd}T00:00:00.000Z`));
const plusDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const nextMonth = (ymd: string) => {
  const [y, m] = ymd.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

export async function sendSocialReminders(prisma: PrismaClient, at: Date): Promise<SocialRemindersResult> {
  const ist = new Date(at.getTime() + 330 * 60_000);
  const today = ist.toISOString().slice(0, 10);
  const hour = ist.getUTCHours();
  const people = await prisma.user.findMany({ where: { active: true, socialRemindHour: hour }, select: { id: true, socialRemindDays: true } });
  if (!people.length) return { date: today, hour, people: 0, notified: 0 };

  const posts = await prisma.socialPost.findMany({
    where: { step: { not: 'POSTED' }, client: { status: 'ACTIVE' } },
    include: { client: { select: { companyName: true, pmId: true } }, designer: { select: { name: true } }, reviewer: { select: { name: true } } },
    orderBy: [{ month: 'asc' }, { createdAt: 'asc' }],
  });
  const leaders = new Set(
    (await prisma.team.findMany({ where: { department: 'SOCIAL_MEDIA' }, select: { leaderId: true } })).map((t) => t.leaderId).filter((x): x is string => Boolean(x)),
  );
  // From the 15th: Social Media clients with nothing planned for next month yet.
  const upcoming = nextMonth(today);
  const win = socialWindow(upcoming);
  let unplanned: string[] = [];
  if (today >= win.start && today <= win.deadline && [...leaders].some((id) => people.some((p) => p.id === id))) {
    const clients = await prisma.client.findMany({
      where: { status: 'ACTIVE', projects: { some: { department: 'SOCIAL_MEDIA', statusType: { notIn: ['DONE', 'STOPPED'] } } }, socialPosts: { none: { month: upcoming, designRequest: false } } },
      select: { companyName: true },
      orderBy: { companyName: 'asc' },
    });
    unplanned = clients.map((c) => c.companyName);
  }

  const leaderSteps: SocialStep[] = ['CONTENT_PLAN', 'CHECKLIST', 'APPROVED'];
  // Sitting in the same step since before yesterday.
  const stale = plusDays(today, -1);
  let notified = 0;
  for (const u of people) {
    const until = plusDays(today, u.socialRemindDays);
    const lines: string[] = [];
    for (const p of posts) {
      const mine =
        (p.step === 'DESIGN' && p.designerId === u.id) ||
        (p.step === 'INTERNAL_REVIEW' && p.reviewerId === u.id) ||
        ((p.step === 'PLAN_APPROVAL' || p.step === 'CREATIVE_APPROVAL') && p.client.pmId === u.id) ||
        (leaderSteps.includes(p.step) && leaders.has(u.id));
      const since = istDayOf(p.stepAt);
      const waiting = since < stale;
      // The other half of the handover: the reviewer's design sitting with the designer, and back.
      const withOther =
        waiting &&
        ((p.step === 'DESIGN' && p.reviewerId === u.id && p.designerId && p.designerId !== u.id) ||
          (p.step === 'INTERNAL_REVIEW' && p.designerId === u.id && p.reviewerId && p.reviewerId !== u.id));
      if (withOther) {
        const who = p.step === 'DESIGN' ? p.designer?.name : p.reviewer?.name;
        lines.push(`${p.client.companyName}: ${p.title} - with ${who ?? 'them'} since ${day(since)}`);
        continue;
      }
      if (!mine) continue;
      const f = socialFlags({ month: p.month, step: p.step, dueDate: p.dueDate ? p.dueDate.toISOString().slice(0, 10) : null, stepAt: p.stepAt.toISOString() }, today);
      const handover = (p.step === 'DESIGN' && p.designerId === u.id) || (p.step === 'INTERNAL_REVIEW' && p.reviewerId === u.id);
      if (handover && waiting && f.finish > until) lines.push(`${p.client.companyName}: ${p.title} - ${SOCIAL_STEP_LABELS[p.step]}, waiting on you since ${day(since)}`);
      else if (f.scheduleToday) lines.push(`${p.client.companyName}: ${p.title} - client approved, schedule it${f.scheduleLate ? ' (late)' : ' today'}`);
      else if (f.finish <= until) lines.push(`${p.client.companyName}: ${p.title} - ${SOCIAL_STEP_LABELS[p.step]}, ${f.late ? `late since ${day(f.finish)}` : `due ${day(f.finish)}`}`);
    }
    if (leaders.has(u.id) && unplanned.length) {
      lines.unshift(`No ${day(`${upcoming}-01`).split(' ')[1]} posts planned yet for ${unplanned.length} client${unplanned.length === 1 ? '' : 's'}: ${unplanned.slice(0, 5).join(', ')}${unplanned.length > 5 ? ' and more' : ''}. Finish by ${day(win.deadline)}.`);
    }
    if (!lines.length) continue;
    const created = await prisma.notification.createMany({
      data: [
        {
          userId: u.id,
          kind: 'SOCIAL_DUE',
          category: 'DUE',
          title: `Social Media: ${lines.length} thing${lines.length === 1 ? '' : 's'} need you`,
          body: lines.slice(0, 8).join('\n') + (lines.length > 8 ? `\n…and ${lines.length - 8} more` : ''),
          link: '/social',
          data: { date: today },
          dedupeKey: `social:${u.id}:${today}`,
        },
      ],
      skipDuplicates: true,
    });
    notified += created.count;
  }
  return { date: today, hour, people: people.length, notified };
}
