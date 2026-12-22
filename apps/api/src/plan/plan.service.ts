// Weekly Plan (PRD 1.5 weekly plan; same rules as SySpree's Loop app).
// Each person plans their own week: one priority per line, on a day or "any day this week". A priority
// on a client project is also their own To do task, due on its day (or the last working day), and the
// plan shows that task's status. When it is done, the next step can be handed to a team queue or a
// person ("Assign to Web"). Team Leaders see their team's plans; Admin sees everyone's.
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@opshub/db';
import { maskBody, present, scopesFor, type Scope } from '@opshub/policy';
import {
  DEFAULT_TIMEZONE,
  addDays,
  dayDate,
  lastWorkingDay,
  mondayOf,
  todayIn,
  workingDaysOf,
  ymd,
  type PlanHandoffInput,
  type PlanItemInput,
  type UpdatePlanItemInput,
} from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../policy/scopes';
import { inTeams } from '../policy/team-membership';
import { TasksService } from '../tasks/tasks.service';
import { MyPlanDto, PlanItemDto, TeamPlanPersonDto } from '../work/dtos';

const ITEM_INCLUDE = {
  project: { select: { client: { select: { companyName: true } } } },
  task: { select: { id: true, statusType: true } },
  handoffTask: { select: { id: true, statusType: true, queuedAt: true, assignee: { select: { name: true } }, teamId: true } },
} satisfies Prisma.PlanItemInclude;
type ItemRow = Prisma.PlanItemGetPayload<{ include: typeof ITEM_INCLUDE }> & { handoffTeam?: string | null };

const OPEN = ['NOT_STARTED', 'ACTIVE', 'WAITING_ON_CLIENT', 'ON_HOLD'] as const;
const DONE = ['DONE', 'STOPPED'];
const PLAN_NOTE = 'Weekly plan · week of ';
const formatDay = (day: string) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(dayDate(day));
const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const teamWord = (name: string) => (/team$/i.test(name.trim()) ? name : `${name} team`);

