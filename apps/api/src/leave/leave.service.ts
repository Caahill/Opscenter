// Leave and holidays (PRD 3.1, 3.2, 3.4). HR records leave; the reason is encrypted and shown to
// HR and Admin only. Each write re-runs the leave impact alert for the TL and affected PMs.
// Leave requests (22 Dec 2026): anyone asks for their own leave; the Team Leader approves first,
// then HR. Only APPROVED leave counts anywhere (capacity, planner, out today, Daily Log, alerts).
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { leaveDedupeKey, notifyLeaveImpact, Prisma } from '@opshub/db';
import { present, scopesFor, type Scope } from '@opshub/policy';
import {
  dayDate,
  DEFAULT_TIMEZONE,
  isoWeekOf,
  LEAVE_RULES,
  PENDING_LEAVE,
  taskDay,
  todayIn,
  type CreateHolidayInput,
  type CreateLeaveInput,
  type ListHolidaysQuery,
  type ListLeaveQuery,
  type RejectLeaveInput,
  type RequestLeaveInput,
  type UpdateLeaveInput,
} from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import { CapacityService } from '../capacity/capacity.service';
import { DirectoryService } from '../common/directory.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../policy/scopes';
import { inTeams, memberTeamsOf } from '../policy/team-membership';
import { OPEN_STATUSES } from '../projects/projects.queries';
import { NotifyService } from '../notifications/notify.service';
import { TasksQueries } from '../tasks/tasks.queries';
import { LeaveImpactDto, OutTodayDto, presentHoliday, presentLeave, type LeaveRow } from '../people/dtos';

const WITH_USER = { user: { select: { name: true, teamId: true } } } as const;

const DAY = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const formatDate = (d: Date) => DAY.format(d);
const overlaps = (start: Date, end: Date): Prisma.LeaveWhereInput => ({ startDate: { lte: end }, endDate: { gte: start } });
/** Leave that counts: approved. Requests waiting, rejected or cancelled never take hours away. */
export const APPROVED_LEAVE: Prisma.LeaveWhereInput = { status: 'APPROVED' };
/** Leave that blocks the same dates being recorded or requested again. */
const LIVE_LEAVE: Prisma.LeaveWhereInput = { status: { in: ['APPROVED', ...PENDING_LEAVE] } };
/** Roles whose own request skips the Team Leader step and goes to HR (decided by Vedika, 22 Dec 2026). */
const STRAIGHT_TO_HR = ['ADMIN', 'PM', 'TEAM_LEADER', 'HR'] as const;

