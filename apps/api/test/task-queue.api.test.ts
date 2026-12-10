// Loop-style My tasks (PRD 1.5 team queue): giving tasks, the team queue, I assigned and the band.
// Runs on its own team and people so reruns and other suites do not affect the counts.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

let ctx: TestContext;
const as = (email: string) => ctx.cookieFor(email);
const get = async (email: string, url: string) => ctx.http().get(url).set('Cookie', await as(email));
const post = async (email: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await as(email)).send(body);
const patch = async (email: string, url: string, body: object) => ctx.http().patch(url).set('Cookie', await as(email)).send(body);

const crew = { lead: '', ana: '', ben: '', outsider: '', teamId: '', projectId: '' };
const email = (who: string) => `${who}.queue.${RUN}@dev.local`;

beforeAll(async () => {
  ctx = await startApp();
  const p = ctx.prisma;
  const lead = await p.user.create({ data: { email: email('lead'), name: `Lena Lead ${RUN}`, roles: ['TEAM_LEADER'] } });
  const team = await p.team.create({ data: { name: `Queue team ${RUN}`, department: 'WEB_DEV', leaderId: lead.id } });
  await p.user.update({ where: { id: lead.id }, data: { teamId: team.id } });
  await p.user.create({ data: { email: email('ana'), name: `Ana Web ${RUN}`, roles: ['TEAM_MEMBER'], teamId: team.id } });
  await p.user.create({ data: { email: email('ben'), name: `Ben Web ${RUN}`, roles: ['TEAM_MEMBER'], teamId: team.id } });
  const other = await p.team.create({ data: { name: `Other team ${RUN}`, department: 'SEO' } });
  await p.user.create({ data: { email: email('outsider'), name: `Omar Seo ${RUN}`, roles: ['TEAM_MEMBER'], teamId: other.id } });
  // A project none of the crew works on: in Loop anyone can give a task for any client.
  const project = await p.project.findFirstOrThrow({ where: { department: 'SEO', client: { companyName: 'Demo Co' } } });
  Object.assign(crew, { lead: email('lead'), ana: email('ana'), ben: email('ben'), outsider: email('outsider'), teamId: team.id, projectId: project.id });
});
afterAll(() => ctx.close());

const view = async (who: string, v: string) => (await get(who, `/api/v1/me/tasks?view=${v}`)).body as Array<{ id: string; title: string; assigneeName: string | null; teamName: string | null; createdByName: string | null; queuedAt: string | null }>;
const titles = (rows: Array<{ title: string }>) => rows.map((r) => r.title);

describe('PRD 1.5 team queue: who may use it', () => {
  it('gives the band and the project picker to task roles, and denies Accounts and HR', async () => {
    for (const who of [AS.ADMIN, AS.PM_OWN, AS.TEAM_LEADER, AS.TEAM_MEMBER]) {
      expect((await get(who, '/api/v1/me/task-summary')).status, who).toBe(200);
      expect((await get(who, '/api/v1/task-projects')).status, who).toBe(200);
    }
    for (const who of [AS.ACCOUNTS, AS.HR]) {
      expect((await get(who, '/api/v1/me/task-summary')).status, who).toBe(403);
      expect((await get(who, '/api/v1/task-projects')).status, who).toBe(403);
      expect((await post(who, '/api/v1/tasks', { projectId: crew.projectId, title: 'x' })).status, who).toBe(403);
    }
  });

  it('lets a PM give tasks but not take from a queue (no team)', async () => {
    expect(await view(AS.PM_OWN, 'queue')).toEqual([]);
    const t = await post(AS.ADMIN, '/api/v1/tasks', { projectId: crew.projectId, title: `PM cannot take ${RUN}`, teamId: crew.teamId, queue: true });
    expect((await post(AS.PM_OWN, `/api/v1/tasks/${t.body.id}/take`)).status).toBe(403);
  });
});

