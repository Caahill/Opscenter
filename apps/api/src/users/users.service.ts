import { Inject, Injectable } from '@nestjs/common';
import type { Prisma, User } from '@opshub/db';
import { permissionsFor } from '@opshub/policy';
import type { CreateUserInput, Role, UpdateUserInput } from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import { ENV, type Env } from '../config/env';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { SessionService } from '../auth/session.service';
import { hashPassword, startingPassword } from '../auth/password';

const OPEN_STATUSES = ['NOT_STARTED', 'ACTIVE', 'WAITING_ON_CLIENT', 'ON_HOLD'] as const;

const WITH_TEAMS = { extraTeams: { select: { id: true } } } as const;

export function toUserData(u: User & { extraTeams?: { id: string }[] }) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    roles: u.roles,
    teamId: u.teamId,
    extraTeamIds: (u.extraTeams ?? []).map((t) => t.id),
    weeklyCapacityH: u.weeklyCapacityH,
    skills: u.skills,
    timezone: u.timezone,
    location: u.location,
    active: u.active,
    createdAt: u.createdAt,
    extraAccess: u.extraAccess,
    // AUTH_MODE=password: whether the person can sign in yet. Never the hash.
    passwordState: !u.passwordHash ? 'none' : u.mustChangePassword ? 'starting' : 'set',
  };
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  list(includeInactive: boolean) {
    return this.prisma.user.findMany({
      where: includeInactive ? {} : { active: true },
      include: WITH_TEAMS,
      orderBy: { name: 'asc' },
    });
  }

  async me(viewer: AuthedViewer) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: viewer.userId },
      include: { team: true, extraTeams: { select: { id: true, department: true } }, leads: { select: { department: true } } },
    });
    const departments = [...(user.team ? [user.team.department] : []), ...user.extraTeams.map((t) => t.department), ...user.leads.map((t) => t.department)];
    return { user, teamName: user.team?.name ?? null, permissions: permissionsFor(user.roles as Role[], departments, user.extraAccess) };
  }

  async create(actor: AuthedViewer, input: CreateUserInput) {
    this.assertAllowedDomain(input.email);
    if (input.teamId) await this.assertTeam(input.teamId);
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email,
          name: input.name,
          roles: input.roles,
          teamId: input.teamId ?? null,
          weeklyCapacityH: input.weeklyCapacityH,
          skills: input.skills,
          timezone: input.timezone,
          location: input.location,
        },
        include: WITH_TEAMS,
      });
      await this.audit.record(actor.userId, 'USER_CREATED', 'User', user.id, { roles: input.roles }, tx);
      return user;
    });
  }

  async update(actor: AuthedViewer, id: string, input: UpdateUserInput) {
    const before = await this.prisma.user.findUnique({ where: { id }, include: WITH_TEAMS });
    if (!before) throw Errors.notFound('User');

    if (id === actor.userId) {
      if (input.active === false) throw Errors.invalidState('You cannot deactivate yourself');
      if (input.roles && !input.roles.includes('ADMIN') && before.roles.includes('ADMIN')) {
        throw Errors.invalidState('You cannot remove your own Admin role');
      }
    }
    if (input.teamId) await this.assertTeam(input.teamId);
    for (const t of input.extraTeamIds ?? []) await this.assertTeam(t);
    // A person's main team is never also one of their extra teams.
    const mainTeam = input.teamId === undefined ? before.teamId : input.teamId;
    const extraBefore = before.extraTeams.map((t) => t.id);
    const extraAfter = [...new Set(input.extraTeamIds ?? extraBefore)].filter((t) => t !== mainTeam);
    const extraChanged = extraAfter.length !== extraBefore.length || extraAfter.some((t) => !extraBefore.includes(t));

    const deactivating = input.active === false && before.active;
    const reactivating = input.active === true && !before.active;

    const user = await this.prisma.$transaction(async (tx) => {
      const data: Prisma.UserUpdateInput = {
        name: input.name,
        roles: input.roles,
        weeklyCapacityH: input.weeklyCapacityH,
        skills: input.skills,
        timezone: input.timezone,
        location: input.location,
        active: input.active,
        extraAccess: input.extraAccess,
        team: input.teamId === undefined ? undefined : input.teamId ? { connect: { id: input.teamId } } : { disconnect: true },
        extraTeams: extraChanged ? { set: extraAfter.map((t) => ({ id: t })) } : undefined,
      };
      const updated = await tx.user.update({ where: { id }, data, include: WITH_TEAMS });
      if (extraChanged || (input.teamId !== undefined && input.teamId !== before.teamId)) {
        await this.audit.record(actor.userId, 'TEAM_CHANGED', 'User', id, { from: { teamId: before.teamId, extraTeamIds: extraBefore }, to: { teamId: mainTeam, extraTeamIds: extraAfter } }, tx);
      }

      if (input.roles && !sameRoles(before.roles, input.roles)) {
        await this.audit.record(actor.userId, 'ROLE_CHANGE', 'User', id, { from: before.roles, to: input.roles }, tx);
      }
      if (input.extraAccess && !sameRoles(before.extraAccess, input.extraAccess)) {
        await this.audit.record(actor.userId, 'ACCESS_CHANGE', 'User', id, { from: before.extraAccess, to: input.extraAccess }, tx);
      }
      if (deactivating) {
        const meta = await this.offboard(tx, updated);
        await this.audit.record(actor.userId, 'USER_DEACTIVATED', 'User', id, meta, tx);
      }
      if (reactivating) {
        await this.audit.record(actor.userId, 'USER_REACTIVATED', 'User', id, {}, tx);
      }
      return updated;
    });

    if (deactivating) await this.sessions.revokeAllForUser(id);
    return user;
  }

  /**
   * AUTH_MODE=password: a starting password for a new person, or after they forget theirs. Signs
   * them out everywhere; only the hash is stored and the audit log never holds the password.
   */
  async setStartingPassword(actor: AuthedViewer, id: string) {
    if (this.env.AUTH_MODE !== 'password') throw Errors.notFound();
    if (id === actor.userId) throw Errors.invalidState('Use Change password for your own password');
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw Errors.notFound('User');
    if (!user.active) throw Errors.invalidState('Reactivate this person first');
    const password = startingPassword();
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash: await hashPassword(password), mustChangePassword: true, passwordChangedAt: new Date(), failedLogins: 0, lockedUntil: null },
    });
    await this.sessions.revokeAllForUser(id);
    await this.audit.record(actor.userId, 'PASSWORD_RESET', 'User', id, {});
    return { userId: id, password };
  }

  /**
   * AUTH_MODE=password: starting passwords for the listed people who cannot sign in yet, for the
   * Admin to hand out from one Excel file. Anyone who already has a password, is deactivated or is
   * the Admin themself is left alone. Each one is audit logged like a single reset, never with the
   * password.
   */
  async setStartingPasswords(actor: AuthedViewer, userIds: string[]) {
    if (this.env.AUTH_MODE !== 'password') throw Errors.notFound();
    const people = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(userIds)], not: actor.userId }, active: true, passwordHash: null },
      select: { id: true, name: true, email: true },
      orderBy: { name: 'asc' },
    });
    const out: Array<{ name: string; email: string; password: string }> = [];
    for (const p of people) {
      const password = startingPassword();
      // passwordHash: null again in the WHERE, so a password made meanwhile is never replaced.
      const done = await this.prisma.user.updateMany({
        where: { id: p.id, passwordHash: null },
        data: { passwordHash: await hashPassword(password), mustChangePassword: true, passwordChangedAt: new Date(), failedLogins: 0, lockedUntil: null },
      });
      if (!done.count) continue;
      await this.audit.record(actor.userId, 'PASSWORD_RESET', 'User', p.id, { bulk: true });
      out.push({ name: p.name, email: p.email, password });
    }
    if (!out.length) throw Errors.invalidState('Everyone listed can already sign in');
    return out;
  }

  /**
   * PRD 7.1 and the offboarding runbook: open tasks go to the Team Leader, credential grants are
   * revoked. Sessions are revoked by the caller once the transaction commits.
   */
  private async offboard(tx: Prisma.TransactionClient, user: User) {
    const team = user.teamId ? await tx.team.findUnique({ where: { id: user.teamId } }) : null;
    const reassignTo = team?.leaderId && team.leaderId !== user.id ? team.leaderId : null;
    const tasks = await tx.task.updateMany({
      where: { assigneeId: user.id, statusType: { in: [...OPEN_STATUSES] } },
      data: { assigneeId: reassignTo },
    });
    const grants = await tx.credentialGrant.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { tasksReassigned: tasks.count, reassignedTo: reassignTo, grantsRevoked: grants.count };
  }

  private assertAllowedDomain(email: string) {
    if (this.env.AUTH_MODE !== 'google') return;
    const domain = email.split('@')[1] ?? '';
    if (!this.env.GOOGLE_ALLOWED_DOMAINS.includes(domain)) {
      throw Errors.validation('email: must be a SySpree Google Workspace address');
    }
  }

  private async assertTeam(teamId: string) {
    const team = await this.prisma.team.findUnique({ where: { id: teamId } });
    if (!team) throw Errors.validation('teamId: team does not exist');
  }
}

function sameRoles(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && [...a].sort().join() === [...b].sort().join();
}
