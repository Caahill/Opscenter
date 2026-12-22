// AUTH_MODE=password (21 Dec 2026): staff office email is Outlook, so production signs in with an
// email and a password set in Ops Hub. The Admin makes a starting password; the person must pick
// their own before anything else works.
import { SESSION_COOKIE } from '@opshub/shared';
import ExcelJS from 'exceljs';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { AS, startApp, testEnv, type TestContext } from './helpers';

let pw: TestContext;
let dev: TestContext;
const tag = randomBytes(4).toString('hex');
// People of this file only, so parallel files using the seed users are never locked out.
const ADMIN = `pw-admin-${tag}@example.com`;
const ADMIN_PASSWORD = 'admin pass for tests';
let adminCookie: string;

const cookieOf = (res: { headers: Record<string, unknown> }) => {
  const set = ([] as string[]).concat((res.headers['set-cookie'] as string[] | undefined) ?? []);
  const c = set.find((x) => x.startsWith(`${SESSION_COOKIE}=`))?.split(';')[0];
  if (!c) throw new Error('no session cookie');
  return c;
};
const login = (email: string, password: string) => pw.http().post('/api/v1/auth/password/login').send({ email, password });

beforeAll(async () => {
  pw = await startApp({ env: testEnv({ AUTH_MODE: 'password' }) });
  dev = await startApp();
  await pw.prisma.user.create({ data: { email: ADMIN, name: 'Password Admin', roles: ['ADMIN'], passwordHash: await hashPassword(ADMIN_PASSWORD) } });
  adminCookie = cookieOf(await login(ADMIN, ADMIN_PASSWORD).expect(200));
});
afterAll(async () => {
  await pw.close();
  await dev.close();
});

async function invite(name: string, roles: string[] = ['TEAM_LEADER']) {
  const email = `pw-${name.toLowerCase()}-${tag}@example.com`;
  const res = await pw.http().post('/api/v1/users').set('Cookie', adminCookie).send({ email, name, roles }).expect(201);
  expect(res.body.passwordState).toBe('none');
  return { id: res.body.id as string, email };
}
async function startingPassword(id: string) {
  const res = await pw.http().post(`/api/v1/users/${id}/password`).set('Cookie', adminCookie).expect(201);
  return res.body.password as string;
}

describe('password sign-in', () => {
  it('signs the Admin in and keeps the password out of every response', async () => {
    const me = await pw.http().get('/api/v1/me').set('Cookie', adminCookie).expect(200);
    expect(me.body).toMatchObject({ email: ADMIN, mustChangePassword: false, passwordState: 'set' });
    const users = await pw.http().get('/api/v1/users').set('Cookie', adminCookie).expect(200);
    const text = JSON.stringify(users.body);
    expect(text).not.toContain('passwordHash');
    expect(text).not.toContain('scrypt$');
    expect(await pw.prisma.auditLog.count({ where: { action: 'LOGIN', meta: { path: ['method'], equals: 'password' } } })).toBeGreaterThan(0);
  });

  it('gives one answer for a wrong password, an unknown email and a person with no password', async () => {
    const { email } = await invite('Nopass');
    for (const [e, p] of [
      [ADMIN, 'wrong password here'],
      [`nobody-${tag}@example.com`, 'whatever password'],
      [email, 'whatever password'],
    ] as const) {
      const res = await login(e, p).expect(401);
      expect(res.body.error).toMatchObject({ code: 'BAD_LOGIN', message: 'Email or password is wrong' });
      expect(JSON.stringify(res.body)).not.toContain(e);
    }
    // A wrong try is counted, then cleared by the right password.
    await login(ADMIN, ADMIN_PASSWORD).expect(200);
    expect((await pw.prisma.user.findUniqueOrThrow({ where: { email: ADMIN } })).failedLogins).toBe(0);
  });

  it('is off unless AUTH_MODE=password, and dev login is off with it', async () => {
    await dev.http().post('/api/v1/auth/password/login').send({ email: AS.ADMIN, password: 'x' }).expect(404);
    await dev.http().post(`/api/v1/users/${await dev.userId(AS.TEAM_MEMBER)}/password`).set('Cookie', await dev.cookieFor(AS.ADMIN)).expect(404);
    await pw.http().post('/api/v1/auth/dev/login').send({ userId: await pw.userId(ADMIN) }).expect(404);
  });
});

