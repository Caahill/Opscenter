// report.reminders (added 18 Dec 2026): daily at 09:00 IST, the client's PM and the project's team
// hear about a weekly or monthly client report the day before it is due, on the day, and the day
// after if it was not marked sent. Idempotent: one notification per person, project, due date and
// step; a missed day catches up only for the step that is still current.
import type { PrismaClient } from '@prisma/client';
import { reportStatus, REPORT_FREQUENCY_LABELS } from '@opshub/shared';

export interface ReportRemindersResult extends Record<string, unknown> {
  date: string;
  projects: number;
  notified: number;
}

const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const day = (ymd: string) => fmt.format(new Date(`${ymd}T00:00:00.000Z`));

export async function sendReportReminders(prisma: PrismaClient, today: string): Promise<ReportRemindersResult> {
  const projects = await prisma.project.findMany({
    where: { reportFrequency: { not: null }, reportDay: { not: null }, statusType: { notIn: ['DONE', 'STOPPED'] } },
    include: { client: { select: { companyName: true } }, team: { select: { leaderId: true, members: { where: { active: true }, select: { id: true } } } } },
  });
  // Projects with no team: everyone in a team of that department (SEO client, SEO team).
  const byDept = new Map<string, string[]>();
  for (const dept of new Set(projects.filter((p) => !p.teamId).map((p) => p.department))) {
    const teams = await prisma.team.findMany({ where: { department: dept }, select: { leaderId: true, members: { where: { active: true }, select: { id: true } } } });
    byDept.set(dept, teams.flatMap((t) => [...(t.leaderId ? [t.leaderId] : []), ...t.members.map((m) => m.id)]));
  }
  const active = new Set((await prisma.user.findMany({ where: { active: true }, select: { id: true } })).map((u) => u.id));

  let notified = 0;
  for (const p of projects) {
    const s = reportStatus(p.reportFrequency!, p.reportDay!, today, p.reportSentFor);
    const step = s.daysLeft === 1 ? 'before' : s.daysLeft === 0 ? 'today' : null;
    const items: Array<{ due: string; step: string; title: string }> = [];
    const what = REPORT_FREQUENCY_LABELS[p.reportFrequency!];
    if (step) items.push({ due: s.due, step, title: `${what} for ${p.client.companyName} is due ${step === 'today' ? 'today' : `tomorrow (${day(s.due)})`}` });
    // The day after a report that was never marked sent.
    if (s.missed && Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${s.missed}T00:00:00Z`)) / 86_400_000) === 1) {
      items.push({ due: s.missed, step: 'missed', title: `${what} for ${p.client.companyName} was due yesterday and is not marked sent` });
    }
    if (!items.length) continue;
    const team = p.team ? [...(p.team.leaderId ? [p.team.leaderId] : []), ...p.team.members.map((m) => m.id)] : (byDept.get(p.department) ?? []);
    const people = [...new Set([p.pmId, ...team])].filter((id) => active.has(id));
    for (const it of items) {
      const created = await prisma.notification.createMany({
        data: people.map((userId) => ({
          userId,
          kind: 'REPORT_DUE',
          category: 'DUE',
          title: it.title,
          body: 'Send it to the client, then press Mark report sent on the project.',
          link: `/projects/${p.id}#reports`,
          data: { projectId: p.id, due: it.due },
          dedupeKey: `report:${p.id}:${it.due}:${it.step}`,
        })),
        skipDuplicates: true,
      });
      notified += created.count;
    }
  }
  return { date: today, projects: projects.length, notified };
}
