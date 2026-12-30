// Daily Log and MIS (PRD 1.5 daily log, same rules as SySpree's Loop app).
// Runs on its own team and people, in a location with no office holidays, so reruns do not collide.
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

let ctx: TestContext;
const as = (email: string) => ctx.cookieFor(email);
const get = async (email: string, url: string) => ctx.http().get(url).set('Cookie', await as(email));
const post = async (email: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await as(email)).send(body);
const patch = async (email: string, url: string, body: object) => ctx.http().patch(url).set('Cookie', await as(email)).send(body);
const del = async (email: string, url: string) => ctx.http().delete(url).set('Cookie', await as(email));

const email = (who: string) => `${who}.mis.${RUN}@dev.local`;
const crew = { lead: email('lead'), ana: email('ana'), ben: email('ben'), outsider: email('outsider'), teamId: '', projectId: '', activityId: '', productId: '' };

// A past week: Monday 30 Nov to Saturday 5 Dec 2026. Mon to Fri are working days; Saturday is off.
const MON = '2026-11-30';
const TUE = '2026-12-01';
const WED = '2026-12-02';
const THU = '2026-12-03';
const FRI = '2026-12-04';
const SAT = '2026-12-05';

beforeAll(async () => {
  ctx = await startApp();
  const p = ctx.prisma;
  const lead = await p.user.create({ data: { email: crew.lead, name: `Lena Lead ${RUN}`, roles: ['TEAM_LEADER'], location: 'ZZ' } });
  const team = await p.team.create({ data: { name: `MIS team ${RUN}`, department: 'SEO', leaderId: lead.id } });
  await p.user.update({ where: { id: lead.id }, data: { teamId: team.id } });
  await p.user.create({ data: { email: crew.ana, name: `Ana Seo ${RUN}`, roles: ['TEAM_MEMBER'], teamId: team.id, location: 'ZZ' } });
  await p.user.create({ data: { email: crew.ben, name: `Ben Seo ${RUN}`, roles: ['TEAM_MEMBER'], teamId: team.id, location: 'ZZ' } });
  const other = await p.team.create({ data: { name: `Other MIS team ${RUN}`, department: 'WEB_DEV' } });
  await p.user.create({ data: { email: crew.outsider, name: `Omar Web ${RUN}`, roles: ['TEAM_MEMBER'], teamId: other.id, location: 'ZZ' } });
  const project = await p.project.findFirstOrThrow({ where: { department: 'SEO', client: { companyName: 'Demo Co' } } });
  const activity = await p.misActivity.findUniqueOrThrow({ where: { name: 'On Page' } });
  const product = await p.misProduct.findUniqueOrThrow({ where: { name: 'SEO' } });
  Object.assign(crew, { teamId: team.id, projectId: project.id, activityId: activity.id, productId: product.id });
});
afterAll(() => ctx.close());

const entry = (over: object = {}) => ({ date: MON, title: 'On-page fixes', activityId: crew.activityId, productId: crew.productId, minutes: 60, ...over });
type Day = { date: string; minutes: number; state: string; target: number };
const days = async (who: string) => (await get(who, `/api/v1/me/mis/days?from=${MON}&to=${SAT}`)).body as Day[];
const dayOf = async (who: string, d: string) => (await days(who)).find((x) => x.date === d)!;

