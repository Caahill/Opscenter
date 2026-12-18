// Reminders (PRD 1.5 reminders; same as SySpree's Loop app). One call gives the browser what it needs
// for the Good morning card, the 10 am / 2 pm / 6 pm task reminders, the 6 pm "MIS not full" nudge,
// tasks you gave that are 3 or more days overdue, team queues nobody has picked from for a day, and
// content request days (the 5th and 25th) for the SEO, Advanced SEO and Content teams.
// Only the signed-in person's own tasks and plan, in SQL.
import { Injectable } from '@nestjs/common';
import { present } from '@opshub/policy';
import { DEFAULT_TIMEZONE, addDays, dayDate, isWorkingDay, mondayOf, todayIn, ymd } from '@opshub/shared';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { MyNudgesDto, NudgeTaskDto } from '../work/dtos';
import { WorkLogService } from './worklog.service';

const OPEN = ['NOT_STARTED', 'ACTIVE', 'WAITING_ON_CLIENT', 'ON_HOLD'] as const;
const DAY_MS = 86_400_000;
const ASK_TEAMS = ['SEO', 'ADVANCED_SEO'];
const REQUEST_DAYS = [5, 25];

/**
 * Content request day (Loop parity): the 5th and the 25th. When one falls on a weekend or holiday,
 * the next working day takes its place.
 */
export function isContentRequestDay(day: string, offDay: (d: string) => boolean): boolean {
  if (offDay(day)) return false;
  let d = day;
  for (let i = 0; i < 10; i++) {
    if (REQUEST_DAYS.includes(dayDate(d).getUTCDate())) return true;
    d = ymd(addDays(dayDate(d), -1));
    if (!offDay(d)) return false;
  }
  return false;
}

@Injectable()
export class NudgeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly log: WorkLogService,
  ) {}

  async mine(v: AuthedViewer) {
    const me = await this.prisma.user.findUniqueOrThrow({
      where: { id: v.userId },
      select: { id: true, location: true, timezone: true, teamId: true, team: { select: { department: true } } },
    });
    const tz = me.timezone ?? DEFAULT_TIMEZONE;
    const today = todayIn(tz);
    const tomorrow = ymd(addDays(dayDate(today), 1));
    const facts = (await this.log.dayFacts([me], ymd(addDays(dayDate(today), -21)), today)).get(me.id);
    const state = this.log.dayState(today, today, 0, facts);

    // The last working day you were in (not a weekend, holiday or full-day leave).
    let prev = ymd(addDays(dayDate(today), -1));
    for (let i = 0; i < 20 && ['weekend', 'holiday', 'leave'].includes(this.log.dayState(prev, today, 0, facts).state); i++) prev = ymd(addDays(dayDate(prev), -1));
    const prevGoal = this.log.dayState(prev, today, 0, facts).target;

    const [logs, plan, tasks, stuck] = await Promise.all([
      this.prisma.workLog.groupBy({ by: ['date'], where: { userId: me.id, date: { in: [dayDate(today), dayDate(prev)] } }, _sum: { minutes: true } }),
      this.prisma.planItem.count({ where: { userId: me.id, weekOf: dayDate(mondayOf(today)) } }),
      this.prisma.task.findMany({
        where: { assigneeId: me.id, statusType: { in: [...OPEN] } },
        select: { id: true, title: true, dueDate: true, project: { select: { client: { select: { companyName: true } } } } },
        orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      }),
      this.prisma.task.findMany({
        where: { createdById: me.id, assigneeId: { not: me.id }, statusType: { in: [...OPEN] }, dueDate: { lte: addDays(dayDate(today), -3) } },
        select: { id: true, title: true, dueDate: true, assignee: { select: { name: true } } },
        orderBy: { dueDate: 'asc' },
        take: 20,
      }),
    ]);
    const mins = (d: string) => logs.find((l) => ymd(l.date) === d)?._sum.minutes ?? 0;

    // Team queues waiting over a day: your own team; Admin hears about every team.
    const admin = v.roles.includes('ADMIN');
    const queues = admin || me.teamId
      ? await this.prisma.task.groupBy({
          by: ['teamId'],
          where: { assigneeId: null, queuedAt: { lt: new Date(Date.now() - DAY_MS) }, statusType: { in: ['NOT_STARTED', 'ACTIVE'] }, ...(admin ? {} : { teamId: me.teamId }) },
          _count: true,
        })
      : [];
    const teamNames = new Map(
      (await this.prisma.team.findMany({ where: { id: { in: queues.map((q) => q.teamId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((t) => [t.id, t.name]),
    );

    // Content request day: only for the SEO, Advanced SEO and Content teams.
    const dept = me.team?.department ?? null;
    const role = dept && ASK_TEAMS.includes(dept) ? 'ask' : dept === 'CONTENT' ? 'review' : null;
    let contentDay: { role: 'ask' | 'review'; requests: number } | null = null;
    if (role && isContentRequestDay(today, (d) => !isWorkingDay(d) || !!facts?.holidays.has(d))) {
      // Rows added to the Content Tracker today (in your time zone). Only a count leaves the API.
      const recent = await this.prisma.contentItem.findMany({ where: { createdAt: { gte: new Date(Date.now() - 1.5 * DAY_MS) } }, select: { createdAt: true } });
      contentDay = { role, requests: recent.filter((r) => todayIn(tz, r.createdAt) === today).length };
    }

    const when = (d: Date | null) => {
      const s = d ? ymd(d) : null;
      return !s ? 'later' : s < today ? 'overdue' : s === today ? 'today' : s === tomorrow ? 'tomorrow' : 'later';
    };
    return present(MyNudgesDto, {
      today,
      workingDay: isWorkingDay(today) && !facts?.holidays.has(today),
      onLeave: facts?.leave.get(today) === 'leave',
      todayMinutes: mins(today),
      todayGoal: state.target,
      prevDay: prev,
      prevMinutes: mins(prev),
      prevGoal,
      hasPlan: plan > 0,
      tasks: tasks.slice(0, 30).map((t) =>
        present(NudgeTaskDto, { id: t.id, title: t.title, clientName: t.project.client.companyName, dueDate: t.dueDate ? ymd(t.dueDate) : null, when: when(t.dueDate) }),
      ),
      openCount: tasks.length,
      stuck: stuck.map((t) => ({
        id: t.id,
        title: t.title,
        assigneeName: t.assignee?.name ?? 'Someone',
        dueDate: ymd(t.dueDate!),
        daysLate: Math.round((dayDate(today).getTime() - dayDate(ymd(t.dueDate!)).getTime()) / DAY_MS),
      })),
      staleQueues: queues
        .filter((q) => q.teamId && teamNames.has(q.teamId))
        .map((q) => ({ teamName: teamNames.get(q.teamId!)!, count: q._count, mine: q.teamId === me.teamId }))
        .sort((a, b) => Number(b.mine) - Number(a.mine) || a.teamName.localeCompare(b.teamName)),
      contentDay,
    });
  }
}
