import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { scopesFor } from '@opshub/policy';
import { SESSION_COOKIE, type Department } from '@opshub/shared';
import { Errors } from '../common/errors';
import type { OpsRequest } from '../common/request';
import { ACCESS_KEY, type AccessRule } from './access.decorators';
import { PrismaService } from '../prisma/prisma.service';
import { SessionService } from './session.service';

/** Action check (TechSpec 5.1 step 1). Global guard; denies when a route has no rule. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
  ) {}

  /** Departments of the teams a viewer belongs to or leads; only looked up for SEO_TEAMS, SALES_TEAM and SOCIAL_TEAM grants. */
  private async teamDepartments(userId: string, teamId: string | null): Promise<Department[]> {
    const teams = await this.prisma.team.findMany({
      where: { OR: [{ leaderId: userId }, ...(teamId ? [{ id: teamId }] : [])] },
      select: { department: true },
    });
    return teams.map((t) => t.department);
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<AccessRule | undefined>(ACCESS_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!rule) throw Errors.forbidden();
    if (rule.kind === 'public') return true;

    const req = ctx.switchToHttp().getRequest<OpsRequest>();
    const resolved = await this.sessions.resolve(req.cookies?.[SESSION_COOKIE]);
    if (!resolved) throw Errors.unauthenticated();
    req.viewer = resolved.viewer;
    req.sessionId = resolved.sessionId;
    if (rule.kind === 'authenticated') return true;
    if (resolved.viewer.mustChangePassword) throw Errors.passwordChangeRequired();

    const extra = resolved.viewer.extraAccess;
    let held = scopesFor(resolved.viewer.roles, rule.action, undefined, extra);
    if (held.includes('SEO_TEAMS') || held.includes('SALES_TEAM') || held.includes('SOCIAL_TEAM')) {
      held = scopesFor(resolved.viewer.roles, rule.action, await this.teamDepartments(resolved.viewer.userId, resolved.viewer.teamId), extra);
    }
    const granted = rule.scopes === 'ANY' ? held : held.filter((s) => rule.scopes.includes(s));
    if (granted.length === 0) throw Errors.forbidden();
    req.grantedScopes = granted;
    return true;
  }
}
