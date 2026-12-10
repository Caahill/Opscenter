// Team dashboard (PRD 1.5 team dashboard, same as the Dashboard in SySpree's Loop app).
// Runs on its own teams and people, in the current week.
import { addDays, dayDate, mondayOf, todayIn, ymd } from '@opshub/shared';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

let ctx: TestContext;
const as = (email: string) => ctx.cookieFor(email);
const get = async (email: string, url: string) => ctx.http().get(url).set('Cookie', await as(email));
const file = async (email: string, url: string) =>
  ctx
    .http()
    .get(url)
    .set('Cookie', await as(email))
    .buffer(true)
    .parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });

const email = (who: string) => `${who}.dash.${RUN}@dev.local`;
const crew = { lead: email('lead'), ana: email('ana'), ben: email('ben'), wes: email('wes'), teamId: '', webTeamId: '', projectId: '', anaId: '', wesId: '' };
const today = todayIn('Asia/Kolkata');
const WEEK = mondayOf(today);

type Counts = { minutes: number; entries: number; open: number; progress: number; waiting: number; finished: number; overdue: number };
type Task = { id: string; title: string; clientName: string; statusType: string; assigneeName: string | null; queueName: string | null; overdue: boolean; updates: string[] };
type Person = { userId: string; name: string; counts: Counts; todayMinutes: number; todayGoal: number; now: { kind: string; title: string } | null; tasks: Task[]; logs: Array<{ title: string; minutes: number }> };
type Dash = { weekOf: string; counts: Counts; teams: Array<{ teamId: string; name: string; queued: number; counts: Counts }>; people: Person[]; gaveOut: Task[] };
const dash = async (who: string, extra = '') => {
  const res = await get(who, `/api/v1/team-dashboard?week=${WEEK}${extra}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as Dash;
};

beforeAll(async () => {
  ctx = await startApp();
  const p = ctx.prisma;
  const lead = await p.user.create({ data: { email: crew.lead, name: `Lena Lead ${RUN}`, roles: ['TEAM_LEADER'] } });
  const team = await p.team.create({ data: { name: `Dash SEO ${RUN}`, department: 'SEO', leaderId: lead.id } });
  await p.user.update({ where: { id: lead.id }, data: { teamId: team.id } });
  const ana = await p.user.create({ data: { email: crew.ana, name: `Ana Dash ${RUN}`, roles: ['TEAM_MEMBER'], teamId: team.id } });
  await p.user.create({ data: { email: crew.ben, name: `Ben Dash ${RUN}`, roles: ['TEAM_MEMBER'], teamId: team.id } });
  const web = await p.team.create({ data: { name: `Dash Web ${RUN}`, department: 'WEB_DEV' } });
  const wes = await p.user.create({ data: { email: crew.wes, name: `Wes Dash ${RUN}`, roles: ['TEAM_MEMBER'], teamId: web.id } });
  const project = await p.project.findFirstOrThrow({ where: { department: 'SEO', client: { companyName: 'Demo Co' } } });
  Object.assign(crew, { teamId: team.id, webTeamId: web.id, projectId: project.id, anaId: ana.id, wesId: wes.id });

  const task = (data: object) => p.task.create({ data: { projectId: project.id, type: 'DELIVERABLE', createdById: lead.id, ...data } as never });
  await task({ title: `Working on ${RUN}`, assigneeId: ana.id, statusType: 'ACTIVE' });
  await task({ title: `Late ${RUN}`, assigneeId: ana.id, dueDate: addDays(dayDate(today), -3) });
  await task({ title: `Finished ${RUN}`, assigneeId: ana.id, statusType: 'DONE', completedAt: new Date() });
  await task({ title: `Old and done ${RUN}`, assigneeId: ana.id, statusType: 'DONE', completedAt: addDays(dayDate(WEEK), -20), createdAt: addDays(dayDate(WEEK), -30) });
  await task({ title: `Queued for SEO ${RUN}`, teamId: team.id, queuedAt: new Date() });
  // SEO hands work to Web (Loop "SEO gave to other teams").
  await task({ title: `Build page ${RUN}`, assigneeId: wes.id, createdById: ana.id });
  await p.workLog.create({ data: { userId: ana.id, date: dayDate(today), title: `Backlinks ${RUN}`, minutes: 90, clientId: project.clientId, projectId: project.id } });
  await p.workLog.create({ data: { userId: wes.id, date: dayDate(today), title: `Hidden from SEO lead ${RUN}`, minutes: 30 } });
});
afterAll(() => ctx.close());

describe('PRD 1.5 team dashboard: who may see it', () => {
  it('is for Admin and Team Leaders only (the same people as Team MIS)', async () => {
    for (const who of [AS.ADMIN, AS.TEAM_LEADER]) {
      expect((await get(who, `/api/v1/team-dashboard?week=${WEEK}`)).status, who).toBe(200);
      expect((await file(who, `/api/v1/team-dashboard/export?week=${WEEK}`)).status, who).toBe(200);
    }
    for (const who of [AS.PM_OWN, AS.TEAM_MEMBER, AS.ACCOUNTS, AS.HR]) {
      expect((await get(who, `/api/v1/team-dashboard?week=${WEEK}`)).status, who).toBe(403);
      expect((await get(who, `/api/v1/team-dashboard/export?week=${WEEK}`)).status, who).toBe(403);
    }
  });

  it('shows a Team Leader their own team only', async () => {
    const d = await dash(crew.lead);
    const names = d.people.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining([`Ana Dash ${RUN}`, `Ben Dash ${RUN}`, `Lena Lead ${RUN}`]));
    expect(names).not.toContain(`Wes Dash ${RUN}`);
    expect(d.teams.map((t) => t.name)).toEqual([`Dash SEO ${RUN}`]);
    expect(JSON.stringify(d)).not.toContain(`Hidden from SEO lead ${RUN}`);
    expect((await dash(crew.lead, `&userId=${crew.wesId}`)).people).toEqual([]);
  });

  it('needs a Monday', async () => {
    expect((await get(crew.lead, `/api/v1/team-dashboard?week=${ymd(addDays(dayDate(WEEK), 1))}`)).status).toBe(400);
  });
});

describe('PRD 1.5 team dashboard: numbers', () => {
  it('counts the week log and the tasks as they stand now, per person, overdue first', async () => {
    const d = await dash(crew.lead, `&teamId=${crew.teamId}`);
    expect(d.weekOf).toBe(WEEK);
    const ana = d.people[0]!;
    expect(ana.name).toBe(`Ana Dash ${RUN}`);
    expect(ana.counts).toEqual({ minutes: 90, entries: 1, open: 2, progress: 1, waiting: 0, finished: 1, overdue: 1 });
    expect(ana.now).toMatchObject({ kind: 'task', title: `Working on ${RUN}` });
    expect(ana.todayMinutes).toBe(90);
    expect(ana.tasks.map((t) => t.title).sort()).toEqual([`Finished ${RUN}`, `Late ${RUN}`, `Working on ${RUN}`]);
    expect(ana.tasks.find((t) => t.title === `Late ${RUN}`)).toMatchObject({ overdue: true, clientName: 'Demo Co' });
    expect(ana.logs.map((l) => l.title)).toEqual([`Backlinks ${RUN}`]);
    expect(d.counts).toMatchObject({ minutes: 90, open: 2, finished: 1, overdue: 1 });
    const ben = d.people.find((p) => p.name === `Ben Dash ${RUN}`)!;
    expect(ben.now).toBeNull();
  });

  it('shows team cards with the queue', async () => {
    const d = await dash(AS.ADMIN, `&teamId=${crew.teamId}`);
    const seo = d.teams.find((t) => t.teamId === crew.teamId)!;
    expect(seo).toMatchObject({ queued: 1 });
    expect(seo.counts).toMatchObject({ minutes: 90, open: 2, finished: 1, overdue: 1 });
    // Team cards stay for every team even with a team picked.
    expect(d.teams.some((t) => t.teamId === crew.webTeamId)).toBe(true);
    expect(d.people.every((p) => p.name !== `Wes Dash ${RUN}`)).toBe(true);
  });

  it('lists the tasks a team gave to other teams', async () => {
    const d = await dash(crew.lead, `&teamId=${crew.teamId}`);
    expect(d.gaveOut.map((t) => t.title)).toEqual([`Build page ${RUN}`]);
    expect(d.gaveOut[0]).toMatchObject({ assigneeName: `Wes Dash ${RUN}` });
    expect((await dash(crew.lead)).gaveOut).toEqual([]);
  });

  it('filters by client', async () => {
    const other = await ctx.prisma.client.findFirstOrThrow({ where: { companyName: { not: 'Demo Co' } } });
    const d = await dash(crew.lead, `&teamId=${crew.teamId}&clientId=${other.id}`);
    expect(d.counts).toMatchObject({ minutes: 0, open: 0 });
  });

  it('records what happened to a task in the week', async () => {
    const t = await ctx.prisma.task.findFirstOrThrow({ where: { title: `Late ${RUN}` } });
    await ctx.http().patch(`/api/v1/tasks/${t.id}`).set('Cookie', await as(crew.ana)).send({ statusType: 'ACTIVE' });
    const d = await dash(crew.lead, `&userId=${crew.anaId}`);
    const late = d.people[0]!.tasks.find((x) => x.id === t.id)!;
    expect(late.updates.join(' ')).toContain(`Ana Dash ${RUN}: moved it to In progress`);
  });
});

describe('PRD 1.5 team dashboard: Download week', () => {
  it('has a Summary, one sheet per team and, with a team picked, one per person', async () => {
    const res = await file(crew.lead, `/api/v1/team-dashboard/export?week=${WEEK}&teamId=${crew.teamId}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toContain(`Dash SEO ${RUN} Team report - `);
    const files = unzipSync(new Uint8Array(res.body as Buffer));
    const book = strFromU8(files['xl/workbook.xml']!);
    for (const s of ['Summary', `Dash SEO ${RUN}`, `Ana Dash ${RUN}`, `Ben Dash ${RUN}`, `Lena Lead ${RUN}`]) expect(book).toContain(`name="${s}"`);
    const team = strFromU8(files['xl/worksheets/sheet2.xml']!);
    for (const s of [`Tasks given to Dash SEO ${RUN}`, `Tasks Dash SEO ${RUN} gave to other teams`, `Work logged by Dash SEO ${RUN}`, `Build page ${RUN}`, `Backlinks ${RUN}`, `Late ${RUN}`]) expect(team).toContain(s);
    expect(team).not.toContain(`Old and done ${RUN}`);
    expect(team).not.toContain(`Hidden from SEO lead ${RUN}`);
  });

  it('without filters has only the Summary and team sheets', async () => {
    const res = await file(crew.lead, `/api/v1/team-dashboard/export?week=${WEEK}`);
    const book = strFromU8(unzipSync(new Uint8Array(res.body as Buffer))['xl/workbook.xml']!);
    expect(book).toContain('name="Summary"');
    expect(book).not.toContain(`name="Ana Dash ${RUN}"`);
    expect(res.headers['content-disposition']).toContain('Team report - ');
  });
});
