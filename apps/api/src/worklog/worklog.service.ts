// Daily Log and MIS (PRD 1.5 daily log; same rules as SySpree's Loop app).
// Everyone logs their own work: one line per piece of work with the time it took. A day is "filled"
// at 8 hours (4 on a half-day leave). Team Leaders see their team's MIS; Admin sees everyone's.
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@opshub/db';
import { maskBody, present, scopesFor, type Scope } from '@opshub/policy';
import {
  DEFAULT_TIMEZONE,
  MIS_FULL_DAY_MINUTES,
  addDays,
  dayDate,
  isWorkingDay,
  todayIn,
  ymd,
  type MisRangeQuery,
  type MisRemindInput,
  type UpdateWorkLogInput,
  type WorkLogInput,
} from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { LeaveService } from '../leave/leave.service';
import { NotifyService } from '../notifications/notify.service';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../policy/scopes';
import { TasksService } from '../tasks/tasks.service';
import { MisDayDto, MisOptionsDto, MisPersonDto, MisRemindDto, MisTeamDto, WorkLogDto, WorkLogResultDto } from '../work/dtos';
import { buildMisXlsx, misFileName, type MisRow } from './mis-xlsx';

const LOG_INCLUDE = {
  user: { select: { name: true } },
  client: { select: { companyName: true } },
  activity: { select: { name: true } },
  product: { select: { name: true } },
} satisfies Prisma.WorkLogInclude;
type LogRow = Prisma.WorkLogGetPayload<{ include: typeof LOG_INCLUDE }>;

const scrub = (s: string | null | undefined) => (s ? maskBody(s).trim() || null : null);
const HALF_DAY = MIS_FULL_DAY_MINUTES / 2;

interface DayFacts {
  leave: Map<string, 'leave' | 'half'>;
  /** One-day leave the person marked themselves on the Daily Log (they may undo it). */
  ownMarks: Set<string>;
  holidays: Set<string>;
}