describe('starting password from the Admin', () => {
  it('works once, allows only a password change, then the person uses their own', async () => {
    const { id, email } = await invite('Riya');
    const starting = await startingPassword(id);
    expect(starting).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);

    const stored = await pw.prisma.user.findUniqueOrThrow({ where: { id } });
    expect(stored.passwordHash).not.toContain(starting);
    expect(stored.mustChangePassword).toBe(true);
    const audit = await pw.prisma.auditLog.findFirstOrThrow({ where: { action: 'PASSWORD_RESET', entityId: id } });
    expect(JSON.stringify(audit.meta)).not.toContain(starting);

    const cookie = cookieOf(await login(email, starting).expect(200));
    const me = await pw.http().get('/api/v1/me').set('Cookie', cookie).expect(200);
    expect(me.body.mustChangePassword).toBe(true);
    const blocked = await pw.http().get('/api/v1/users').set('Cookie', cookie).expect(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const change = (currentPassword: string, newPassword: string) =>
      pw.http().post('/api/v1/auth/password/change').set('Cookie', cookie).send({ currentPassword, newPassword });
    await change('not the starting one', 'riya picks a new one').expect(400);
    await change(starting, 'short').expect(400);
    await change(starting, starting).expect(400);
    await change(starting, email).expect(400);
    await change(starting, 'riya picks a new one').expect(200);

    await pw.http().get('/api/v1/users').set('Cookie', cookie).expect(200);
    expect((await pw.http().get('/api/v1/me').set('Cookie', cookie).expect(200)).body).toMatchObject({ mustChangePassword: false, passwordState: 'set' });
    await login(email, starting).expect(401);
    await login(email, 'riya picks a new one').expect(200);
    expect(await pw.prisma.auditLog.count({ where: { action: 'PASSWORD_CHANGED', entityId: id } })).toBe(1);
  });

  it('a new starting password signs the person out everywhere; changing signs out other devices only', async () => {
    const { id, email } = await invite('Kabir');
    const first = await startingPassword(id);
    const a = cookieOf(await login(email, first).expect(200));
    await pw.http().post('/api/v1/auth/password/change').set('Cookie', a).send({ currentPassword: first, newPassword: 'kabir own password' }).expect(200);
    const b = cookieOf(await login(email, 'kabir own password').expect(200));

    await pw.http().post('/api/v1/auth/password/change').set('Cookie', b).send({ currentPassword: 'kabir own password', newPassword: 'kabir second password' }).expect(200);
    await pw.http().get('/api/v1/me').set('Cookie', a).expect(401);
    await pw.http().get('/api/v1/me').set('Cookie', b).expect(200);

    await startingPassword(id);
    await pw.http().get('/api/v1/me').set('Cookie', b).expect(401);
    await login(email, 'kabir second password').expect(401);
  });

  it('only an Admin makes starting passwords, never their own, never for a deactivated person', async () => {
    const { id, email } = await invite('Meera', ['TEAM_MEMBER']);
    const own = await startingPassword(id);
    const cookie = cookieOf(await login(email, own).expect(200));
    await pw.http().post('/api/v1/auth/password/change').set('Cookie', cookie).send({ currentPassword: own, newPassword: 'meera own password' }).expect(200);
    await pw.http().post(`/api/v1/users/${await pw.userId(ADMIN)}/password`).set('Cookie', cookie).expect(403);

    await pw.http().post(`/api/v1/users/${await pw.userId(ADMIN)}/password`).set('Cookie', adminCookie).expect(422);
    await pw.http().patch(`/api/v1/users/${id}`).set('Cookie', adminCookie).send({ active: false }).expect(200);
    await pw.http().post(`/api/v1/users/${id}/password`).set('Cookie', adminCookie).expect(422);
    await login(email, 'meera own password').expect(401);
  });
});

describe('too many wrong passwords', () => {
  it('locks sign-in for 15 minutes after 5 wrong tries, even with the right password', async () => {
    const { id, email } = await invite('Locked');
    const starting = await startingPassword(id);
    for (let i = 1; i <= 4; i++) {
      expect((await login(email, `wrong try ${i}`).expect(401)).body.error.message).toBe('Email or password is wrong');
    }
    expect((await login(email, 'wrong try 5').expect(401)).body.error.message).toContain('Too many wrong passwords');
    expect((await login(email, starting).expect(401)).body.error.message).toContain('Too many wrong passwords');
    expect(await pw.prisma.auditLog.count({ where: { action: 'LOGIN_FAILED', entityId: id } })).toBe(5);

    const locked = await pw.prisma.user.findUniqueOrThrow({ where: { id } });
    expect(locked.lockedUntil!.getTime() - Date.now()).toBeGreaterThan(14 * 60 * 1000);
    await pw.prisma.user.update({ where: { id }, data: { lockedUntil: new Date(Date.now() - 1000) } });
    await login(email, starting).expect(200);
  });

  it('a new starting password from the Admin also unlocks', async () => {
    const { id, email } = await invite('Unlock');
    await startingPassword(id);
    for (let i = 1; i <= 5; i++) await login(email, `wrong try ${i}`).expect(401);
    const fresh = await startingPassword(id);
    await login(email, fresh).expect(200);
  });
});

