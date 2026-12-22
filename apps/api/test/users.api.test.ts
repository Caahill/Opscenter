import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, startApp, uniqueEmail, type TestContext } from './helpers';

let ctx: TestContext;
let admin: string;
beforeAll(async () => {
  ctx = await startApp();
  admin = await ctx.cookieFor(AS.ADMIN);
});
afterAll(() => ctx.close());

const newUser = (email: string) => ({ email, name: 'Test Person', roles: ['TEAM_MEMBER'] });

describe('users admin (PRD 7.1)', () => {
  it('invites a user, rejects duplicates and records the creation', async () => {
    const created = await ctx.http().post('/api/v1/users').set('Cookie', admin).send(newUser(uniqueEmail('new.one'))).expect(201);
    expect(created.body).toMatchObject({ email: uniqueEmail('new.one'), roles: ['TEAM_MEMBER'], active: true });
    expect(created.body.weeklyCapacityH).toBe('40');

    const dup = await ctx.http().post('/api/v1/users').set('Cookie', admin).send(newUser(uniqueEmail('new.one').toUpperCase())).expect(409);
    expect(dup.body.error.code).toBe('CONFLICT');

    expect(await ctx.prisma.auditLog.count({ where: { action: 'USER_CREATED', entityId: created.body.id } })).toBe(1);
  });

  it('logs role changes', async () => {
    const u = await ctx.http().post('/api/v1/users').set('Cookie', admin).send(newUser(uniqueEmail('promote.me'))).expect(201);
    await ctx
      .http()
      .patch(`/api/v1/users/${u.body.id}`)
      .set('Cookie', admin)
      .send({ roles: ['TEAM_MEMBER', 'TEAM_LEADER'] })
      .expect(200);
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'ROLE_CHANGE', entityId: u.body.id } });
    expect(log.meta).toEqual({ from: ['TEAM_MEMBER'], to: ['TEAM_MEMBER', 'TEAM_LEADER'] });
  });

  it('deactivating a user ends their sessions, reassigns open tasks to the TL and revokes grants', async () => {
    const seo = await ctx.prisma.team.findFirstOrThrow({ where: { department: 'SEO', name: 'SEO' } });
    const leaver = await ctx.prisma.user.create({
      data: { email: uniqueEmail('leaver'), name: 'Leaver', roles: ['TEAM_MEMBER'], teamId: seo.id },
    });
    const pmId = await ctx.userId(AS.PM_OWN);
    const client = await ctx.prisma.client.create({ data: { companyName: 'Example Pty Ltd', market: 'AU', pmId } });
    const pipeline = await ctx.prisma.pipeline.create({
      data: { department: 'SEO', version: 1000 + Math.floor(Math.random() * 1_000_000), active: false, stages: { create: { name: 'Keyword research', order: 1, statusType: 'ACTIVE', phase: 'SETUP', checklist: [] } } },
      include: { stages: true },
    });
    const project = await ctx.prisma.project.create({
      data: { clientId: client.id, department: 'SEO', pipelineId: pipeline.id, stageId: pipeline.stages[0]!.id, type: 'RETAINER', pmId },
    });
    const open = await ctx.prisma.task.create({
      data: { projectId: project.id, title: 'Keyword list', type: 'DELIVERABLE', assigneeId: leaver.id, statusType: 'ACTIVE' },
    });
    const done = await ctx.prisma.task.create({
      data: { projectId: project.id, title: 'Old report', type: 'REPORT', assigneeId: leaver.id, statusType: 'DONE' },
    });
    const cred = await ctx.prisma.credential.create({
      data: { clientId: client.id, system: 'HOSTING', label: 'Hosting', secretEnc: new Uint8Array([1]), keyId: 'local:vault' },
    });
    await ctx.prisma.credentialGrant.create({
      data: { credentialId: cred.id, userId: leaver.id, taskId: open.id, expiresAt: new Date(Date.now() + 86_400_000), grantedById: pmId },
    });

    const leaverCookie = await ctx.cookieFor(uniqueEmail('leaver'));
    await ctx.http().get('/api/v1/me').set('Cookie', leaverCookie).expect(200);

    await ctx.http().patch(`/api/v1/users/${leaver.id}`).set('Cookie', admin).send({ active: false }).expect(200);

    await ctx.http().get('/api/v1/me').set('Cookie', leaverCookie).expect(401);
    expect((await ctx.prisma.task.findUniqueOrThrow({ where: { id: open.id } })).assigneeId).toBe(seo.leaderId);
    expect((await ctx.prisma.task.findUniqueOrThrow({ where: { id: done.id } })).assigneeId).toBe(leaver.id);
    expect(await ctx.prisma.credentialGrant.count({ where: { userId: leaver.id, revokedAt: null } })).toBe(0);
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'USER_DEACTIVATED', entityId: leaver.id } });
    expect(log.meta).toMatchObject({ tasksReassigned: 1, grantsRevoked: 1 });
  });

  it('gives one person the Content Tracker as extra access, and logs it', async () => {
    const u = await ctx.http().post('/api/v1/users').set('Cookie', admin).send(newUser(uniqueEmail('content.writer'))).expect(201);
    expect(u.body.extraAccess).toEqual([]);
    const writer = await ctx.cookieFor(uniqueEmail('content.writer'));
    const before = await ctx.http().get('/api/v1/me').set('Cookie', writer).expect(200);
    expect(before.body.permissions).not.toContain('content.tracker');

    const res = await ctx.http().patch(`/api/v1/users/${u.body.id}`).set('Cookie', admin).send({ extraAccess: ['content.tracker'] }).expect(200);
    expect(res.body.extraAccess).toEqual(['content.tracker']);
    const after = await ctx.http().get('/api/v1/me').set('Cookie', writer).expect(200);
    expect(after.body.permissions).toContain('content.tracker');
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'ACCESS_CHANGE', entityId: u.body.id } });
    expect(log.meta).toEqual({ from: [], to: ['content.tracker'] });

    // Only access listed in EXTRA_ACCESS can be given, and only by Admin.
    await ctx.http().patch(`/api/v1/users/${u.body.id}`).set('Cookie', admin).send({ extraAccess: ['billing.read'] }).expect(400);
    await ctx.http().patch(`/api/v1/users/${u.body.id}`).set('Cookie', writer).send({ extraAccess: ['content.tracker'] }).expect(403);
  });

  it('stops an Admin locking themselves out', async () => {
    const id = await ctx.userId(AS.ADMIN);
    const a = await ctx.http().patch(`/api/v1/users/${id}`).set('Cookie', admin).send({ active: false }).expect(422);
    expect(a.body.error.code).toBe('INVALID_STATE');
    await ctx.http().patch(`/api/v1/users/${id}`).set('Cookie', admin).send({ roles: ['PM'] }).expect(422);
  });

  it('hides inactive users unless asked', async () => {
    const all = await ctx.http().get('/api/v1/users?includeInactive=true').set('Cookie', admin).expect(200);
    const active = await ctx.http().get('/api/v1/users').set('Cookie', admin).expect(200);
    expect(all.body.length).toBeGreaterThan(active.body.length);
  });
});