@Injectable()
export class WorkLogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly tasks: TasksService,
    private readonly leave: LeaveService,
    private readonly notify: NotifyService,
  ) {}

  present(l: LogRow) {
    return present(WorkLogDto, {
      id: l.id,
      userId: l.userId,
      userName: l.user.name,
      date: ymd(l.date),
      clientId: l.clientId,
      clientName: l.client?.companyName ?? null,
      projectId: l.projectId,
      taskId: l.taskId,
      title: l.title,
      notes: l.notes,
      activityId: l.activityId,
      activityName: l.activity?.name ?? null,
      productId: l.productId,
      productName: l.product?.name ?? null,
      minutes: l.minutes,
      qty: l.qty,
      statusType: l.statusType,
      createdAt: l.createdAt,
    });
  }

  private async tz(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
    return u?.timezone ?? DEFAULT_TIMEZONE;
  }

  /** Lists for the form; the client picker only for people who may see client names. */
  async options(v: AuthedViewer) {
    const [activities, products, team] = await Promise.all([
      this.prisma.misActivity.findMany({ where: { active: true }, orderBy: [{ sort: 'asc' }, { name: 'asc' }], select: { id: true, name: true } }),
      this.prisma.misProduct.findMany({ where: { active: true }, orderBy: [{ sort: 'asc' }, { name: 'asc' }], select: { id: true, name: true, department: true } }),
      v.teamId ? this.prisma.team.findUnique({ where: { id: v.teamId }, select: { department: true } }) : null,
    ]);
    const withClients = scopesFor(v.roles, 'task.assign').length > 0;
    const projects = withClients ? await this.tasks.projectOptions() : [];
    return present(MisOptionsDto, {
      activities,
      products: products.map((p) => ({ id: p.id, name: p.name })),
      defaultProductId: products.find((p) => team && p.department === team.department)?.id ?? null,
      projects: projects.map((p) => ({ id: p.data.id as string, label: p.data.label as string })),
    });
  }

  private async assertLists(activityId?: string, productId?: string) {
    if (activityId && !(await this.prisma.misActivity.findFirst({ where: { id: activityId, active: true } }))) throw Errors.validation('activityId: pick an activity from the list');
    if (productId && !(await this.prisma.misProduct.findFirst({ where: { id: productId, active: true } }))) throw Errors.validation('productId: pick a product from the list');
  }

  private async project(projectId: string | null | undefined) {
    if (!projectId) return null;
    const p = await this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true, clientId: true } });
    if (!p) throw Errors.validation('projectId: pick a client / project from the list');
    return p;
  }

  private async assertDay(userId: string, date: string) {
    if (date > todayIn(await this.tz(userId))) throw Errors.validation('date: you can only log work for today or earlier');
  }

  /**
   * Adds a line to your log. "To do" (NOT_STARTED) puts it on My tasks as your own task instead, to log
   * when you start or finish it. Work on one of your tasks moves that task to the same status.
   */
  async create(v: AuthedViewer, input: WorkLogInput) {
    await this.assertLists(input.activityId, input.productId);
    const title = scrub(input.title) ?? 'Work';
    const notes = scrub(input.notes);

    // Work you already have on My tasks (a Weekly Plan priority, say): same client and same work.
    const twin =
      !input.taskId && input.projectId
        ? await this.prisma.task.findFirst({
            where: { assigneeId: v.userId, projectId: input.projectId, parentTaskId: null, statusType: { notIn: ['DONE', 'STOPPED'] }, title: { equals: title, mode: 'insensitive' } },
            select: { id: true },
          })
        : null;

    if (input.statusType === 'NOT_STARTED') {
      if (input.taskId) throw Errors.validation('statusType: this task is already on your list');
      if (!input.projectId) throw Errors.validation('projectId: pick a client for a To do task');
      if (twin) return present(WorkLogResultDto, { entry: null, taskId: twin.id, taskStatus: 'NOT_STARTED', note: 'Already on your To do list (from your Weekly Plan or added before).' });
      const scopes = scopesFor(v.roles, 'task.create');
      if (!scopes.length && !scopesFor(v.roles, 'task.assign').length) throw Errors.forbidden('You cannot add tasks');
      const task = await this.tasks.create(v, scopes, {
        projectId: input.projectId,
        title,
        description: notes,
        assigneeId: v.userId,
        type: 'DELIVERABLE',
        priority: 'NORMAL',
        dueDate: input.date > todayIn(await this.tz(v.userId)) ? dayDate(input.date) : null,
      });
      return present(WorkLogResultDto, { entry: null, taskId: task.data.id as string, taskStatus: 'NOT_STARTED', note: 'Added to My tasks. Log the time when you start or finish it.' });
    }

    if (input.minutes < 1) throw Errors.validation('minutes: add the time you spent');
    await this.assertDay(v.userId, input.date);
    let projectId = input.projectId ?? null;
    let task: { id: string; projectId: string; statusType: string; assigneeId: string | null } | null = null;
    const taskId = input.taskId ?? twin?.id;
    if (taskId) {
      task = await this.prisma.task.findUnique({ where: { id: taskId }, select: { id: true, projectId: true, statusType: true, assigneeId: true } });
      if (!task || task.assigneeId !== v.userId) throw Errors.validation('taskId: you can only log work on your own tasks');
      projectId = task.projectId;
    }
    const project = await this.project(projectId);
    const row = await this.prisma.workLog.create({
      data: {
        userId: v.userId,
        date: dayDate(input.date),
        projectId: project?.id ?? null,
        clientId: project?.clientId ?? null,
        taskId: task?.id ?? null,
        title,
        notes,
        activityId: input.activityId,
        productId: input.productId,
        minutes: input.minutes,
        qty: input.qty,
        statusType: input.statusType,
      },
      include: LOG_INCLUDE,
    });

    // The task follows the log: In progress or Done (Loop "Task X is now Done").
    let taskStatus: string | null = task?.statusType ?? null;
    let note: string | null = null;
    if (task && task.statusType !== input.statusType && !['DONE', 'STOPPED'].includes(task.statusType)) {
      try {
        await this.tasks.update(v, scopesFor(v.roles, 'task.update'), task.id, { statusType: input.statusType });
        taskStatus = input.statusType;
      } catch (e) {
        note = e instanceof Error ? `Logged. The task did not move: ${e.message}` : 'Logged. The task did not move.';
      }
    }
    return present(WorkLogResultDto, { entry: this.present(row), taskId: task?.id ?? null, taskStatus, note });
  }

  private async own(v: AuthedViewer, id: string) {
    const row = await this.prisma.workLog.findFirst({ where: { id, userId: v.userId } });
    if (!row) throw Errors.notFound('Log entry');
    return row;
  }

  async update(v: AuthedViewer, id: string, input: UpdateWorkLogInput) {
    const before = await this.own(v, id);
    await this.assertLists(input.activityId, input.productId);
    if (input.date) await this.assertDay(v.userId, input.date);
    const data: Prisma.WorkLogUncheckedUpdateInput = {};
    if (input.date) data.date = dayDate(input.date);
    if (input.title !== undefined) data.title = scrub(input.title) ?? before.title;
    if (input.notes !== undefined) data.notes = scrub(input.notes);
    if (input.activityId) data.activityId = input.activityId;
    if (input.productId) data.productId = input.productId;
    if (input.minutes !== undefined) data.minutes = input.minutes;
    if (input.qty !== undefined) data.qty = input.qty;
    if (input.statusType) data.statusType = input.statusType;
    if (input.projectId !== undefined && !before.taskId) {
      const p = await this.project(input.projectId);
      data.projectId = p?.id ?? null;
      data.clientId = p?.clientId ?? null;
    }
    const row = await this.prisma.workLog.update({ where: { id }, data, include: LOG_INCLUDE });
    return this.present(row);
  }

  async remove(v: AuthedViewer, id: string) {
    await this.own(v, id);
    await this.prisma.workLog.delete({ where: { id } });
  }

  rows(where: Prisma.WorkLogWhereInput) {
    return this.prisma.workLog.findMany({ where, include: LOG_INCLUDE, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] });
  }

  async mine(v: AuthedViewer, from: string, to: string) {
    const rows = await this.rows({ userId: v.userId, date: { gte: dayDate(from), lte: dayDate(to) } });
    return rows.map((r) => this.present(r));
  }

  /** Leave days (full or half) and office holidays for these people in the range. */
  async dayFacts(users: Array<{ id: string; location: string }>, from: string, to: string): Promise<Map<string, DayFacts>> {
    const start = dayDate(from);
    const end = dayDate(to);
    const [leaves, holidays] = await Promise.all([
      this.prisma.leave.findMany({ where: { userId: { in: users.map((u) => u.id) }, status: 'APPROVED', startDate: { lte: end }, endDate: { gte: start } } }),
      this.prisma.holiday.findMany({ where: { date: { gte: start, lte: end }, location: { in: [...new Set(users.map((u) => u.location))] } } }),
    ]);
    const out = new Map<string, DayFacts>();
    for (const u of users) {
      const leave = new Map<string, 'leave' | 'half'>();
      const ownMarks = new Set<string>();
      for (const l of leaves.filter((x) => x.userId === u.id)) {
        for (let d = l.startDate; d <= l.endDate; d = addDays(d, 1)) leave.set(ymd(d), l.halfDay ? 'half' : 'leave');
        // Your own Daily Log mark; an approved request is not one (it has an approver).
        if (l.createdById === u.id && !l.decidedById && l.startDate.getTime() === l.endDate.getTime()) ownMarks.add(ymd(l.startDate));
      }
      out.set(u.id, { leave, ownMarks, holidays: new Set(holidays.filter((h) => h.location === u.location).map((h) => ymd(h.date))) });
    }
    return out;
  }

  dayState(day: string, today: string, minutes: number, facts: DayFacts | undefined) {
    const off = facts?.leave.get(day);
    if (day > today) return { state: 'future' as const, target: 0 };
    if (facts?.holidays.has(day)) return { state: 'holiday' as const, target: 0 };
    if (!isWorkingDay(day)) return { state: 'weekend' as const, target: 0 };
    if (off === 'leave') return { state: 'leave' as const, target: 0 };
    const target = off === 'half' ? HALF_DAY : MIS_FULL_DAY_MINUTES;
    if (minutes >= target) return { state: 'filled' as const, target };
    if (minutes > 0) return { state: 'short' as const, target };
    return { state: off === 'half' ? ('half' as const) : ('missing' as const), target };
  }

  private daysIn(from: string, to: string) {
    const out: string[] = [];
    for (let d = dayDate(from); d <= dayDate(to) && out.length < 400; d = addDays(d, 1)) out.push(ymd(d));
    return out;
  }

  /** The row of days on the Daily Log: hours logged, and filled / short / not filled / leave. */
  async days(v: AuthedViewer, from: string, to: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: v.userId }, select: { id: true, location: true, timezone: true } });
    const today = todayIn(user.timezone);
    const [logs, facts] = await Promise.all([
      this.prisma.workLog.groupBy({ by: ['date'], where: { userId: v.userId, date: { gte: dayDate(from), lte: dayDate(to) } }, _sum: { minutes: true }, _count: { _all: true } }),
      this.dayFacts([user], from, to),
    ]);
    const per = new Map(logs.map((l) => [ymd(l.date), { minutes: l._sum.minutes ?? 0, entries: l._count._all }]));
    return this.daysIn(from, to).map((date) => {
      const m = per.get(date) ?? { minutes: 0, entries: 0 };
      const f = facts.get(user.id);
      return present(MisDayDto, { date, minutes: m.minutes, entries: m.entries, ownMark: f?.ownMarks.has(date) ?? false, ...this.dayState(date, today, m.minutes, f) });
    });
  }

  /** Loop "Mark as leave": your own day with nothing logged, full or half. HR sees it on Leave. */
  async markLeave(v: AuthedViewer, date: string, half: boolean) {
    await this.assertDay(v.userId, date);
    if (!isWorkingDay(date)) throw Errors.validation('date: that is not a working day');
    if (!half && (await this.prisma.workLog.count({ where: { userId: v.userId, date: dayDate(date) } }))) {
      throw Errors.conflict('You logged work that day. Remove it first, or mark a half day.');
    }
    await this.leave.create(v, { userId: v.userId, startDate: date, endDate: date, halfDay: half, kind: 'UNPLANNED' });
    return (await this.days(v, date, date))[0]!;
  }

  /** Undo your own one-day mark. Leave HR recorded stays; ask HR to change it. */
  async unmarkLeave(v: AuthedViewer, date: string) {
    const d = dayDate(date);
    const leave = await this.prisma.leave.findFirst({ where: { userId: v.userId, createdById: v.userId, status: 'APPROVED', decidedById: null, startDate: d, endDate: d } });
    if (!leave) throw Errors.notFound('Leave you marked for that day');
    await this.leave.removeOwnMark(v, leave.id);
    return (await this.days(v, date, date))[0]!;
  }

  /** People whose MIS the viewer may see, in SQL. */
  async peopleWhere(v: AuthedViewer, scopes: Scope[], q: Pick<MisRangeQuery, 'teamId' | 'userId'>): Promise<Prisma.UserWhereInput> {
    const and: Prisma.UserWhereInput[] = [{ active: true }];
    if (!scopes.includes('ALL')) {
      if (!scopes.includes('OWN_TEAM')) throw Errors.forbidden();
      and.push({ OR: [{ teamId: { in: await this.scopes.teamIds(v) } }, { id: v.userId }] });
    }
    if (q.teamId) and.push({ teamId: q.teamId });
    if (q.userId) and.push({ id: q.userId });
    return { AND: and };
  }

  private async teamData(v: AuthedViewer, scopes: Scope[], q: MisRangeQuery) {
    const users = await this.prisma.user.findMany({
      where: await this.peopleWhere(v, scopes, q),
      select: { id: true, name: true, location: true, team: { select: { name: true } } },
      orderBy: { name: 'asc' },
    });
    const ids = users.map((u) => u.id);
    const [rows, facts] = await Promise.all([
      this.rows({ userId: { in: ids }, date: { gte: dayDate(q.from), lte: dayDate(q.to) } }),
      this.dayFacts(users, q.from, q.to),
    ]);
    return { users, rows, facts };
  }

  /** Team MIS: who filled it, who did not, and every entry. */
  async team(v: AuthedViewer, scopes: Scope[], q: MisRangeQuery) {
    const { users, rows, facts } = await this.teamData(v, scopes, q);
    const today = todayIn(DEFAULT_TIMEZONE);
    const days = this.daysIn(q.from, q.to);
    const people = users.map((u) => {
      const mine = rows.filter((r) => r.userId === u.id);
      const per = new Map<string, number>();
      for (const r of mine) per.set(ymd(r.date), (per.get(ymd(r.date)) ?? 0) + r.minutes);
      const states = days.map((d) => ({ d, ...this.dayState(d, today, per.get(d) ?? 0, facts.get(u.id)) }));
      return present(MisPersonDto, {
        userId: u.id,
        name: u.name,
        teamName: u.team?.name ?? null,
        entries: mine.length,
        minutes: mine.reduce((t, r) => t + r.minutes, 0),
        filledDays: states.filter((s) => s.state === 'filled' || s.state === 'short').length,
        missingDays: states.filter((s) => s.state === 'missing' || s.state === 'half').map((s) => s.d),
        shortDays: states.filter((s) => s.state === 'short').map((s) => s.d),
      });
    });
    return present(MisTeamDto, { people, entries: rows.map((r) => this.present(r)) });
  }

  /** Alerts the people whose Daily Log is not complete that day. A second press replaces the first alert. */
  async remind(v: AuthedViewer, scopes: Scope[], input: MisRemindInput) {
    const today = todayIn(DEFAULT_TIMEZONE);
    if (input.date > today) throw Errors.validation('date: that day has not come yet');
    const { users, rows, facts } = await this.teamData(v, scopes, { from: input.date, to: input.date, userId: input.userId });
    if (input.userId && !users.length) throw Errors.notFound('Person');
    const behind = users.filter((u) => {
      const minutes = rows.filter((r) => r.userId === u.id).reduce((t, r) => t + r.minutes, 0);
      return u.id !== v.userId && ['missing', 'short', 'half'].includes(this.dayState(input.date, today, minutes, facts.get(u.id)).state);
    });
    const day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(dayDate(input.date));
    await this.notify.notify(
      behind.map((u) => u.id),
      { kind: 'LOG_REMINDER', title: `Please fill your Daily Log for ${day}`, body: `${v.name} asked. It takes a minute or two.`, link: `/daily-log?day=${input.date}`, dedupeKey: `log-remind:${input.date}` },
      v.userId,
    );
    return present(MisRemindDto, { reminded: behind.map((u) => u.id) });
  }

  private toRows(rows: LogRow[]): MisRow[] {
    return rows.map((l) => ({
      client: l.client?.companyName ?? 'No client',
      product: l.product?.name ?? '',
      person: l.user.name,
      activity: l.activity?.name ?? '',
      qty: l.qty,
      date: ymd(l.date),
      minutes: l.minutes,
      comments: [l.title, l.notes].filter(Boolean).join(' - '),
    }));
  }

  /** Your own MIS file, e.g. "Manoj Member MIS - 10th December 2026.xlsx". */
  async exportMine(v: AuthedViewer, from: string, to: string) {
    const rows = await this.rows({ userId: v.userId, date: { gte: dayDate(from), lte: dayDate(to) } });
    return { bytes: buildMisXlsx(this.toRows(rows)), name: misFileName(v.name, from, to) };
  }

  /** Team MIS file for the people the viewer may see. */
  async exportTeam(v: AuthedViewer, scopes: Scope[], q: MisRangeQuery) {
    const { users, rows } = await this.teamData(v, scopes, q);
    let who = 'Team';
    if (q.userId) who = users[0]?.name ?? 'Team';
    else if (q.teamId) {
      const t = await this.prisma.team.findUnique({ where: { id: q.teamId }, select: { name: true } });
      if (t) who = /team$/i.test(t.name.trim()) ? t.name : `${t.name} Team`;
    }
    return { bytes: buildMisXlsx(this.toRows(rows)), name: misFileName(who, q.from, q.to) };
  }
}