describe('PRD 1.5 daily log: who may use it', () => {
  it('lets every role log their own work, with the client list only for people who may see clients', async () => {
    for (const who of [AS.ADMIN, AS.PM_OWN, AS.TEAM_LEADER, AS.TEAM_MEMBER, AS.ACCOUNTS, AS.HR]) {
      const res = await get(who, '/api/v1/me/mis/options');
      expect(res.status, who).toBe(200);
      expect(res.body.activities.length, who).toBeGreaterThan(100);
      expect(res.body.products.map((p: { name: string }) => p.name), who).toEqual(['SEO', 'ADV SEO', 'SMM', 'WEB DEV', 'PAID ADS', 'CS']);
    }
    expect((await get(AS.TEAM_MEMBER, '/api/v1/me/mis/options')).body.projects.length).toBeGreaterThan(0);
    expect((await get(AS.ACCOUNTS, '/api/v1/me/mis/options')).body.projects).toEqual([]);
    expect((await get(AS.HR, '/api/v1/me/mis/options')).body.projects).toBeUndefined();
  });

  it('pre-selects the product of the person team', async () => {
    const res = await get(crew.ana, '/api/v1/me/mis/options');
    expect(res.body.defaultProductId).toBe(crew.productId);
  });

  it('gives Team MIS to Team Leaders only', async () => {
    expect((await get(AS.TEAM_LEADER, `/api/v1/mis/team?from=${MON}&to=${SAT}`)).status).toBe(200);
    for (const who of [AS.ADMIN, AS.PM_OWN, AS.TEAM_MEMBER, AS.ACCOUNTS, AS.HR]) {
      expect((await get(who, `/api/v1/mis/team?from=${MON}&to=${SAT}`)).status, who).toBe(403);
      expect((await get(who, `/api/v1/mis/export?from=${MON}&to=${SAT}`)).status, who).toBe(403);
    }
  });

  it('lets HR log "No client" work', async () => {
    const res = await post(AS.HR, '/api/v1/worklog', entry({ date: TUE, title: `Interviews ${RUN}` }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.entry).toMatchObject({ title: `Interviews ${RUN}`, minutes: 60 });
    expect(res.body.entry.clientName).toBeUndefined();
    await del(AS.HR, `/api/v1/worklog/${res.body.entry.id}`);
  });
});

describe('PRD 1.5 daily log: logging work', () => {
  it('rejects entries without time, over a working day, in the future or with an unknown activity', async () => {
    expect((await post(crew.ana, '/api/v1/worklog', entry({ minutes: 0 }))).status).toBe(400);
    expect((await post(crew.ana, '/api/v1/worklog', entry({ minutes: 481 }))).status).toBe(400);
    expect((await post(crew.ana, '/api/v1/worklog', entry({ date: '2099-01-01' }))).status).toBe(400);
    expect((await post(crew.ana, '/api/v1/worklog', entry({ activityId: 'nope' }))).status).toBe(400);
    expect((await post(crew.ana, '/api/v1/worklog', entry({ projectId: 'nope' }))).status).toBe(400);
  });

  it('fills a day at 8 hours and marks short and missing days', async () => {
    const a = await post(crew.ana, '/api/v1/worklog', entry({ minutes: 180, projectId: crew.projectId }));
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(a.body.entry).toMatchObject({ clientName: 'Demo Co', activityName: 'On Page', productName: 'SEO', statusType: 'DONE', qty: 1 });
    await post(crew.ana, '/api/v1/worklog', entry({ minutes: 300, title: 'Team meeting', qty: 2 }));
    await post(crew.ana, '/api/v1/worklog', entry({ date: TUE, minutes: 120 }));
    expect(await dayOf(crew.ana, MON)).toMatchObject({ minutes: 480, state: 'filled', target: 480 });
    expect(await dayOf(crew.ana, TUE)).toMatchObject({ minutes: 120, state: 'short' });
    expect(await dayOf(crew.ana, WED)).toMatchObject({ minutes: 0, state: 'missing' });
    expect(await dayOf(crew.ana, '2026-11-29')).toBeUndefined();
    const sunday = (await get(crew.ana, `/api/v1/me/mis/days?from=2026-12-06&to=2026-12-06`)).body as Day[];
    expect(sunday[0]).toMatchObject({ state: 'weekend', target: 0 });

    const mine = (await get(crew.ana, `/api/v1/me/worklog?from=${MON}&to=${SAT}`)).body as Array<{ title: string; date: string }>;
    expect(mine.map((m) => m.title)).toEqual(['On-page fixes', 'Team meeting', 'On-page fixes']);
  });

  it('scrubs contact details out of the title and notes', async () => {
    const res = await post(crew.ana, '/api/v1/worklog', entry({ date: WED, title: 'Called ravi@example.com', notes: 'Ring +91 98765 43210 about the banner' }));
    expect(res.status).toBe(201);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('ravi@example.com');
    expect(text).not.toContain('98765 43210');
    await del(crew.ana, `/api/v1/worklog/${res.body.entry.id}`);
  });

  it('lets only the author edit or delete an entry', async () => {
    const res = await post(crew.ana, '/api/v1/worklog', entry({ date: WED, minutes: 30, title: 'Edit me' }));
    const id = res.body.entry.id as string;
    expect((await patch(crew.ben, `/api/v1/worklog/${id}`, { minutes: 45 })).status).toBe(404);
    expect((await del(crew.ben, `/api/v1/worklog/${id}`)).status).toBe(404);
    expect((await patch(crew.lead, `/api/v1/worklog/${id}`, { minutes: 45 })).status).toBe(404);
    const ok = await patch(crew.ana, `/api/v1/worklog/${id}`, { minutes: 45, statusType: 'ACTIVE' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ minutes: 45, statusType: 'ACTIVE' });
    expect((await del(crew.ana, `/api/v1/worklog/${id}`)).status).toBe(200);
  });
});

describe('PRD 1.5 daily log: tasks and the log', () => {
  it('moves your task to the status you log, and refuses work on someone else task', async () => {
    const anaId = await ctx.userId(crew.ana);
    const t = await post(AS.ADMIN, '/api/v1/tasks', { projectId: crew.projectId, title: `Meta titles ${RUN}`, assigneeId: anaId });
    expect(t.status).toBe(201);
    expect((await post(crew.ben, '/api/v1/worklog', entry({ date: WED, taskId: t.body.id }))).status).toBe(400);
    const res = await post(crew.ana, '/api/v1/worklog', entry({ date: WED, taskId: t.body.id, statusType: 'ACTIVE', minutes: 90 }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ taskId: t.body.id, taskStatus: 'ACTIVE' });
    expect(res.body.entry).toMatchObject({ taskId: t.body.id, clientName: 'Demo Co' });
    expect((await get(crew.ana, `/api/v1/tasks/${t.body.id}`)).body.statusType).toBe('ACTIVE');
    const done = await post(crew.ana, '/api/v1/worklog', entry({ date: WED, taskId: t.body.id, statusType: 'DONE', minutes: 30 }));
    expect(done.body.taskStatus).toBe('DONE');
  });

  it('puts a To do entry on My tasks instead of the log', async () => {
    const res = await post(crew.ana, '/api/v1/worklog', entry({ date: THU, title: `Plan next blog ${RUN}`, statusType: 'NOT_STARTED', minutes: 0, projectId: crew.projectId }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.entry).toBeNull();
    const todo = (await get(crew.ana, '/api/v1/me/tasks?view=todo')).body as Array<{ id: string; title: string }>;
    expect(todo.find((x) => x.id === res.body.taskId)?.title).toBe(`Plan next blog ${RUN}`);
    expect((await dayOf(crew.ana, THU)).minutes).toBe(0);
    // A To do needs a client: tasks belong to a project.
    expect((await post(crew.ana, '/api/v1/worklog', entry({ date: THU, statusType: 'NOT_STARTED', minutes: 0 }))).status).toBe(400);
  });
});

describe('PRD 1.5 daily log: leave days', () => {
  it('marks your own empty day as leave or half day, and undoes it', async () => {
    const full = await post(crew.ana, '/api/v1/me/mis/leave', { date: THU });
    expect(full.status, JSON.stringify(full.body)).toBe(201);
    expect(full.body).toMatchObject({ date: THU, state: 'leave', target: 0, ownMark: true });
    const half = await post(crew.ana, '/api/v1/me/mis/leave', { date: FRI, half: true });
    expect(half.body).toMatchObject({ state: 'half', target: 240 });
    await post(crew.ana, '/api/v1/worklog', entry({ date: FRI, minutes: 240 }));
    expect(await dayOf(crew.ana, FRI)).toMatchObject({ state: 'filled', target: 240 });
    // HR sees it as leave.
    const leave = (await get(AS.HR, `/api/v1/leave?from=${THU}&to=${THU}`)).body as Array<{ userName?: string }>;
    expect(JSON.stringify(leave)).toContain(`Ana Seo ${RUN}`);

    expect((await post(crew.ana, '/api/v1/me/mis/leave', { date: MON })).status).toBe(409);
    expect((await post(crew.ana, '/api/v1/me/mis/leave', { date: '2026-12-06' })).status).toBe(400);
    expect((await post(crew.ana, '/api/v1/me/mis/leave', { date: '2099-01-01' })).status).toBe(400);
    expect((await del(crew.ben, `/api/v1/me/mis/leave/${THU}`)).status).toBe(404);
    const undo = await del(crew.ana, `/api/v1/me/mis/leave/${THU}`);
    expect(undo.status).toBe(200);
    expect(undo.body.state).toBe('missing');
  });
});

describe('PRD 1.5 daily log: Team MIS and the Excel file', () => {
  type Person = { name: string; entries: number; minutes: number; filledDays: number; missingDays: string[]; shortDays: string[] };
  const team = async (who: string, extra = '') => (await get(who, `/api/v1/mis/team?from=${MON}&to=${SAT}${extra}`)).body as { people: Person[]; entries: Array<{ userName: string }> };

  it('shows a Team Leader their own team, with who has not filled it', async () => {
    const t = await team(crew.lead);
    const names = t.people.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining([`Ana Seo ${RUN}`, `Ben Seo ${RUN}`, `Lena Lead ${RUN}`]));
    expect(names).not.toContain(`Omar Web ${RUN}`);
    const ben = t.people.find((p) => p.name === `Ben Seo ${RUN}`)!;
    expect(ben).toMatchObject({ entries: 0, minutes: 0, filledDays: 0 });
    expect(ben.missingDays).toEqual([MON, TUE, WED, THU, FRI]);
    const ana = t.people.find((p) => p.name === `Ana Seo ${RUN}`)!;
    expect(ana.missingDays).toEqual([THU]);
    expect(ana.shortDays).toEqual([TUE, WED]);
    expect(t.entries.every((e) => e.userName === `Ana Seo ${RUN}`)).toBe(true);
  });

  it('Team Leaders cannot see people outside their own team', async () => {
    const outsiderId = await ctx.userId(crew.outsider);
    expect((await team(crew.lead, `&userId=${outsiderId}`)).people).toEqual([]);
  });

  it('Remind alerts only the people whose log is not complete that day, in the viewer team', async () => {
    const remind = async (who: string, body: object) => post(who, '/api/v1/mis/remind', body);
    for (const who of [AS.PM_OWN, AS.TEAM_MEMBER, AS.ACCOUNTS, AS.HR, crew.ana]) expect((await remind(who, { date: MON })).status, who).toBe(403);
    const [ana, ben, outsider] = [await ctx.userId(crew.ana), await ctx.userId(crew.ben), await ctx.userId(crew.outsider)];
    // Monday: Ana logged her 8 hours, Ben nothing. Thursday: neither.
    expect((await remind(crew.lead, { date: MON })).body).toEqual({ reminded: [ben] });
    expect((await remind(crew.lead, { date: THU })).body.reminded.sort()).toEqual([ana, ben].sort());
    expect((await remind(crew.lead, { date: THU, userId: outsider })).status).toBe(404);
    expect((await remind(crew.lead, { date: '2099-01-01' })).status).toBe(400);
    // Pressing it again replaces the alert, so nobody gets two for one day.
    await remind(crew.lead, { date: MON, userId: ben });
    const alerts = await ctx.prisma.notification.findMany({ where: { userId: ben, kind: 'LOG_REMINDER' }, orderBy: { createdAt: 'asc' } });
    expect(alerts.map((a) => a.link).sort()).toEqual([`/daily-log?day=${MON}`, `/daily-log?day=${THU}`]);
    expect(alerts.some((a) => a.title === 'Please fill your Daily Log for Monday 30 November')).toBe(true);
    expect(await ctx.prisma.notification.count({ where: { userId: outsider, kind: 'LOG_REMINDER' } })).toBe(0);
  });

  it('downloads the MIS in the SySpree template layout', async () => {
    const res = await ctx.http().get(`/api/v1/me/mis/export?from=${MON}&to=${SAT}`).set('Cookie', await as(crew.ana)).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition'], res.headers['content-disposition']).toContain(`Ana Seo ${RUN} MIS - 30th November 2026 to 5th December 2026.xlsx`);
    const files = unzipSync(new Uint8Array(res.body as Buffer));
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']!);
    for (const h of ['Client', 'Product', 'Staff Name', 'Activity', 'No Of Activities', 'Date (dd-mm-yyyy)', 'Time Spent (hr : min)', 'Comments']) expect(sheet).toContain(`>${h}<`);
    expect(sheet).toContain('>Demo Co<');
    expect(sheet).toContain('>No client<');
    expect(sheet).toMatch(/<f>SUM\(G2:G\d+\)<\/f>/);

    const lead = await get(crew.lead, `/api/v1/mis/export?from=${MON}&to=${SAT}&teamId=${crew.teamId}`);
    expect(lead.status).toBe(200);
    expect(lead.headers['content-disposition']).toContain(`MIS team ${RUN}`);
  });

  it('caps the range at about 3 months', async () => {
    expect((await get(crew.ana, '/api/v1/me/mis/days?from=2026-01-01&to=2026-12-01')).status).toBe(400);
    expect((await get(crew.ana, `/api/v1/me/mis/days?from=${TUE}&to=${MON}`)).status).toBe(400);
  });
});