describe('teams', () => {
  it('requires the leader to hold the Team Leader role', async () => {
    const memberId = await ctx.userId(AS.TEAM_MEMBER);
    const res = await ctx
      .http()
      .post('/api/v1/teams')
      .set('Cookie', admin)
      .send({ name: 'Content', department: 'SEO', leaderId: memberId })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');

    const ok = await ctx
      .http()
      .post('/api/v1/teams')
      .set('Cookie', admin)
      .send({ name: 'Content', department: 'SEO', leaderId: await ctx.userId(AS.TEAM_LEADER) })
      .expect(201);
    expect(ok.body).toMatchObject({ name: 'Content', department: 'SEO', memberCount: 0 });
  });

  it('renames a team and changes its department, with an audit row', async () => {
    const made = await ctx.http().post('/api/v1/teams').set('Cookie', admin).send({ name: 'Rename me', department: 'SEO' }).expect(201);
    const res = await ctx
      .http()
      .patch(`/api/v1/teams/${made.body.id}`)
      .set('Cookie', admin)
      .send({ name: 'Paid Ads', department: 'GOOGLE_ADS' })
      .expect(200);
    expect(res.body).toMatchObject({ id: made.body.id, name: 'Paid Ads', department: 'GOOGLE_ADS' });
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'TEAM_CHANGED', entityId: made.body.id } });
    expect(audit.meta).toEqual({ fields: ['name', 'department'] });
    await ctx.http().patch('/api/v1/teams/not-a-team').set('Cookie', admin).send({ name: 'X' }).expect(404);
  });

  it('adds and removes members through the user, and deletes only an empty team', async () => {
    const made = await ctx.http().post('/api/v1/teams').set('Cookie', admin).send({ name: 'Short lived', department: 'CONTENT' }).expect(201);
    const memberId = await ctx.userId(AS.TEAM_MEMBER);
    const before = (await ctx.prisma.user.findUniqueOrThrow({ where: { id: memberId } })).teamId;

    await ctx.http().patch(`/api/v1/users/${memberId}`).set('Cookie', admin).send({ teamId: made.body.id }).expect(200);
    const list = await ctx.http().get('/api/v1/teams').set('Cookie', admin).expect(200);
    expect(list.body.find((t: { id: string }) => t.id === made.body.id).memberCount).toBe(1);

    const refused = await ctx.http().delete(`/api/v1/teams/${made.body.id}`).set('Cookie', admin).expect(422);
    expect(refused.body.error.code).toBe('INVALID_STATE');

    await ctx.http().patch(`/api/v1/users/${memberId}`).set('Cookie', admin).send({ teamId: before }).expect(200);
    const gone = await ctx.http().delete(`/api/v1/teams/${made.body.id}`).set('Cookie', admin).expect(200);
    expect(gone.body).toEqual({ ok: true });
    expect(await ctx.prisma.team.findUnique({ where: { id: made.body.id } })).toBeNull();
    expect(await ctx.prisma.auditLog.count({ where: { action: 'TEAM_DELETED', entityId: made.body.id } })).toBe(1);
  });

  it('will not delete a team that has projects', async () => {
    const seo = await ctx.prisma.team.findFirstOrThrow({ where: { name: 'SEO', department: 'SEO' } });
    const res = await ctx.http().delete(`/api/v1/teams/${seo.id}`).set('Cookie', admin).expect(422);
    expect(res.body.error.code).toBe('INVALID_STATE');
  });
});

