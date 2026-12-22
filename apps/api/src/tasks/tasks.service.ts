import { Injectable } from '@nestjs/common';
import type { Prisma, Task, TaskSource } from '@opshub/db';
import { maskBody, present, scopesFor, type Scope } from '@opshub/policy';
import {
  DEFAULT_TIMEZONE,
  DEPARTMENT_LABELS,
  MEMBER_TASK_FIELDS,
  dayDate,
  isWorkingDay,
  mondayOf,
  todayIn,
  type CreateTaskInput,
  type ListTasksQuery,
  type MyTasksQuery,
  type ReassignTaskInput,
  type UpdateTaskInput,
} from '@opshub/shared';
import { ActivityService } from '../common/activity.service';
import { DirectoryService } from '../common/directory.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { BillingService } from '../billing/billing.service';
import { CredentialsService } from '../credentials/credentials.service';
import { MessagesQueries } from '../inbox/messages';
import { NotifyService } from '../notifications/notify.service';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../policy/scopes';
import { OPEN_STATUSES } from '../projects/projects.queries';
import { presentActivity, presentAttachment, presentChecklistItem, presentComment, presentTaskDetail, TaskProjectOptionDto, TaskSummaryDto } from '../work/dtos';
import { TASK_INCLUDE, TasksQueries } from './tasks.queries';

const CLOSED = ['DONE', 'STOPPED'];

/** What the viewer may edit on a task they can reach, for the UI and for enforcement. */
function editableFields(scopes: Scope[]): 'all' | readonly string[] {
  return scopes.some((s) => s === 'ALL' || s === 'OWN_TEAM' || s === 'OWN_CLIENTS') ? 'all' : MEMBER_TASK_FIELDS;
}

function ymdInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly queries: TasksQueries,
    private readonly activity: ActivityService,
    private readonly directory: DirectoryService,
    private readonly credentials: CredentialsService,
    private readonly messages: MessagesQueries,
    private readonly billing: BillingService,
    private readonly notify: NotifyService,
  ) {}

  /** PRD 5.3 "assignments": the new assignee hears about it (not when they took it themselves). */
  async notifyAssigned(actorId: string, taskId: string) {
    const t = await this.prisma.task.findUnique({ where: { id: taskId }, include: { project: { include: { client: { select: { companyName: true } } } } } });
    if (!t?.assigneeId || t.assigneeId === actorId) return;
    const actor = (await this.directory.names([actorId])).get(actorId) ?? 'Someone';
    await this.notify.notify([t.assigneeId], {
      kind: 'ASSIGNED',
      title: `${actor} assigned you "${t.title}"`,
      body: `${t.project.client.companyName} · ${DEPARTMENT_LABELS[t.project.department]}${t.dueDate ? `, due ${t.dueDate.toISOString().slice(0, 10)}` : ''}`,
      link: `/tasks/${t.id}`,
      dedupeKey: `assigned:${t.id}`,
    }, actorId);
  }

  async list(v: AuthedViewer, scopes: Scope[], q: ListTasksQuery) {
    const project: Prisma.ProjectWhereInput = {
      ...(q.department ? { department: q.department } : {}),
      ...(q.clientId ? { clientId: q.clientId } : {}),
    };
    const where: Prisma.TaskWhereInput = {
      projectId: q.projectId,
      assigneeId: q.assigneeId,
      priority: q.priority,
      ...(q.topLevel ? { parentTaskId: null } : {}),
      ...(Object.keys(project).length ? { project } : {}),
      ...(q.search
        ? {
            OR: [
              { title: { contains: q.search, mode: 'insensitive' } },
              { project: { client: { companyName: { contains: q.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
      ...(q.dueFrom || q.dueTo
        ? { dueDate: { ...(q.dueFrom ? { gte: new Date(`${q.dueFrom}T00:00:00.000Z`) } : {}), ...(q.dueTo ? { lte: new Date(`${q.dueTo}T00:00:00.000Z`) } : {}) } }
        : {}),
      statusType: q.statusType ?? (q.open === undefined ? undefined : q.open ? { in: [...OPEN_STATUSES] } : { in: ['DONE', 'STOPPED'] }),
    };
    // Ordered in SQL so the limit keeps the right rows (the import brings thousands of tasks).
    const due: Prisma.TaskOrderByWithRelationInput = { dueDate: { sort: 'asc', nulls: 'last' } };
    const orderBy: Prisma.TaskOrderByWithRelationInput[] =
      q.sort === 'due' ? [due, { priority: 'asc' }, { id: 'asc' }]
      : q.sort === 'recent' ? [{ createdAt: 'desc' }, { id: 'asc' }]
      : [{ priority: 'asc' }, due, { id: 'asc' }];
    return this.queries.present(await this.queries.ordered(v, scopes, where, orderBy, q.limit));
  }

  /** PRD user story: my tasks for today and this week, by priority then due date. */
  async mine(v: AuthedViewer, q: MyTasksQuery) {
    if (q.view) return this.queries.present(await this.myView(v, q.view));
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: v.userId } });
    const today = new Date(`${ymdInZone(new Date(), user.timezone)}T00:00:00.000Z`);
    const dow = today.getUTCDay(); // 0 Sunday
    const end = q.range === 'today' ? today : new Date(today.getTime() + ((7 - dow) % 7) * 86_400_000);
    const rows = await this.queries.rows(v, ['ASSIGNED'], {
      assigneeId: v.userId,
      statusType: { in: [...OPEN_STATUSES] },
      OR: [
        { dueDate: { lte: end } },
        { plannedDate: { gte: today, lte: end } },
        ...(q.range === 'week' ? [{ dueDate: null, plannedDate: null }] : []),
      ],
    });
    return this.queries.present(rows);
  }

  // ---- Loop-style My tasks (PRD 1.5 team queue) ----

  /** Filters for each My tasks tab. Scope always comes from the viewer's grants, in SQL. */
  private async viewWhere(v: AuthedViewer, view: NonNullable<MyTasksQuery['view']>): Promise<{ scopes: Scope[]; where: Prisma.TaskWhereInput }> {
    const recent = new Date(Date.now() - 30 * 86_400_000);
    const open = { statusType: { in: [...OPEN_STATUSES] } };
    switch (view) {
      case 'todo':
        return { scopes: ['ASSIGNED'], where: { assigneeId: v.userId, ...open } };
      case 'done':
        return { scopes: ['ASSIGNED'], where: { assigneeId: v.userId, statusType: { in: ['DONE', 'STOPPED'] }, completedAt: { gte: recent } } };
      case 'assigned':
        return {
          scopes: ['ASSIGNED'],
          where: {
            createdById: v.userId,
            OR: [{ assigneeId: { not: v.userId } }, { assigneeId: null, queuedAt: { not: null } }],
            AND: [{ OR: [open, { completedAt: { gte: recent } }] }],
          },
        };
      case 'queue': {
        // Only teams the viewer may take from (task.claim): their own team, or the teams they lead.
        const scopes = scopesFor(v.roles, 'task.claim');
        return { scopes, where: { assigneeId: null, queuedAt: { not: null }, ...open, ...(await this.queueTeams(v, scopes)) } };
      }
    }
  }

  private async myView(v: AuthedViewer, view: NonNullable<MyTasksQuery['view']>) {
    const { scopes, where } = await this.viewWhere(v, view);
    if (scopes.length === 0) return [];
    const recentFirst = view === 'done' || view === 'assigned' || view === 'queue';
    const orderBy: Prisma.TaskOrderByWithRelationInput[] = recentFirst
      ? [{ completedAt: { sort: 'desc', nulls: 'first' } }, { queuedAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }]
      : [{ dueDate: { sort: 'asc', nulls: 'last' } }, { priority: 'asc' }, { createdAt: 'desc' }];
    return this.queries.ordered(v, scopes, where, orderBy, 300);
  }

  /** The band on My tasks: overdue and due this week (in the viewer's time zone), and tab counts. */
  async summary(v: AuthedViewer) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: v.userId } });
    const today = new Date(`${ymdInZone(new Date(), user.timezone)}T00:00:00.000Z`);
    const sunday = new Date(today.getTime() + ((7 - today.getUTCDay()) % 7) * 86_400_000);
    const count = async (view: NonNullable<MyTasksQuery['view']>, extra: Prisma.TaskWhereInput = {}) => {
      const { scopes, where } = await this.viewWhere(v, view);
      if (scopes.length === 0) return 0;
      return this.prisma.task.count({ where: { AND: [await this.scopes.taskWhere(v, scopes), where, extra] } });
    };
    const [overdue, dueThisWeek, todo, queue, assigned] = await Promise.all([
      count('todo', { dueDate: { lt: today } }),
      count('todo', { dueDate: { gte: today, lte: sunday } }),
      count('todo'),
      count('queue'),
      count('assigned', { statusType: { in: [...OPEN_STATUSES] } }),
    ]);
    return present(TaskSummaryDto, { overdue, dueThisWeek, todo, queue, assigned });
  }

  /** The queue belongs to the task's own team, not to whoever runs the project. */
  private async queueTeams(v: AuthedViewer, scopes: Scope[]): Promise<Prisma.TaskWhereInput> {
    return scopes.includes('ALL') ? {} : { teamId: { in: await this.scopes.teamIds(v) } };
  }

  /** Loop "Take it": the first person wins; anyone after is told who has it. */
  async take(v: AuthedViewer, scopes: Scope[], id: string) {
    const task = await this.prisma.task.findFirst({
      where: { AND: [{ id, queuedAt: { not: null } }, await this.queueTeams(v, scopes), await this.scopes.taskWhere(v, scopes)] },
    });
    if (!task) throw Errors.notFound('Task');
    if (CLOSED.includes(task.statusType)) throw Errors.invalidState('This task is already closed');
    const won = await this.prisma.task.updateMany({ where: { id, assigneeId: null }, data: { assigneeId: v.userId } });
    if (won.count === 0) {
      const holder = await this.prisma.task.findUniqueOrThrow({ where: { id }, include: { assignee: { select: { name: true } } } });
      throw Errors.conflict(`${holder.assignee?.name ?? 'Someone'} has already taken this task`);
    }
    await this.addToPlan(v.userId, id);
    await this.activity.log({ kind: 'TASK_TAKEN', actorId: v.userId, projectId: task.projectId, taskId: id, from: { assigneeId: null }, to: { assigneeId: v.userId } });
    const actor = await this.directory.names([v.userId]);
    await this.notify.notify([task.createdById === v.userId ? null : task.createdById], {
      kind: 'TASK_TAKEN',
      title: `${actor.get(v.userId) ?? 'Someone'} took "${task.title}"`,
      link: `/tasks/${id}`,
      dedupeKey: `taken:${id}`,
    }, v.userId);
    return this.detail(v, scopesFor(v.roles, 'task.read'), id);
  }

  /** Took the wrong one: back to the team queue. Only the person who has it. */
  async giveBack(v: AuthedViewer, id: string) {
    const task = await this.prisma.task.findFirst({ where: { id, assigneeId: v.userId, queuedAt: { not: null } } });
    if (!task) throw Errors.notFound('Task');
    if (CLOSED.includes(task.statusType)) throw Errors.invalidState('This task is already closed');
    await this.prisma.task.update({ where: { id }, data: { assigneeId: null, queuedAt: new Date() } });
    await this.dropFromPlan(v.userId, id);
    await this.activity.log({ kind: 'TASK_GIVEN_BACK', actorId: v.userId, projectId: task.projectId, taskId: id, from: { assigneeId: v.userId }, to: { assigneeId: null } });
    await this.notifyQueue(v.userId, id);
    // It is no longer theirs, but it is in their team's queue, which task.claim lets them see.
    return this.detail(v, scopesFor(v.roles, 'task.claim'), id);
  }

  /**
   * Loop: only the person who gave a task changes who it is for (a person or a team queue).
   * Admin, PMs and Team Leaders can already do this through PATCH within their scope.
   */
  async reassign(v: AuthedViewer, id: string, input: ReassignTaskInput) {
    const task = await this.prisma.task.findFirst({ where: { id, createdById: v.userId } });
    if (!task) throw Errors.notFound('Task');
    if (CLOSED.includes(task.statusType)) throw Errors.invalidState('This task is already closed');
    if (input.assigneeId) {
      const user = await this.prisma.user.findUnique({ where: { id: input.assigneeId } });
      if (!user?.active) throw Errors.validation('assigneeId: must be an active user');
      await this.prisma.task.update({ where: { id }, data: { assigneeId: user.id, teamId: user.teamId ?? task.teamId, queuedAt: null } });
    } else {
      const team = await this.prisma.team.findUnique({ where: { id: input.teamId! } });
      if (!team) throw Errors.validation('teamId: unknown team');
      await this.prisma.task.update({ where: { id }, data: { assigneeId: null, teamId: team.id, queuedAt: new Date() } });
    }
    if (task.assigneeId && task.assigneeId !== input.assigneeId) await this.dropFromPlan(task.assigneeId, id);
    if (input.assigneeId) await this.addToPlan(input.assigneeId, id);
    await this.activity.log({
      kind: 'TASK_UPDATED',
      actorId: v.userId,
      projectId: task.projectId,
      taskId: id,
      from: { assigneeId: task.assigneeId, teamId: task.teamId },
      to: { assigneeId: input.assigneeId ?? null, teamId: input.teamId ?? null },
    });
    if (input.assigneeId && input.assigneeId !== task.assigneeId) await this.notifyAssigned(v.userId, id);
    if (input.teamId) await this.notifyQueue(v.userId, id);
    return this.detail(v, scopesFor(v.roles, 'task.read'), id);
  }

  /** Open projects of active clients only: inactive and on-hold clients take no new work or time. */
  async projectOptions() {
    const rows = await this.prisma.project.findMany({
      where: { statusType: { notIn: ['DONE', 'STOPPED'] }, client: { status: 'ACTIVE' } },
      select: { id: true, department: true, client: { select: { companyName: true } }, package: { select: { name: true } }, stage: { select: { name: true } } },
      orderBy: [{ client: { companyName: 'asc' } }, { department: 'asc' }],
      take: 3000,
    });
    return rows.map((p) =>
      present(TaskProjectOptionDto, { id: p.id, department: p.department, label: `${p.client.companyName} · ${DEPARTMENT_LABELS[p.department]} · ${p.package?.name ?? p.stage.name}` }),
    );
  }

  /** Everyone in the task's team (members and the leader) hears about a new queue task. */
  private async notifyQueue(actorId: string, taskId: string) {
    const t = await this.prisma.task.findUniqueOrThrow({ where: { id: taskId }, include: TASK_INCLUDE });
    if (!t.teamId) return;
    const team = await this.prisma.team.findUnique({ where: { id: t.teamId }, select: { name: true, leaderId: true } });
    const members = await this.prisma.user.findMany({ where: { teamId: t.teamId, active: true }, select: { id: true } });
    const ids = [...new Set([...members.map((m) => m.id), team?.leaderId].filter((x): x is string => Boolean(x) && x !== actorId))];
    const actor = await this.directory.names([actorId]);
    await this.notify.notify(ids, {
      kind: 'TEAM_QUEUE',
      title: `New task for the ${team ? (/team$/i.test(team.name.trim()) ? team.name : `${team.name} team`) : 'team'}: "${t.title}"`,
      body: `${t.project.client.companyName} · ${DEPARTMENT_LABELS[t.project.department]}, from ${actor.get(actorId) ?? 'a colleague'}. Nobody has taken it yet.`,
      link: '/my-tasks?tab=queue',
      dedupeKey: `queue:${t.id}`,
    }, actorId);
  }

  async detail(v: AuthedViewer, scopes: Scope[], id: string) {
    const base = await this.scopes.requireTask(v, scopes, id);
    const t = await this.prisma.task.findUniqueOrThrow({ where: { id: base.id }, include: TASK_INCLUDE });
    const [checklist, subtaskRows, comments, attachments, activity, counts, sourceMessage, billing] = await Promise.all([
      this.prisma.checklistItem.findMany({ where: { taskId: id }, orderBy: { order: 'asc' } }),
      this.prisma.task.findMany({ where: { parentTaskId: id }, include: TASK_INCLUDE, orderBy: { createdAt: 'asc' } }),
      this.prisma.taskComment.findMany({ where: { taskId: id }, orderBy: { createdAt: 'asc' }, take: 200 }),
      this.prisma.attachment.findMany({ where: { taskId: id }, orderBy: { createdAt: 'desc' } }),
      this.prisma.activityLog.findMany({ where: { taskId: id }, orderBy: { at: 'desc' }, take: 50 }),
      this.queries.counts([id]).then(async (c) => ({ ...c, ...(await this.queries.names([t])) })),
      this.messages.sourceMessage(v, t.sourceCommId),
      t.billable ? this.billing.forTask(id) : null,
    ]);
    const credScopes = scopesFor(v.roles, 'credential.read');
    const credentials = credScopes.length ? await this.credentials.listForClient(v, credScopes, t.project.clientId) : [];
    const names = await this.directory.names([
      ...comments.map((c) => c.authorId),
      ...attachments.map((a) => a.uploadedById),
      ...activity.map((a) => a.actorId),
    ]);
    const editable = editableFields(scopesFor(v.roles, 'task.update'));
    return presentTaskDetail(t, counts, {
      checklist,
      subtasks: await this.queries.present(subtaskRows),
      comments: comments.map((c) => presentComment(c, names)),
      attachments: attachments.map((a) => presentAttachment(a, names)),
      activity: activity.map((a) => presentActivity(a, names)),
      credentials,
      canEdit: editable === 'all' ? ['all'] : [...editable],
      sourceMessage,
      billing,
    });
  }

  /**
   * Loop (PRD 1.5 weekly plan): a task you get, take, are handed or give yourself goes into your
   * Weekly Plan for this week, on today (any day on a day off), unless it is already there.
   */
  async addToPlan(userId: string, taskId: string) {
    const [user, task] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } }),
      this.prisma.task.findUnique({ where: { id: taskId }, select: { title: true, projectId: true, parentTaskId: true, statusType: true } }),
    ]);
    if (!user || !task || task.parentTaskId || CLOSED.includes(task.statusType)) return;
    const today = todayIn(user.timezone);
    const weekOf = mondayOf(today);
    if (await this.prisma.planItem.findFirst({ where: { userId, weekOf: dayDate(weekOf), taskId } })) return;
    await this.prisma.planItem.create({
      data: { userId, weekOf: dayDate(weekOf), day: isWorkingDay(today) ? dayDate(today) : null, projectId: task.projectId, title: task.title, taskId, sort: 1000 },
    });
  }

  /** The task left this person (given back or handed on): take it out of their plan from this week on. */
  private async dropFromPlan(userId: string, taskId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
    const weekOf = dayDate(mondayOf(todayIn(user?.timezone ?? DEFAULT_TIMEZONE)));
    await this.prisma.planItem.deleteMany({ where: { userId, taskId, weekOf: { gte: weekOf } } });
  }

  /** `origin` is set when the task comes from a triaged client message (PRD 2.4). `fromPlan` skips adding it to the plan again. */
  async create(v: AuthedViewer, scopes: Scope[], input: CreateTaskInput, origin?: { source: TaskSource; sourceCommId: string } | null, opts: { fromPlan?: boolean } = {}) {
    // Loop parity (PRD 1.5 team queue): with task.assign, anyone gives a top-level task on any open
    // project to any active person or to a team queue. Subtasks keep the task.create rules.
    const assignScopes = scopesFor(v.roles, 'task.assign');
    const giving = !input.parentTaskId && assignScopes.length > 0;
    const project = await this.scopes.requireProject(v, giving ? [...new Set([...scopes, ...assignScopes])] : scopes, input.projectId);
    if (project.statusType === 'STOPPED' || project.statusType === 'DONE') throw Errors.invalidState('This project is closed');
    const memberOnly = editableFields(scopes) !== 'all';

    let assigneeId = input.assigneeId ?? null;
    if (input.queue) {
      if (input.parentTaskId) throw Errors.validation('queue: subtasks cannot go to a team queue');
      if (assigneeId) throw Errors.validation('queue: pick a team or a person, not both');
      if (!input.teamId || !(await this.prisma.team.findUnique({ where: { id: input.teamId } }))) throw Errors.validation('teamId: pick the team to send it to');
    }
    if (input.parentTaskId) {
      const parent = await this.prisma.task.findFirst({ where: { id: input.parentTaskId, projectId: project.id } });
      if (!parent) throw Errors.validation('parentTaskId: must be a task on the same project');
      if (memberOnly && parent.assigneeId !== v.userId) throw Errors.forbidden('You can add subtasks to your own tasks only');
      if (memberOnly) {
        if (assigneeId && assigneeId !== v.userId) throw Errors.forbidden('You can assign subtasks to yourself only');
        assigneeId = v.userId;
      }
    } else if (memberOnly && !giving) {
      throw Errors.forbidden('Team Members can add subtasks only');
    } else if (memberOnly && !assigneeId && !input.queue) {
      assigneeId = v.userId;
    }
    if (assigneeId) await this.assertAssignable(v, giving ? assignScopes : scopes, assigneeId);
    if (input.dependsOnId) await this.assertSameProject(input.dependsOnId, project.id);

    const assignee = assigneeId ? await this.prisma.user.findUnique({ where: { id: assigneeId } }) : null;
    const task = await this.prisma.$transaction(async (tx) => {
      const t = await tx.task.create({
        data: {
          projectId: project.id,
          parentTaskId: input.parentTaskId ?? null,
          title: input.title,
          type: input.type,
          description: input.description ? maskBody(input.description) : null,
          assigneeId,
          teamId: input.teamId ?? assignee?.teamId ?? project.teamId,
          queuedAt: input.queue ? new Date() : null,
          priority: input.priority,
          dueDate: input.dueDate ?? null,
          plannedDate: input.plannedDate ?? null,
          estimateH: input.estimateH ?? null,
          billable: input.billable ?? false,
          dependsOnId: input.dependsOnId ?? null,
          source: origin?.source ?? 'MANUAL',
          sourceCommId: origin?.sourceCommId ?? null,
          createdById: v.userId,
        },
      });
      await this.activity.log({ kind: 'TASK_CREATED', actorId: v.userId, projectId: project.id, taskId: t.id, to: { title: t.title, assigneeId } }, tx);
      return t;
    });
    if (assigneeId && assigneeId !== v.userId) await this.notifyAssigned(v.userId, task.id);
    if (input.queue) await this.notifyQueue(v.userId, task.id);
    if (assigneeId && !input.parentTaskId && !opts.fromPlan) await this.addToPlan(assigneeId, task.id);
    return this.detail(v, scopesFor(v.roles, 'task.read'), task.id);
  }

  async update(v: AuthedViewer, scopes: Scope[], id: string, input: UpdateTaskInput) {
    const task = await this.scopes.requireTask(v, scopes, id);
    const editable = editableFields(scopes);
    if (editable !== 'all') {
      const blocked = Object.keys(input).filter((k) => !editable.includes(k));
      if (blocked.length) throw Errors.forbidden(`Team Members can update status and progress only (not ${blocked.join(', ')})`);
    }
    if (input.assigneeId) await this.assertAssignable(v, scopes, input.assigneeId);
    if (input.dependsOnId) {
      if (input.dependsOnId === id) throw Errors.validation('dependsOnId: a task cannot depend on itself');
      await this.assertSameProject(input.dependsOnId, task.projectId);
    }

    const data: Prisma.TaskUncheckedUpdateInput = { ...input };
    if (input.description !== undefined) data.description = input.description ? maskBody(input.description) : null;
    const closing = input.statusType !== undefined && CLOSED.includes(input.statusType) && !CLOSED.includes(task.statusType);
    const reopening = input.statusType !== undefined && !CLOSED.includes(input.statusType) && CLOSED.includes(task.statusType);
    if (closing) {
      data.completedAt = new Date();
      if (input.statusType === 'DONE') data.progressPct = 100;
    }
    if (reopening) data.completedAt = null;

    if (closing && input.statusType === 'DONE') await BillingService.assertBilled(this.prisma, task);
    await this.prisma.$transaction(async (tx) => {
      await tx.task.update({ where: { id }, data });
      if (closing) await CredentialsService.revokeForTask(tx, id);
      const changed = diff(task, input);
      if (Object.keys(changed.to).length) {
        await this.activity.log({ kind: 'TASK_UPDATED', actorId: v.userId, projectId: task.projectId, taskId: id, ...changed }, tx);
      }
    });
    if (input.assigneeId !== undefined && input.assigneeId !== task.assigneeId) {
      if (task.assigneeId) await this.dropFromPlan(task.assigneeId, id);
      if (input.assigneeId) await this.addToPlan(input.assigneeId, id);
    }
    if (input.assigneeId && input.assigneeId !== task.assigneeId) await this.notifyAssigned(v.userId, id);
    return this.detail(v, scopesFor(v.roles, 'task.read'), id);
  }

  // ---- Checklist, comments, attachments ----

  async addChecklistItem(v: AuthedViewer, scopes: Scope[], taskId: string, text: string) {
    await this.scopes.requireTask(v, scopes, taskId);
    const order = await this.prisma.checklistItem.count({ where: { taskId } });
    return presentChecklistItem(await this.prisma.checklistItem.create({ data: { taskId, text, order } }));
  }

  async updateChecklistItem(v: AuthedViewer, scopes: Scope[], itemId: string, input: { text?: string; done?: boolean }) {
    const item = await this.prisma.checklistItem.findUnique({ where: { id: itemId } });
    if (!item?.taskId) throw Errors.notFound('Checklist item');
    await this.scopes.requireTask(v, scopes, item.taskId);
    if (input.text !== undefined && editableFields(scopes) !== 'all') throw Errors.forbidden('Team Members can tick items only');
    const updated = await this.prisma.checklistItem.update({
      where: { id: itemId },
      data: {
        text: input.text,
        done: input.done,
        doneAt: input.done === undefined ? undefined : input.done ? new Date() : null,
        doneById: input.done === undefined ? undefined : input.done ? v.userId : null,
      },
    });
    return presentChecklistItem(updated);
  }

  async deleteChecklistItem(v: AuthedViewer, scopes: Scope[], itemId: string) {
    const item = await this.prisma.checklistItem.findUnique({ where: { id: itemId } });
    if (!item?.taskId) throw Errors.notFound('Checklist item');
    await this.scopes.requireTask(v, scopes, item.taskId);
    if (editableFields(scopes) !== 'all') throw Errors.forbidden('Team Members can tick items only');
    await this.prisma.checklistItem.delete({ where: { id: itemId } });
  }

  async comment(v: AuthedViewer, scopes: Scope[], taskId: string, body: string) {
    const task = await this.scopes.requireTask(v, scopes, taskId);
    // Pasted client details must not spread through comments (PRD data protection).
    const c = await this.prisma.taskComment.create({ data: { taskId, authorId: v.userId, body: maskBody(body) } });
    await this.activity.log({ kind: 'COMMENTED', actorId: v.userId, projectId: task.projectId, taskId, to: { commentId: c.id } });
    return presentComment(c, await this.directory.names([v.userId]));
  }

  // ---- Helpers ----

  /** TL: own team members (or themselves). PM and Admin: any active user. Members: themselves. */
  private async assertAssignable(v: AuthedViewer, scopes: Scope[], userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { extraTeams: { select: { id: true } } } });
    if (!user || !user.active) throw Errors.validation('assigneeId: must be an active user');
    if (scopes.includes('ALL')) return;
    if (scopes.includes('OWN_TEAM') && userId !== v.userId) {
      const teamIds = await this.scopes.teamIds(v);
      const theirs = [...(user.teamId ? [user.teamId] : []), ...user.extraTeams.map((t) => t.id)];
      if (!theirs.some((id) => teamIds.includes(id))) throw Errors.forbidden('Team Leaders can assign within their own team only');
    }
    if (!scopes.includes('OWN_TEAM') && !scopes.includes('OWN_CLIENTS') && userId !== v.userId) {
      throw Errors.forbidden('You can assign tasks to yourself only');
    }
  }

  private async assertSameProject(taskId: string, projectId: string) {
    const other = await this.prisma.task.findFirst({ where: { id: taskId, projectId } });
    if (!other) throw Errors.validation('dependsOnId: must be a task on the same project');
  }
}

function diff(before: Task, input: Record<string, unknown>) {
  const from: Record<string, string | null> = {};
  const to: Record<string, string | null> = {};
  for (const [k, next] of Object.entries(input)) {
    if (k === 'description') continue;
    const prev = (before as unknown as Record<string, unknown>)[k];
    const p = prev instanceof Date ? prev.toISOString() : prev === null || prev === undefined ? null : String(prev);
    const n = next instanceof Date ? next.toISOString() : next === null || next === undefined ? null : String(next);
    if (p !== n) {
      from[k] = p;
      to[k] = n;
    }
  }
  return { from, to };
}