@Injectable()
export class PlanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly tasks: TasksService,
  ) {}

  private async today(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
    return todayIn(u?.timezone ?? DEFAULT_TIMEZONE);
  }

  private week(weekOf: string) {
    const monday = mondayOf(weekOf);
    if (monday !== weekOf) throw Errors.validation('week: must be a Monday');
    return { monday, days: workingDaysOf(monday), last: lastWorkingDay(monday) };
  }

  private assertDay(day: string | null | undefined, days: string[]) {
    if (day && !days.includes(day)) throw Errors.validation('day: pick a working day of that week');
  }

  /** Minutes in the MIS this week for each priority: work logged on its task, or the same client and work. */
  private async minutes(userIds: string[], monday: string, items: ItemRow[]) {
    const logs = await this.prisma.workLog.findMany({
      where: { userId: { in: userIds }, date: { gte: dayDate(monday), lte: addDays(dayDate(monday), 6) } },
      select: { userId: true, taskId: true, projectId: true, title: true, minutes: true },
    });
    const out = new Map<string, number>();
    for (const it of items) {
      const t = norm(it.title);
      const m = logs
        .filter((l) => l.userId === it.userId && ((it.taskId && l.taskId === it.taskId) || (!l.taskId && l.projectId === it.projectId && norm(l.title) === t)))
        .reduce((n, l) => n + l.minutes, 0);
      out.set(it.id, m);
    }
    return out;
  }

  private present(it: ItemRow, minutes: number, today: string) {
    const status = it.task?.statusType ?? it.statusType;
    const done = status === 'DONE';
    const over = today > lastWorkingDay(ymd(it.weekOf));
    const state = done ? 'done' : minutes > 0 || status === 'ACTIVE' ? 'wip' : over ? 'missed' : 'open';
    const h = it.handoffTask;
    return present(PlanItemDto, {
      id: it.id,
      userId: it.userId,
      weekOf: ymd(it.weekOf),
      day: it.day ? ymd(it.day) : null,
      projectId: it.projectId,
      clientName: it.project?.client.companyName ?? null,
      title: it.title,
      taskId: it.taskId,
      statusType: status,
      state,
      minutes,
      handoff: h
        ? { taskId: h.id, toName: h.assignee?.name ?? (it.handoffTeam ? teamWord(it.handoffTeam) : 'A team'), waiting: !h.assignee && !!h.queuedAt, statusType: h.statusType }
        : null,
    });
  }

  private async rows(where: Prisma.PlanItemWhereInput): Promise<ItemRow[]> {
    const rows = await this.prisma.planItem.findMany({ where, include: ITEM_INCLUDE, orderBy: [{ day: { sort: 'asc', nulls: 'last' } }, { sort: 'asc' }, { createdAt: 'asc' }] });
    return this.withTeams(rows);
  }

  /** Name of the team a hand-off went to. */
  private async withTeams(rows: ItemRow[]): Promise<ItemRow[]> {
    const ids = [...new Set(rows.map((r) => r.handoffTask?.teamId).filter((x): x is string => !!x))];
    const teams = ids.length ? await this.prisma.team.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    const names = new Map(teams.map((t) => [t.id, t.name]));
    return rows.map((r) => ({ ...r, handoffTeam: r.handoffTask?.teamId ? (names.get(r.handoffTask.teamId) ?? null) : null }));
  }

  async mine(v: AuthedViewer, weekOf: string) {
    const { monday, days, last } = this.week(weekOf);
    const today = await this.today(v.userId);
    const [items, prev] = await Promise.all([
      this.rows({ userId: v.userId, weekOf: dayDate(monday) }),
      this.rows({ userId: v.userId, weekOf: dayDate(ymd(addDays(dayDate(monday), -7))) }),
    ]);
    const mins = await this.minutes([v.userId], monday, items);
    const carried = new Set(items.map((i) => i.taskId ?? `${i.projectId}|${norm(i.title)}`));
    const leftLastWeek = prev.filter((p) => (p.task?.statusType ?? p.statusType) !== 'DONE' && p.task?.statusType !== 'STOPPED' && !carried.has(p.taskId ?? `${p.projectId}|${norm(p.title)}`)).length;
    const planned = items.map((i) => i.taskId).filter((x): x is string => !!x);
    const dueNotPlanned = await this.prisma.task.count({
      where: { assigneeId: v.userId, parentTaskId: null, statusType: { in: [...OPEN] }, dueDate: { lte: dayDate(last) }, id: { notIn: planned } },
    });
    return present(MyPlanDto, {
      weekOf: monday,
      days,
      lastDay: last,
      items: items.map((i) => this.present(i, mins.get(i.id) ?? 0, today)),
      leftLastWeek,
      dueNotPlanned,
    });
  }

  private async own(v: AuthedViewer, id: string) {
    const it = await this.prisma.planItem.findFirst({ where: { id, userId: v.userId }, include: ITEM_INCLUDE });
    if (!it) throw Errors.notFound('Priority');
    return (await this.withTeams([it]))[0]!;
  }

  private async one(v: AuthedViewer, id: string) {
    const it = await this.own(v, id);
    const mins = await this.minutes([v.userId], ymd(it.weekOf), [it]);
    return this.present(it, mins.get(it.id) ?? 0, await this.today(v.userId));
  }

  /** Your own open task for the same work on the same project, so a priority does not make a second one. */
  private twin(userId: string, projectId: string, title: string) {
    return this.prisma.task.findFirst({
      where: { assigneeId: userId, projectId, parentTaskId: null, statusType: { in: [...OPEN] }, title: { equals: title.trim(), mode: 'insensitive' } },
      select: { id: true },
    });
  }

  async add(v: AuthedViewer, input: PlanItemInput) {
    const { monday, days, last } = this.week(input.weekOf);
    this.assertDay(input.day, days);
    const today = await this.today(v.userId);
    if (last < today) throw Errors.validation('weekOf: that week is over');
    const title = maskBody(input.title).trim();
    const projectId = input.projectId ?? null;
    if (projectId && !(await this.prisma.project.findFirst({ where: { id: projectId, statusType: { notIn: ['DONE', 'STOPPED'] }, client: { status: 'ACTIVE' } } }))) {
      throw Errors.validation('projectId: pick an open project of an active client');
    }
    const day = input.day ?? null;
    const same = await this.prisma.planItem.findFirst({
      where: { userId: v.userId, weekOf: dayDate(monday), projectId, title: { equals: title, mode: 'insensitive' }, day: day ? dayDate(day) : null },
    });
    if (same) throw Errors.conflict('This is already in your plan for that day');

    let taskId: string | null = null;
    if (projectId) {
      taskId = (await this.twin(v.userId, projectId, title))?.id ?? null;
      if (!taskId) {
        const scopes = scopesFor(v.roles, 'task.create');
        if (!scopes.length) throw Errors.forbidden('You cannot add client tasks; plan it as No client');
        const task = await this.tasks.create(
          v,
          scopes,
          { projectId, title: title.slice(0, 200), type: 'DELIVERABLE', priority: 'NORMAL', assigneeId: v.userId, dueDate: dayDate(day ?? last), description: `${PLAN_NOTE}${formatDay(monday)}` },
          null,
          { fromPlan: true },
        );
        taskId = task.data.id as string;
      }
    }
    const count = await this.prisma.planItem.count({ where: { userId: v.userId, weekOf: dayDate(monday) } });
    const row = await this.prisma.planItem.create({
      data: { userId: v.userId, weekOf: dayDate(monday), day: day ? dayDate(day) : null, projectId, title, taskId, sort: count },
    });
    return this.one(v, row.id);
  }

  async update(v: AuthedViewer, id: string, input: UpdatePlanItemInput) {
    const it = await this.own(v, id);
    const monday = ymd(it.weekOf);
    const { days, last } = this.week(monday);
    if (input.day !== undefined) this.assertDay(input.day, days);
    const data: Prisma.PlanItemUncheckedUpdateInput = {};
    if (input.day !== undefined) data.day = input.day ? dayDate(input.day) : null;
    if (input.title !== undefined) data.title = maskBody(input.title).trim();

    if (it.taskId) {
      const task = await this.prisma.task.findUniqueOrThrow({ where: { id: it.taskId }, select: { createdById: true, statusType: true, description: true } });
      const mine = task.createdById === v.userId && (task.description ?? '').startsWith(PLAN_NOTE);
      // Moving a priority to another day moves its own To do's due date with it.
      if (input.day !== undefined && mine && !DONE.includes(task.statusType)) {
        await this.prisma.task.update({ where: { id: it.taskId }, data: { dueDate: dayDate(input.day ?? last) } });
      }
      if (input.title !== undefined && mine) await this.prisma.task.update({ where: { id: it.taskId }, data: { title: String(data.title).slice(0, 200) } });
      if (input.statusType && input.statusType !== task.statusType) {
        await this.tasks.update(v, scopesFor(v.roles, 'task.update'), it.taskId, { statusType: input.statusType });
      }
    } else if (input.statusType) {
      data.statusType = input.statusType;
    }
    if (Object.keys(data).length) await this.prisma.planItem.update({ where: { id }, data });
    return this.one(v, id);
  }

  /**
   * Removes a priority. Its own To do goes too if nothing happened on it yet (not started, no time,
   * comments, files or subtasks); otherwise the task stays on My tasks.
   */
  async remove(v: AuthedViewer, id: string) {
    const it = await this.own(v, id);
    await this.prisma.planItem.delete({ where: { id } });
    if (!it.taskId) return;
    const t = await this.prisma.task.findUnique({
      where: { id: it.taskId },
      select: {
        createdById: true,
        statusType: true,
        progressPct: true,
        description: true,
        _count: { select: { workLogs: true, comments: true, attachments: true, checklist: true, planItems: true, planHandoffs: true } },
      },
    });
    if (!t || t.createdById !== v.userId || t.statusType !== 'NOT_STARTED' || t.progressPct > 0 || !(t.description ?? '').startsWith(PLAN_NOTE)) return;
    const c = t._count;
    if (c.workLogs || c.comments || c.attachments || c.checklist || c.planItems || c.planHandoffs) return;
    const linked = await Promise.all([
      this.prisma.task.count({ where: { OR: [{ parentTaskId: it.taskId }, { dependsOnId: it.taskId }] } }),
      this.prisma.communication.count({ where: { taskId: it.taskId } }),
    ]);
    if (linked.some(Boolean)) return;
    await this.prisma.$transaction([
      this.prisma.notification.deleteMany({ where: { link: `/tasks/${it.taskId}` } }),
      this.prisma.activityLog.deleteMany({ where: { taskId: it.taskId } }),
      this.prisma.task.delete({ where: { id: it.taskId } }),
    ]);
  }

  /** Last week's unfinished priorities move to this week (any day); their own To do moves its due date. */
  async carryOver(v: AuthedViewer, weekOf: string) {
    const { monday, last } = this.week(weekOf);
    const prevMonday = ymd(addDays(dayDate(monday), -7));
    const [prev, now] = await Promise.all([this.rows({ userId: v.userId, weekOf: dayDate(prevMonday) }), this.rows({ userId: v.userId, weekOf: dayDate(monday) })]);
    const have = new Set(now.map((i) => i.taskId ?? `${i.projectId}|${norm(i.title)}`));
    let sort = now.length;
    for (const p of prev) {
      const status = p.task?.statusType ?? p.statusType;
      const key = p.taskId ?? `${p.projectId}|${norm(p.title)}`;
      if (status === 'DONE' || status === 'STOPPED' || have.has(key)) continue;
      have.add(key);
      await this.prisma.planItem.create({ data: { userId: v.userId, weekOf: dayDate(monday), day: null, projectId: p.projectId, title: p.title, taskId: p.taskId, statusType: p.statusType, sort: sort++ } });
      if (p.taskId) {
        const t = await this.prisma.task.findUnique({ where: { id: p.taskId }, select: { createdById: true, description: true } });
        if (t?.createdById === v.userId && (t.description ?? '').startsWith(PLAN_NOTE)) {
          await this.prisma.task.update({ where: { id: p.taskId }, data: { dueDate: dayDate(last), description: `${PLAN_NOTE}${formatDay(monday)}` } });
        }
      }
    }
    return this.mine(v, monday);
  }

  /** "Assign to Web": once a priority is done, hand the next step to a team queue or a person. */
  async handoff(v: AuthedViewer, id: string, input: PlanHandoffInput) {
    const it = await this.own(v, id);
    if ((it.task?.statusType ?? it.statusType) !== 'DONE') throw Errors.invalidState('Finish your part first: set the priority to Done');
    if (!it.projectId) throw Errors.validation('Pick a client for this priority first; tasks belong to a client project');
    if (it.handoffTaskId) throw Errors.conflict('The next step is already handed on');
    const task = await this.tasks.create(v, scopesFor(v.roles, 'task.create'), {
      projectId: it.projectId,
      title: (input.title ?? it.title).slice(0, 200),
      type: 'DELIVERABLE',
      priority: 'NORMAL',
      description: input.description ?? `Next step from ${v.name}'s weekly plan`,
      dueDate: input.dueDate ?? null,
      ...(input.teamId ? { teamId: input.teamId, queue: true } : { assigneeId: input.assigneeId }),
    });
    await this.prisma.planItem.update({ where: { id }, data: { handoffTaskId: task.data.id as string } });
    return this.one(v, id);
  }

  /** Team view: plans of the people the viewer may see (mis.read: own team, or everyone for Admin). */
  async team(v: AuthedViewer, scopes: Scope[], weekOf: string, teamId?: string) {
    const { monday } = this.week(weekOf);
    const and: Prisma.UserWhereInput[] = [{ active: true }];
    if (!scopes.includes('ALL')) {
      if (!scopes.includes('OWN_TEAM')) throw Errors.forbidden();
      and.push({ OR: [inTeams(await this.scopes.teamIds(v)), { id: v.userId }] });
    }
    if (teamId) and.push(inTeams([teamId]));
    const users = await this.prisma.user.findMany({ where: { AND: and }, select: { id: true, name: true, team: { select: { name: true } } }, orderBy: { name: 'asc' } });
    const items = await this.rows({ userId: { in: users.map((u) => u.id) }, weekOf: dayDate(monday) });
    const mins = await this.minutes(users.map((u) => u.id), monday, items);
    const today = todayIn(DEFAULT_TIMEZONE);
    return users.map((u) =>
      present(TeamPlanPersonDto, {
        userId: u.id,
        name: u.name,
        teamName: u.team?.name ?? null,
        items: items.filter((i) => i.userId === u.id).map((i) => this.present(i, mins.get(i.id) ?? 0, today)),
      }),
    );
  }
}
