// HR Recruitment reminders (PRD 8, 22 Dec 2026). They are worked out from calls, interviews and dates,
// never stored, so they go away by themselves once the thing is done. HR can mark one done or move it
// to a later day (RecruitReminder, by kind and anchor); a new call, interview or date makes a new one.
import type { Prisma, PrismaClient } from '@prisma/client';
import { addDays, dayDate, DEFAULT_TIMEZONE, RECRUIT_CLOSED, RECRUIT_TO_CALL, todayIn, ymd, type RecruitReminderKind } from '@opshub/shared';

/** How far ahead "Upcoming" looks. */
export const REMINDER_DAYS_AHEAD = 14;
const TASK_DAYS = 3;
const OFFER_DAYS = 2;

export interface RecruitReminderRow {
  applicationId: string;
  candidateId: string;
  candidateName: string;
  position: string;
  kind: RecruitReminderKind;
  anchor: string;
  dueOn: string;
  when: 'OVERDUE' | 'TODAY' | 'UPCOMING';
  ownerId: string | null;
}

const istDay = (at: Date) => todayIn(DEFAULT_TIMEZONE, at);
const plus = (day: string, n: number) => ymd(addDays(dayDate(day), n));

const SELECT = {
  id: true,
  candidateId: true,
  stage: true,
  ownerId: true,
  receivedOn: true,
  nextFollowUpOn: true,
  taskGivenOn: true,
  taskDueOn: true,
  taskSubmittedOn: true,
  offerGivenOn: true,
  joiningOn: true,
  candidate: { select: { name: true } },
  opening: { select: { title: true } },
  calls: { orderBy: { calledAt: 'desc' }, take: 1, select: { id: true, calledAt: true } },
  interviews: { where: { status: { notIn: ['CANCELLED', 'NO_SHOW'] } }, select: { id: true, at: true, status: true, feedback: true, result: true } },
  reminders: { select: { kind: true, anchor: true, until: true } },
} satisfies Prisma.JobApplicationSelect;

export async function recruitReminders(prisma: PrismaClient, now: Date): Promise<RecruitReminderRow[]> {
  const today = istDay(now);
  const last = plus(today, REMINDER_DAYS_AHEAD);
  const apps = await prisma.jobApplication.findMany({ where: { stage: { notIn: [...RECRUIT_CLOSED, 'ON_HOLD'] } }, select: SELECT });
  const out: RecruitReminderRow[] = [];
  for (const a of apps) {
    const add = (kind: RecruitReminderKind, anchor: string, due: string) => {
      const moved = a.reminders.find((r) => r.kind === kind && r.anchor === anchor);
      if (moved && !moved.until) return; // done
      const dueOn = moved?.until ? ymd(moved.until) : due;
      if (dueOn > last) return;
      out.push({
        applicationId: a.id,
        candidateId: a.candidateId,
        candidateName: a.candidate.name,
        position: a.opening.title,
        kind,
        anchor,
        dueOn,
        when: dueOn < today ? 'OVERDUE' : dueOn === today ? 'TODAY' : 'UPCOMING',
        ownerId: a.ownerId,
      });
    };
    const call = a.calls[0];
    if (a.nextFollowUpOn) add('FOLLOW_UP', ymd(a.nextFollowUpOn), ymd(a.nextFollowUpOn));
    else if (RECRUIT_TO_CALL.includes(a.stage)) add('FIRST_CALL', call?.id ?? 'new', call ? plus(istDay(call.calledAt), 1) : ymd(a.receivedOn));
    for (const i of a.interviews) {
      const day = istDay(i.at);
      const anchor = `${i.id}:${i.at.toISOString()}`;
      if (i.status === 'COMPLETED' || i.at < now) {
        if (i.status !== 'COMPLETED' || (!i.feedback && !i.result)) add('FEEDBACK', anchor, day);
        continue;
      }
      add('INTERVIEW', anchor, day);
      if (i.status !== 'CONFIRMED') add('INTERVIEW_CONFIRM', anchor, plus(day, -1));
    }
    if (a.taskGivenOn && !a.taskSubmittedOn) {
      const due = a.taskDueOn ? ymd(a.taskDueOn) : plus(ymd(a.taskGivenOn), TASK_DAYS);
      add('TASK', due, due);
    }
    if (a.offerGivenOn && (a.stage === 'OFFER_RELEASED' || a.stage === 'NEGOTIATION')) add('OFFER', ymd(a.offerGivenOn), plus(ymd(a.offerGivenOn), OFFER_DAYS));
    if (a.joiningOn && (a.stage === 'OFFER_ACCEPTED' || a.stage === 'JOINING_SCHEDULED')) add('JOINING', ymd(a.joiningOn), ymd(a.joiningOn));
  }
  return out.sort((x, y) => x.dueOn.localeCompare(y.dueOn) || x.candidateName.localeCompare(y.candidateName));
}

/** One notification a day per HR person: their own reminders and those nobody owns. Counts only, no names. */
export async function sendRecruitReminders(prisma: PrismaClient, now: Date): Promise<{ date: string; notified: number }> {
  const date = istDay(now);
  const due = (await recruitReminders(prisma, now)).filter((r) => r.when !== 'UPCOMING');
  const people = await prisma.user.findMany({ where: { active: true, roles: { hasSome: ['HR', 'ADMIN'] } }, select: { id: true, roles: true } });
  const data = people.flatMap((u) => {
    const mine = due.filter((r) => r.ownerId === u.id || (r.ownerId === null && u.roles.includes('HR')));
    if (!mine.length) return [];
    const late = mine.filter((r) => r.when === 'OVERDUE').length;
    return [
      {
        userId: u.id,
        kind: 'RECRUIT',
        category: 'DUE',
        title: `Recruitment: ${mine.length} ${mine.length === 1 ? 'reminder' : 'reminders'} for today`,
        body: late ? `${late} of them overdue.` : 'Calls, interviews and follow-ups due today.',
        link: '/hr',
        data: {},
        dedupeKey: `recruit:${date}`,
      },
    ];
  });
  const created = data.length ? await prisma.notification.createMany({ data, skipDuplicates: true }) : { count: 0 };
  return { date, notified: created.count };
}