@Injectable()
export class LeaveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly directory: DirectoryService,
    private readonly capacity: CapacityService,
    private readonly tasks: TasksQueries,
    private readonly notify: NotifyService,
  ) {}

  private async present(rows: LeaveRow[], v?: AuthedViewer) {
    const names = await this.directory.names(rows.flatMap((r) => [r.createdById, r.coverUserId, r.decidedById]));
    const led = v && rows.some((r) => r.status === 'TL_PENDING') ? await this.ledUserIds(v) : new Set<string>();
    const today = dayDate(todayIn(DEFAULT_TIMEZONE));
    return rows.map((r) =>
      presentLeave(r, names, this.crypto, {
        canDecide: v ? this.mayDecide(v, r, led) : false,
        canCancel: !!v && this.mayCancel(v, r, today),
      }),
    );
  }

  /** People in the teams the viewer leads (main or extra team), for the Team Leader step. */
  private async ledUserIds(v: AuthedViewer): Promise<Set<string>> {
    const teams = (await this.prisma.team.findMany({ where: { leaderId: v.userId }, select: { id: true } })).map((t) => t.id);
    if (!teams.length) return new Set();
    const users = await this.prisma.user.findMany({ where: { AND: [inTeams(teams), { id: { not: v.userId } }] }, select: { id: true } });
    return new Set(users.map((u) => u.id));
  }

  /** HR and Admin decide either step; a Team Leader only the first step, for people in a team they lead. Never your own. */
  private mayDecide(v: AuthedViewer, l: Pick<LeaveRow, 'userId' | 'status'>, led: Set<string>) {
    if (l.userId === v.userId || !PENDING_LEAVE.includes(l.status as never)) return false;
    const scopes = scopesFor(v.roles, 'leave.approve');
    if (scopes.includes('ALL') || scopes.includes('PEOPLE')) return true;
    return l.status === 'TL_PENDING' && scopes.includes('OWN_TEAM') && led.has(l.userId);
  }

  /** Your own request while it waits, or approved leave that has not started yet. */
  private mayCancel(v: AuthedViewer, l: Pick<LeaveRow, 'userId' | 'status' | 'startDate' | 'decidedById'>, today: Date) {
    if (l.userId !== v.userId) return false;
    if (PENDING_LEAVE.includes(l.status as never)) return true;
    return l.status === 'APPROVED' && !!l.decidedById && l.startDate > today;
  }

  /**
   * Who is away today: everyone sees their own team; people who may read more leave (TL, PM, HR,
   * Admin) also see everyone in their leave scope. Names and half days only, never the kind or reason.
   */
  async outToday(v: AuthedViewer) {
    const today = dayDate(todayIn(DEFAULT_TIMEZONE));
    const myTeams = (await this.prisma.team.findMany({ where: memberTeamsOf(v.userId), select: { id: true } })).map((t) => t.id);
    const scopes = scopesFor(v.roles, 'leave.read');
    const visible: Prisma.LeaveWhereInput[] = [];
    if (myTeams.length) visible.push({ user: inTeams(myTeams) });
    if (scopes.length) visible.push(await this.scopes.leaveWhere(v, scopes));
    if (!visible.length) return [];
    const rows = await this.prisma.leave.findMany({
      where: { AND: [overlaps(today, today), APPROVED_LEAVE, { user: { active: true } }, { OR: visible }] },
      include: WITH_USER,
      orderBy: [{ user: { name: 'asc' } }],
      take: 100,
    });
    return rows.map((r) =>
      present(OutTodayDto, { userId: r.userId, userName: r.user.name, teamId: r.user.teamId, endDate: r.endDate, halfDay: r.halfDay, halfDayPart: r.halfDay ? (r.halfDayPart ?? null) : null }),
    );
  }

  /**
   * Current and upcoming leave by default; `from`/`to` pick any window. Requests waiting for approval
   * are included (marked by status), and your own requests that were not approved; cancelled ones
   * never. `approvedOnly` is for dashboards that count who is away.
   */
  async list(v: AuthedViewer, scopes: Scope[], q: ListLeaveQuery, opts: { approvedOnly?: boolean } = {}) {
    const from = dayDate(q.from ?? todayIn(DEFAULT_TIMEZONE));
    const shown: Prisma.LeaveWhereInput = opts.approvedOnly ? APPROVED_LEAVE : { OR: [LIVE_LEAVE, { userId: v.userId, status: 'REJECTED' }] };
    const rows = await this.prisma.leave.findMany({
      where: {
        AND: [
          await this.scopes.leaveWhere(v, scopes),
          shown,
          { endDate: { gte: from }, ...(q.to ? { startDate: { lte: dayDate(q.to) } } : {}) },
          q.userId ? { userId: q.userId } : {},
          q.teamId ? { user: inTeams([q.teamId]) } : {},
        ],
      },
      include: WITH_USER,
      orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
      take: 200,
    });
    return this.present(rows, v);
  }

  private async requireLeave(v: AuthedViewer, scopes: Scope[], id: string): Promise<LeaveRow> {
    const leave = await this.prisma.leave.findFirst({ where: { AND: [{ id }, await this.scopes.leaveWhere(v, scopes)] }, include: WITH_USER });
    if (!leave) throw Errors.notFound('Leave');
    return leave;
  }

  private async assertFree(userId: string, start: Date, end: Date, exceptId?: string) {
    const clash = await this.prisma.leave.findFirst({ where: { userId, ...LIVE_LEAVE, ...overlaps(start, end), ...(exceptId ? { id: { not: exceptId } } : {}) } });
    if (clash) {
      throw Errors.conflict(
        clash.status === 'APPROVED'
          ? 'Leave is already recorded for some of these dates; edit that record instead'
          : 'Leave is already requested for some of these dates; it is waiting for approval',
      );
    }
  }

  private sealReason(id: string, reason: string | null | undefined) {
    return reason ? this.crypto.encrypt(reason, 'pii', `leave:${id}`).then((s) => s.ciphertext) : Promise.resolve(null);
  }

  /** Runs after the write commits; the alert is best effort and never fails the request. */
  private async alert(leaveId: string) {
    const started = new Date();
    await notifyLeaveImpact(this.prisma, leaveId, todayIn(DEFAULT_TIMEZONE)).catch(() => undefined);
    const fresh = await this.prisma.notification.findMany({ where: { dedupeKey: leaveDedupeKey(leaveId), createdAt: { gte: started } }, select: { id: true } });
    await this.notify.announce(fresh.map((n) => n.id));
  }

  async create(v: AuthedViewer, input: CreateLeaveInput) {
    const user = await this.prisma.user.findUnique({ where: { id: input.userId } });
    if (!user?.active) throw Errors.validation('userId: must be an active user');
    const start = dayDate(input.startDate);
    const end = dayDate(input.endDate);
    await this.assertFree(user.id, start, end);
    const id = randomUUID();
    const leave = await this.prisma.$transaction(async (tx) => {
      const row = await tx.leave.create({
        data: { id, userId: user.id, startDate: start, endDate: end, halfDay: input.halfDay, halfDayPart: input.halfDay ? (input.halfDayPart ?? null) : null, kind: input.kind, reasonEnc: await this.sealReason(id, input.reason), createdById: v.userId },
        include: WITH_USER,
      });
      await this.audit.record(v.userId, 'LEAVE_RECORDED', 'Leave', id, { userId: user.id, startDate: input.startDate, endDate: input.endDate }, tx);
      return row;
    });
    await this.alert(leave.id);
    return (await this.present([leave]))[0]!;
  }

  async update(v: AuthedViewer, scopes: Scope[], id: string, input: UpdateLeaveInput) {
    const before = await this.requireLeave(v, scopes, id);
    const start = input.startDate ? dayDate(input.startDate) : before.startDate;
    const end = input.endDate ? dayDate(input.endDate) : before.endDate;
    const halfDay = input.halfDay ?? before.halfDay;
    if (start > end) throw Errors.validation(LEAVE_RULES.order);
    if (halfDay && start.getTime() !== end.getTime()) throw Errors.validation(LEAVE_RULES.halfDay);
    await this.assertFree(before.userId, start, end, id);
    const halfDayPart = halfDay ? (input.halfDayPart !== undefined ? input.halfDayPart : before.halfDayPart) : null;
    const data: Prisma.LeaveUpdateInput = { startDate: start, endDate: end, halfDay, halfDayPart, kind: input.kind };
    if (input.reason !== undefined) data.reasonEnc = await this.sealReason(id, input.reason);
    const leave = await this.prisma.$transaction(async (tx) => {
      const row = await tx.leave.update({ where: { id }, data, include: WITH_USER });
      await this.audit.record(v.userId, 'LEAVE_CHANGED', 'Leave', id, { fields: Object.keys(input) }, tx);
      return row;
    });
    await this.alert(id);
    return (await this.present([leave]))[0]!;
  }

  async remove(v: AuthedViewer, scopes: Scope[], id: string) {
    const leave = await this.requireLeave(v, scopes, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.leave.delete({ where: { id } });
      await this.audit.record(v.userId, 'LEAVE_DELETED', 'Leave', id, { userId: leave.userId }, tx);
    });
    await this.alert(id); // removes the alert
  }

  // ---- Leave requests (22 Dec 2026) ----

  /** Your own leave request. It goes to your Team Leader first, or straight to HR. */
  async request(v: AuthedViewer, input: RequestLeaveInput) {
    const start = dayDate(input.startDate);
    const end = dayDate(input.endDate);
    if (start < dayDate(todayIn(DEFAULT_TIMEZONE))) throw Errors.validation('startDate: leave can be requested from today onwards');
    if (input.coverUserId) {
      if (input.coverUserId === v.userId) throw Errors.validation('coverUserId: pick someone else to cover your work');
      const cover = await this.prisma.user.findUnique({ where: { id: input.coverUserId }, select: { active: true } });
      if (!cover?.active) throw Errors.validation('coverUserId: must be an active user');
    }
    await this.assertFree(v.userId, start, end);
    const leaders = v.roles.some((r) => (STRAIGHT_TO_HR as readonly string[]).includes(r)) ? [] : await this.leadersOf(v.userId);
    const status = leaders.length ? 'TL_PENDING' : 'HR_PENDING';
    const id = randomUUID();
    const leave = await this.prisma.$transaction(async (tx) => {
      const row = await tx.leave.create({
        data: {
          id,
          userId: v.userId,
          startDate: start,
          endDate: end,
          halfDay: input.halfDay,
          halfDayPart: input.halfDay ? (input.halfDayPart ?? null) : null,
          kind: input.kind,
          reasonEnc: await this.sealReason(id, input.reason),
          coverUserId: input.coverUserId ?? null,
          status,
          createdById: v.userId,
        },
        include: WITH_USER,
      });
      await this.audit.record(v.userId, 'LEAVE_REQUESTED', 'Leave', id, { startDate: input.startDate, endDate: input.endDate, status }, tx);
      return row;
    });
    await this.askToDecide(leave, status === 'TL_PENDING' ? leaders : await this.hrDeciders(v.userId));
    return (await this.present([leave], v))[0]!;
  }

  /** Team Leaders of every team the person is in, other than themself. */
  private async leadersOf(userId: string): Promise<string[]> {
    const teams = await this.prisma.team.findMany({ where: memberTeamsOf(userId), select: { leaderId: true } });
    const ids = [...new Set(teams.map((t) => t.leaderId).filter((id): id is string => !!id && id !== userId))];
    if (!ids.length) return [];
    return (await this.prisma.user.findMany({ where: { id: { in: ids }, active: true }, select: { id: true } })).map((u) => u.id);
  }

  /** HR decides the last step; with no HR user, the Admins do. Never the person themself. */
  private async hrDeciders(exceptUserId: string): Promise<string[]> {
    const find = (role: 'HR' | 'ADMIN') =>
      this.prisma.user.findMany({ where: { roles: { has: role }, active: true, id: { not: exceptUserId } }, select: { id: true } });
    const hr = await find('HR');
    return (hr.length ? hr : await find('ADMIN')).map((u) => u.id);
  }

  /** Names and dates only: never the kind or reason. */
  private async askToDecide(leave: LeaveRow, to: string[]) {
    if (!to.length) return;
    const dates = this.datesOf(leave);
    await this.notify.notify(to, {
      kind: 'LEAVE_REQUEST',
      title: `${leave.user.name} asks for leave`,
      body: `${dates}. Approve or reject it on Leave.`,
      link: '/leave',
      dedupeKey: `leave-request:${leave.id}:${leave.status}`,
    });
  }

  private datesOf(l: Pick<LeaveRow, 'startDate' | 'endDate' | 'halfDay'>) {
    const from = formatDate(l.startDate);
    if (l.halfDay) return `${from}, half day`;
    return l.startDate.getTime() === l.endDate.getTime() ? from : `${from} to ${formatDate(l.endDate)}`;
  }

  /** A request the viewer may see, for approve, reject and cancel. */
  private async requireRequest(v: AuthedViewer, id: string): Promise<LeaveRow> {
    const read = scopesFor(v.roles, 'leave.read');
    const leave = read.length
      ? await this.prisma.leave.findFirst({ where: { AND: [{ id }, await this.scopes.leaveWhere(v, read)] }, include: WITH_USER })
      : await this.prisma.leave.findFirst({ where: { id, userId: v.userId }, include: WITH_USER });
    if (!leave) throw Errors.notFound('Leave');
    return leave;
  }

  /** Moves a request on only from the status it was read in, so two approvers never both decide. */
  private async move(id: string, from: string, data: Prisma.LeaveUpdateManyMutationInput) {
    const done = await this.prisma.leave.updateMany({ where: { id, status: from }, data });
    if (!done.count) throw Errors.conflict('This request was already decided; reload the page');
  }

  /** The Team Leader's yes sends it to HR; HR's (or Admin's) yes approves it. */
  async approve(v: AuthedViewer, id: string) {
    const leave = await this.requireRequest(v, id);
    if (!PENDING_LEAVE.includes(leave.status as never)) throw Errors.invalidState('This request is not waiting for approval');
    if (!this.mayDecide(v, leave, leave.status === 'TL_PENDING' ? await this.ledUserIds(v) : new Set())) throw Errors.forbidden();
    const finalStep = leave.status === 'HR_PENDING' || scopesFor(v.roles, 'leave.approve').some((s) => s === 'ALL' || s === 'PEOPLE');
    const now = new Date();
    if (finalStep) {
      await this.move(id, leave.status, { status: 'APPROVED', decidedById: v.userId, decidedAt: now });
    } else {
      await this.move(id, leave.status, { status: 'HR_PENDING', tlApprovedById: v.userId, tlApprovedAt: now });
    }
    await this.audit.record(v.userId, finalStep ? 'LEAVE_APPROVED' : 'LEAVE_TL_APPROVED', 'Leave', id, { userId: leave.userId });
    const after = await this.prisma.leave.findUniqueOrThrow({ where: { id }, include: WITH_USER });
    if (finalStep) {
      await this.notify.notify([leave.userId], {
        kind: 'LEAVE_DECISION',
        title: 'Your leave is approved',
        body: `${this.datesOf(leave)}.`,
        link: '/leave',
        dedupeKey: `leave-decision:${id}`,
      });
      await this.alert(id); // now it counts: the TL and affected PMs are told, as for leave HR records
    } else {
      await this.askToDecide(after, await this.hrDeciders(leave.userId));
    }
    return (await this.present([after], v))[0]!;
  }

  async reject(v: AuthedViewer, id: string, input: RejectLeaveInput) {
    const leave = await this.requireRequest(v, id);
    if (!PENDING_LEAVE.includes(leave.status as never)) throw Errors.invalidState('This request is not waiting for approval');
    if (!this.mayDecide(v, leave, leave.status === 'TL_PENDING' ? await this.ledUserIds(v) : new Set())) throw Errors.forbidden();
    const note = input.note?.trim() || null;
    await this.move(id, leave.status, { status: 'REJECTED', decidedById: v.userId, decidedAt: new Date(), decisionNote: note });
    await this.audit.record(v.userId, 'LEAVE_REJECTED', 'Leave', id, { userId: leave.userId, step: leave.status });
    await this.notify.notify([leave.userId], {
      kind: 'LEAVE_DECISION',
      title: 'Your leave was not approved',
      body: `${this.datesOf(leave)}.${note ? ' See the note on Leave.' : ''}`,
      link: '/leave',
      dedupeKey: `leave-decision:${id}`,
    });
    const after = await this.prisma.leave.findUniqueOrThrow({ where: { id }, include: WITH_USER });
    return (await this.present([after], v))[0]!;
  }

  /** Your own request while it waits, or approved leave before it starts. */
  async cancel(v: AuthedViewer, id: string) {
    const leave = await this.requireRequest(v, id);
    if (!this.mayCancel(v, leave, dayDate(todayIn(DEFAULT_TIMEZONE)))) {
      throw leave.userId === v.userId ? Errors.invalidState('Only a request, or approved leave that has not started, can be cancelled') : Errors.forbidden();
    }
    await this.move(id, leave.status, { status: 'CANCELLED' });
    await this.audit.record(v.userId, 'LEAVE_CANCELLED', 'Leave', id, { was: leave.status });
    if (leave.status === 'APPROVED') {
      await this.alert(id); // takes the leave alerts back
      const to = [...new Set([...(await this.leadersOf(leave.userId)), ...(await this.hrDeciders(leave.userId))])];
      await this.notify.notify(to, {
        kind: 'LEAVE_DECISION',
        title: `${leave.user.name} cancelled their leave`,
        body: `${this.datesOf(leave)}.`,
        link: '/leave',
        dedupeKey: `leave-cancelled:${id}`,
      });
    }
  }

  /** A one-day leave the person marked themselves on the Daily Log (no leave.manage needed). */
  async removeOwnMark(v: AuthedViewer, id: string) {
    const leave = await this.prisma.leave.findFirst({ where: { id, userId: v.userId, createdById: v.userId, status: 'APPROVED', decidedById: null } });
    if (!leave) throw Errors.notFound('Leave');
    await this.prisma.$transaction(async (tx) => {
      await tx.leave.delete({ where: { id } });
      await this.audit.record(v.userId, 'LEAVE_DELETED', 'Leave', id, { userId: leave.userId }, tx);
    });
    await this.alert(id);
  }

  /**
   * PRD 3.2: open tasks of the person on leave, due or planned during it, that the viewer can see,
   * with teammates' free hours and a suggested assignee per task for the one-click reassign.
   */
  async impact(v: AuthedViewer, scopes: Scope[], id: string) {
    const leave = await this.requireLeave(v, scopes, id);
    const during = { gte: leave.startDate, lte: leave.endDate };
    const taskScopes = scopesFor(v.roles, 'task.read');
    const rows = taskScopes.length
      ? await this.tasks.rows(v, taskScopes, {
          assigneeId: leave.userId,
          statusType: { in: [...OPEN_STATUSES] },
          OR: [{ plannedDate: during }, { plannedDate: null, dueDate: during }],
        })
      : [];

    // Every team the person is in (main or extra): their absence affects each crew.
    const teams = await this.prisma.team.findMany({ where: memberTeamsOf(leave.userId) });
    const leaders = teams.map((t) => t.leaderId).filter((id): id is string => !!id);
    const teamWhere: Prisma.UserWhereInput = teams.length
      ? { id: { not: leave.userId }, OR: [inTeams(teams.map((t) => t.id)), ...(leaders.length ? [{ id: { in: leaders } }] : [])] }
      : { id: { in: [] } };
    const week = isoWeekOf(leave.startDate);
    const [members, theirLeave] = await Promise.all([
      this.capacity.members(teamWhere, week),
      this.prisma.leave.findMany({ where: { user: teamWhere, ...APPROVED_LEAVE, ...overlaps(leave.startDate, leave.endDate) } }),
    ]);
    const awayOn = (userId: string, day: string | null) =>
      theirLeave.some((l) => l.userId === userId && (!day || (l.startDate <= dayDate(day) && dayDate(day) <= l.endDate)));
    // The person picked to cover comes first when they are free (leave requests, 22 Dec 2026).
    const candidates = members
      .map((m) => ({ userId: m.userId, name: m.name, freeH: Math.max(0, Math.round((m.availableH - m.assignedH) * 10) / 10), onLeave: awayOn(m.userId, null) }))
      .sort((a, b) => Number(b.userId === leave.coverUserId) - Number(a.userId === leave.coverUserId) || b.freeH - a.freeH);

    const suggestions: Record<string, string> = {};
    for (const t of rows) {
      const pick = candidates.find((c) => !awayOn(c.userId, taskDay(t)));
      if (pick) suggestions[t.id] = pick.userId;
    }

    const names = await this.directory.names([leave.createdById, leave.coverUserId, leave.decidedById]);
    return present(LeaveImpactDto, {
      leave: presentLeave(leave, names, this.crypto),
      tasks: await this.tasks.present(rows),
      candidates,
      suggestions,
    });
  }

  // ---- Holidays ----

  async holidays(q: ListHolidaysQuery) {
    const year = q.year ?? new Date().getUTCFullYear();
    const rows = await this.prisma.holiday.findMany({
      where: { date: { gte: dayDate(`${year}-01-01`), lte: dayDate(`${year}-12-31`) }, ...(q.location ? { location: q.location } : {}) },
      orderBy: { date: 'asc' },
    });
    return rows.map(presentHoliday);
  }

  async addHoliday(v: AuthedViewer, input: CreateHolidayInput) {
    try {
      const h = await this.prisma.holiday.create({ data: { date: dayDate(input.date), location: input.location, name: input.name } });
      await this.audit.record(v.userId, 'HOLIDAY_CHANGED', 'Holiday', h.id, { added: input.date, location: input.location });
      return presentHoliday(h);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw Errors.conflict('There is already a holiday on that date for this location');
      throw e;
    }
  }

  async removeHoliday(v: AuthedViewer, id: string) {
    const h = await this.prisma.holiday.findUnique({ where: { id } });
    if (!h) throw Errors.notFound('Holiday');
    await this.prisma.holiday.delete({ where: { id } });
    await this.audit.record(v.userId, 'HOLIDAY_CHANGED', 'Holiday', id, { removed: h.date.toISOString().slice(0, 10), location: h.location });
  }
}