describe('starting passwords for many people at once', () => {
  const bulk = (cookie: string, userIds: string[], ctx = pw) =>
    ctx
      .http()
      .post('/api/v1/users/starting-passwords')
      .set('Cookie', cookie)
      .send({ userIds })
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
  async function rowsOf(file: Buffer) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file as unknown as ArrayBuffer);
    const out: Record<string, string> = {};
    wb.worksheets[0]!.eachRow((row) => {
      const [, , email, password] = row.values as unknown[];
      if (typeof email === 'string' && email.includes('@') && typeof password === 'string') out[email] = password;
    });
    return out;
  }

  it('makes one Excel file for everyone listed who has no password, and skips the rest', async () => {
    const a = await invite('BulkA', ['TEAM_MEMBER']);
    const b = await invite('BulkB', ['TEAM_MEMBER']);
    const has = await invite('BulkHas', ['TEAM_MEMBER']);
    const kept = await startingPassword(has.id);
    const gone = await invite('BulkGone', ['TEAM_MEMBER']);
    await pw.http().patch(`/api/v1/users/${gone.id}`).set('Cookie', adminCookie).send({ active: false }).expect(200);

    const res = await bulk(adminCookie, [a.id, b.id, has.id, gone.id, await pw.userId(ADMIN)]).expect(201);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toContain('Ops Hub starting passwords');
    expect(res.headers['cache-control']).toBe('no-store');
    const rows = await rowsOf(res.body as Buffer);
    expect(Object.keys(rows).sort()).toEqual([a.email, b.email].sort());

    // Each password works once, then the person must pick their own.
    const cookie = cookieOf(await login(a.email, rows[a.email]!).expect(200));
    expect((await pw.http().get('/api/v1/users').set('Cookie', cookie).expect(403)).body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    await login(b.email, rows[b.email]!).expect(200);
    // The one who already had a password keeps it; the Admin's own is untouched.
    await login(has.email, kept).expect(200);
    await login(ADMIN, ADMIN_PASSWORD).expect(200);
    expect(await pw.prisma.user.count({ where: { id: gone.id, passwordHash: null } })).toBe(1);

    const audits = await pw.prisma.auditLog.findMany({ where: { action: 'PASSWORD_RESET', entityId: { in: [a.id, b.id] } } });
    expect(audits).toHaveLength(2);
    expect(JSON.stringify(audits)).not.toContain(rows[a.email]!);

    // Asked again, nobody listed needs one: no file.
    const again = await pw.http().post('/api/v1/users/starting-passwords').set('Cookie', adminCookie).send({ userIds: [a.id, b.id] }).expect(422);
    expect(again.body.error.message).toBe('Everyone listed can already sign in');
  });

  it('is for the Admin only, and only when AUTH_MODE=password', async () => {
    const lead = await invite('BulkLead', ['TEAM_LEADER']);
    const pending = await invite('BulkPending', ['TEAM_MEMBER']);
    const first = await startingPassword(lead.id);
    const cookie = cookieOf(await login(lead.email, first).expect(200));
    await pw.http().post('/api/v1/auth/password/change').set('Cookie', cookie).send({ currentPassword: first, newPassword: 'lead own password' }).expect(200);
    await bulk(cookie, [pending.id]).expect(403);
    expect(await pw.prisma.user.count({ where: { id: pending.id, passwordHash: null } })).toBe(1);

    await pw.http().post('/api/v1/users/starting-passwords').set('Cookie', adminCookie).send({ userIds: [] }).expect(400);
    await dev
      .http()
      .post('/api/v1/users/starting-passwords')
      .set('Cookie', await dev.cookieFor(AS.ADMIN))
      .send({ userIds: [await dev.userId(AS.TEAM_MEMBER)] })
      .expect(404);
  });
});