describe('PRD 1.5 team queue: giving a task to a person', () => {
  it('lets a Team Member give a task on any open project to anyone, and keeps it under I assigned', async () => {
    const leadId = await ctx.userId(crew.lead);
    const res = await post(crew.ana, '/api/v1/tasks', { projectId: crew.projectId, title: `Fix the hero banner ${RUN}`, assigneeId: leadId, dueDate: '2031-01-10' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ assigneeId: leadId, createdByName: `Ana Web ${RUN}` });
    expect(titles(await view(crew.ana, 'assigned'))).toContain(`Fix the hero banner ${RUN}`);
    expect(titles(await view(crew.ana, 'todo'))).not.toContain(`Fix the hero banner ${RUN}`);
    expect(titles(await view(crew.lead, 'todo'))).toContain(`Fix the hero banner ${RUN}`);
    // The old "this week" list is still only the member's own tasks.
    const week = (await get(crew.ana, '/api/v1/me/tasks?range=week')).body as Array<{ title: string }>;
    expect(titles(week)).not.toContain(`Fix the hero banner ${RUN}`);
    // The receiver hears about it.
    const n = await ctx.prisma.notification.findFirst({ where: { userId: leadId, kind: 'ASSIGNED', link: `/tasks/${res.body.id}` } });
    expect(n?.title).toContain('Fix the hero banner');
  });

  it('defaults a Team Member’s task to themselves and still blocks other edits', async () => {
    const res = await post(crew.ben, '/api/v1/tasks', { projectId: crew.projectId, title: `My own note ${RUN}` });
    expect(res.status).toBe(201);
    expect(res.body.assigneeId).toBe(await ctx.userId(crew.ben));
    expect((await patch(crew.ben, `/api/v1/tasks/${res.body.id}`, { title: 'Renamed' })).status).toBe(403);
    expect((await patch(crew.ben, `/api/v1/tasks/${res.body.id}`, { statusType: 'ACTIVE' })).status).toBe(200);
  });

  it('lets only the person who gave a task hand it to someone else', async () => {
    const benId = await ctx.userId(crew.ben);
    const t = await post(crew.ana, '/api/v1/tasks', { projectId: crew.projectId, title: `Hand over ${RUN}`, assigneeId: await ctx.userId(crew.lead) });
    expect((await post(crew.ben, `/api/v1/tasks/${t.body.id}/reassign`, { assigneeId: benId })).status).toBe(404);
    const moved = await post(crew.ana, `/api/v1/tasks/${t.body.id}/reassign`, { assigneeId: benId });
    expect(moved.status).toBe(201);
    expect(moved.body.assigneeId).toBe(benId);
    expect((await post(crew.ana, `/api/v1/tasks/${t.body.id}/reassign`, {})).status).toBe(400);
  });
});