describe('people in two teams (22 Dec 2026)', () => {
  it('keeps the main team, adds an extra one, and the extra team counts everywhere', async () => {
    const leadId = await ctx.userId(AS.TEAM_LEADER);
    const lead = await ctx.cookieFor(AS.TEAM_LEADER);
    const content = await ctx.http().post('/api/v1/teams').set('Cookie', admin).send({ name: 'Two Team Content', department: 'CONTENT', leaderId: leadId }).expect(201);
    const design = await ctx.http().post('/api/v1/teams').set('Cookie', admin).send({ name: 'Two Team Design', department: 'GRAPHIC_DESIGN' }).expect(201);
    const person = await ctx.http().post('/api/v1/users').set('Cookie', admin).send({ ...newUser(uniqueEmail('two.teams')), teamId: design.body.id }).expect(201);
    expect(person.body.extraTeamIds).toEqual([]);

    // Before: the Content lead does not see this Design person.
    const before = await ctx.http().get(`/api/v1/capacity?teamId=${content.body.id}`).set('Cookie', lead).expect(200);
    expect(before.body.teams.flatMap((t: { members: { userId: string }[] }) => t.members.map((m) => m.userId))).not.toContain(person.body.id);

    // The main team is never repeated as an extra team.
    const both = await ctx
      .http()
      .patch(`/api/v1/users/${person.body.id}`)
      .set('Cookie', admin)
      .send({ extraTeamIds: [content.body.id, design.body.id] })
      .expect(200);
    expect(both.body).toMatchObject({ teamId: design.body.id, extraTeamIds: [content.body.id] });
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'TEAM_CHANGED', entityId: person.body.id } });
    expect(log.meta).toEqual({ from: { teamId: design.body.id, extraTeamIds: [] }, to: { teamId: design.body.id, extraTeamIds: [content.body.id] } });

    // Both teams count them.
    const teams = await ctx.http().get('/api/v1/teams').set('Cookie', admin).expect(200);
    const count = (id: string) => teams.body.find((t: { id: string }) => t.id === id).memberCount;
    expect(count(content.body.id)).toBe(1);
    expect(count(design.body.id)).toBe(1);

    // The Content lead now sees them in capacity and on the team planner.
    const after = await ctx.http().get(`/api/v1/capacity?teamId=${content.body.id}`).set('Cookie', lead).expect(200);
    expect(after.body.teams.map((t: { teamId: string }) => t.teamId)).toEqual([content.body.id]);
    expect(after.body.teams[0].members.map((m: { userId: string }) => m.userId)).toContain(person.body.id);
    const planner = await ctx.http().get(`/api/v1/planner/${content.body.id}`).set('Cookie', lead).expect(200);
    expect(planner.body.members.map((m: { userId: string }) => m.userId)).toContain(person.body.id);

    // An unknown team is refused.
    await ctx.http().patch(`/api/v1/users/${person.body.id}`).set('Cookie', admin).send({ extraTeamIds: ['not-a-team'] }).expect(400);

    // Taking them out of the extra team leaves the main team alone.
    const out = await ctx.http().patch(`/api/v1/users/${person.body.id}`).set('Cookie', admin).send({ extraTeamIds: [] }).expect(200);
    expect(out.body).toMatchObject({ teamId: design.body.id, extraTeamIds: [] });
    const gone = await ctx.http().get(`/api/v1/capacity?teamId=${content.body.id}`).set('Cookie', lead).expect(200);
    expect(gone.body.teams.flatMap((t: { members: { userId: string }[] }) => t.members.map((m) => m.userId))).not.toContain(person.body.id);
  });

  it('will not delete a team someone is in as their extra team', async () => {
    const extra = await ctx.http().post('/api/v1/teams').set('Cookie', admin).send({ name: 'Extra Only', department: 'AMC' }).expect(201);
    const person = await ctx.http().post('/api/v1/users').set('Cookie', admin).send(newUser(uniqueEmail('extra.only'))).expect(201);
    await ctx.http().patch(`/api/v1/users/${person.body.id}`).set('Cookie', admin).send({ teamId: null, extraTeamIds: [extra.body.id] }).expect(200);
    const res = await ctx.http().delete(`/api/v1/teams/${extra.body.id}`).set('Cookie', admin).expect(422);
    expect(res.body.error.code).toBe('INVALID_STATE');
  });
});

describe('audit log', () => {
  it('pages newest first with actor names', async () => {
    const first = await ctx.http().get('/api/v1/audit-log?limit=2').set('Cookie', admin).expect(200);
    expect(first.body.items).toHaveLength(2);
    expect(first.body.items[0].actorName).toBeTruthy();
    expect(first.body.nextCursor).toBeTruthy();
    const next = await ctx.http().get(`/api/v1/audit-log?limit=2&cursor=${first.body.nextCursor}`).set('Cookie', admin).expect(200);
    expect(next.body.items[0].id).not.toBe(first.body.items[0].id);
  });
});
