import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req, Res } from '@nestjs/common';
import { present } from '@opshub/policy';
import {
  ChangePasswordInput,
  OAUTH_STATE_COOKIE,
  PasswordLoginInput,
  type ChangePasswordInput as ChangePassword,
  type PasswordLoginInput as PasswordLogin,
} from '@opshub/shared';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { ENV, type Env } from '../config/env';
import { Errors } from '../common/errors';
import type { OpsRequest } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { AckDto } from '../policy/dtos';
import { PrismaService } from '../prisma/prisma.service';
import { Authenticated, Public } from './access.decorators';
import { GoogleOidcService } from './google-oidc.service';
import { burnTime, hashPassword, LOCK_MS, MAX_FAILED_LOGINS, verifyPassword } from './password';
import { SessionService } from './session.service';

const LOCKED = 'Too many wrong passwords. Try again in 15 minutes, or ask the Admin for a new starting password.';

const safeEqual = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

@Controller('auth')
export class AuthController {
  constructor(
    private readonly google: GoogleOidcService,
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get('google')
  @Public()
  startGoogle(@Res() res: Response): void {
    if (!this.google.enabled) throw Errors.notFound();
    const state = randomBytes(24).toString('base64url');
    res.cookie(OAUTH_STATE_COOKIE, state, {
      ...this.sessions.cookieOptions(),
      maxAge: 10 * 60 * 1000,
    });
    res.redirect(this.google.authUrl(state));
  }

  @Get('callback')
  @Public()
  async googleCallback(
    @Req() req: OpsRequest,
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
  ): Promise<void> {
    if (!this.google.enabled) throw Errors.notFound();
    const fail = (reason: string) => res.redirect(`${this.env.APP_URL}/login?error=${reason}`);
    const expected = req.cookies?.[OAUTH_STATE_COOKIE] as string | undefined;
    res.clearCookie(OAUTH_STATE_COOKIE, { path: '/' });
    if (!code || !state || !expected || !safeEqual(state, expected)) return fail('state_mismatch');

    const identity = await this.google.exchange(code);
    if (typeof identity === 'string') return fail(identity);

    const user = await this.prisma.user.findUnique({ where: { email: identity.email } });
    if (!user || !user.active) return fail('not_invited');

    const token = await this.sessions.create(user.id, req.header('user-agent'));
    this.sessions.setCookie(res, token);
    await this.audit.record(user.id, 'LOGIN', 'User', user.id, { method: 'google' });
    res.redirect(this.env.APP_URL);
  }

  /** AUTH_MODE=password. Wrong email, wrong password and no password yet all get the same reply. */
  @Post('password/login')
  @HttpCode(200)
  @Public()
  async passwordLogin(
    @Req() req: OpsRequest,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodPipe(PasswordLoginInput)) body: PasswordLogin,
  ) {
    if (this.env.AUTH_MODE !== 'password') throw Errors.notFound();
    const user = await this.prisma.user.findUnique({ where: { email: body.email } });
    if (!user || !user.active || !user.passwordHash) {
      await burnTime(body.password);
      throw Errors.badLogin();
    }
    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      await burnTime(body.password);
      throw Errors.badLogin(LOCKED);
    }
    if (!(await verifyPassword(body.password, user.passwordHash))) {
      const failed = user.failedLogins + 1;
      const lock = failed >= MAX_FAILED_LOGINS;
      await this.prisma.user.update({
        where: { id: user.id },
        data: lock ? { failedLogins: 0, lockedUntil: new Date(now.getTime() + LOCK_MS) } : { failedLogins: failed },
      });
      await this.audit.record(user.id, 'LOGIN_FAILED', 'User', user.id, { method: 'password', locked: lock });
      throw Errors.badLogin(lock ? LOCKED : undefined);
    }
    if (user.failedLogins || user.lockedUntil) {
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
    }
    const token = await this.sessions.create(user.id, req.header('user-agent'));
    this.sessions.setCookie(res, token);
    await this.audit.record(user.id, 'LOGIN', 'User', user.id, { method: 'password' });
    return present(AckDto, { ok: true });
  }

  /** Also how a starting password from the Admin gets replaced. Signs out the person's other devices. */
  @Post('password/change')
  @HttpCode(200)
  @Authenticated()
  async changePassword(@Req() req: OpsRequest, @Body(new ZodPipe(ChangePasswordInput)) body: ChangePassword) {
    if (this.env.AUTH_MODE !== 'password') throw Errors.notFound();
    const viewer = req.viewer!;
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: viewer.userId } });
    if (!user.passwordHash || !(await verifyPassword(body.currentPassword, user.passwordHash))) {
      throw Errors.validation('currentPassword: the current password is wrong');
    }
    if (body.newPassword.trim().toLowerCase() === user.email) {
      throw Errors.validation('newPassword: do not use your email address as the password');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(body.newPassword), mustChangePassword: false, passwordChangedAt: new Date(), failedLogins: 0, lockedUntil: null },
    });
    await this.prisma.session.updateMany({
      where: { userId: user.id, revokedAt: null, NOT: { id: req.sessionId } },
      data: { revokedAt: new Date() },
    });
    await this.audit.record(user.id, 'PASSWORD_CHANGED', 'User', user.id, {});
    return present(AckDto, { ok: true });
  }

  @Post('logout')
  @HttpCode(200)
  @Authenticated()
  async logout(@Req() req: OpsRequest, @Res({ passthrough: true }) res: Response) {
    if (req.sessionId) await this.sessions.revoke(req.sessionId);
    this.sessions.clearCookie(res);
    return present(AckDto, { ok: true });
  }
}