describe('PRD 1.5 team queue: giving a task to a team', () => {
  it('queues the task, tells the team, lets the first person take it and tells the giver', async () => {
    const res = await post(crew.outsider, '/api/v1/tasks', { projectId: crew.projectId, title: `Speed fixes ${RUN}`, teamId: crew.teamId, queue: true });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ assigneeId: null, teamName: `Queue team ${RUN}` });
    expect(res.body.queuedAt).toBeTruthy();
    const id = res.body.id as string;

    // Everyone in the team (members and leader) is told; the outsider is not.
    for (const who of [crew.ana, crew.ben, crew.lead]) {
      const uid = await ctx.userId(who);
      expect(await ctx.prisma.notification.count({ where: { userId: uid, kind: 'TEAM_QUEUE', dedupeKey: `queue:${id}` } }), who).toBe(1);
      expect(titles(await view(who, 'queue')), who).toContain(`Speed fixes ${RUN}`);
    }
    expect(titles(await view(crew.outsider, 'queue'))).not.toContain(`Speed fixes ${RUN}`);
    const given = (await view(crew.outsider, 'assigned')).find((t) => t.id === id);
    expect(given).toMatchObject({ assigneeName: null, teamName: `Queue team ${RUN}` });

    // Someone from another team cannot take it.
    expect((await post(crew.outsider, `/api/v1/tasks/${id}/take`)).status).toBe(404);

    const took = await post(crew.ana, `/api/v1/tasks/${id}/take`);
    expect(took.status).toBe(201);
    expect(took.body.assigneeName).toBe(`Ana Web ${RUN}`);
    const late = await post(crew.ben, `/api/v1/tasks/${id}/take`);
    expect(late.status).toBe(409);
    expect(late.body.error.message).toBe(`Ana Web ${RUN} has already taken this task`);
    expect(titles(await view(crew.ben, 'queue'))).not.toContain(`Speed fixes ${RUN}`);
    expect(titles(await view(crew.ana, 'todo'))).toContain(`Speed fixes ${RUN}`);
    expect((await view(crew.outsider, 'assigned')).find((t) => t.id === id)?.assigneeName).toBe(`Ana Web ${RUN}`);
    const outsiderId = await ctx.userId(crew.outsider);
    expect(await ctx.prisma.notification.count({ where: { userId: outsiderId, kind: 'TASK_TAKEN', dedupeKey: `taken:${id}` } })).toBe(1);

    // Took the wrong one: give it back, and it is open for the team again.
    expect((await post(crew.ben, `/api/v1/tasks/${id}/give-back`)).status).toBe(404);
    expect((await post(crew.ana, `/api/v1/tasks/${id}/give-back`)).status).toBe(201);
    expect(titles(await view(crew.ben, 'queue'))).toContain(`Speed fixes ${RUN}`);
    expect((await post(crew.ben, `/api/v1/tasks/${id}/take`)).status).toBe(201);

    // History keeps who took it and who gave it back.
    const kinds = (await ctx.prisma.activityLog.findMany({ where: { taskId: id }, orderBy: { at: 'asc' } })).map((a) => a.kind);
    expect(kinds).toEqual(['TASK_CREATED', 'TASK_TAKEN', 'TASK_GIVEN_BACK', 'TASK_TAKEN']);
  });

  it('lets the giver move a person’s task into a team queue', async () => {
    const t = await post(crew.outsider, '/api/v1/tasks', { projectId: crew.projectId, title: `Requeue me ${RUN}`, assigneeId: await ctx.userId(crew.ana) });
    const moved = await post(crew.outsider, `/api/v1/tasks/${t.body.id}/reassign`, { teamId: crew.teamId });
    expect(moved.body).toMatchObject({ assigneeId: null, teamName: `Queue team ${RUN}` });
    expect(titles(await view(crew.ben, 'queue'))).toContain(`Requeue me ${RUN}`);
  });

  it('rejects a queue without a team, or with a person as well', async () => {
    expect((await post(crew.ana, '/api/v1/tasks', { projectId: crew.projectId, title: 'x', queue: true })).status).toBe(400);
    expect((await post(crew.ana, '/api/v1/tasks', { projectId: crew.projectId, title: 'x', queue: true, teamId: crew.teamId, assigneeId: await ctx.userId(crew.ben) })).status).toBe(400);
  });
});

describe('PRD 1.5 team queue: the My tasks band', () => {
  it('counts overdue, due this week and the tabs for the viewer only', async () => {
    const lead = crew.lead;
    const before = (await get(lead, '/api/v1/me/task-summary')).body as Record<string, number>;
    const leadId = await ctx.userId(lead);
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    await post(AS.ADMIN, '/api/v1/tasks', { projectId: crew.projectId, title: `Late ${RUN}`, assigneeId: leadId, dueDate: day(-3) });
    await post(AS.ADMIN, '/api/v1/tasks', { projectId: crew.projectId, title: `Later ${RUN}`, assigneeId: leadId, dueDate: day(40) });
    const after = (await get(lead, '/api/v1/me/task-summary')).body as Record<string, number>;
    expect(after.overdue).toBe(before.overdue! + 1);
    expect(after.todo).toBe(before.todo! + 2);
    expect(after.dueThisWeek).toBe(before.dueThisWeek);
    expect(Object.keys(after).sort()).toEqual(['assigned', 'dueThisWeek', 'overdue', 'queue', 'todo']);
  });

  it('lists my closed tasks from the last 30 days under Done', async () => {
    const t = await post(crew.ben, '/api/v1/tasks', { projectId: crew.projectId, title: `Finished ${RUN}` });
    await patch(crew.ben, `/api/v1/tasks/${t.body.id}`, { statusType: 'DONE' });
    expect(titles(await view(crew.ben, 'done'))).toContain(`Finished ${RUN}`);
    expect(titles(await view(crew.ben, 'todo'))).not.toContain(`Finished ${RUN}`);
  });
});
