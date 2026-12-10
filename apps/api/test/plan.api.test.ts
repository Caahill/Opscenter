// Weekly Plan (PRD 1.5 weekly plan, same rules as SySpree's Loop app).
// Runs on its own teams and people. The current week is worked out from the clock, so the tests use
// "this week" and "next week" rather than fixed dates.
import { addDays, dayDate, lastWorkingDay, mondayOf, todayIn, workingDaysOf, ymd } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

let ctx: TestContext;
const as = (email: string) => ctx.cookieFor(email);
const get = async (email: string, url: string) => ctx.http().get(url).set('Cookie', await as(email));
const post = async (email: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await as(email)).send(body);
const patch = async (email: string, url: string, body: object) => ctx.http().patch(url).set('Cookie', await as(email)).send(body);
const del = async (email: string, url: string) => ctx.http().delete(url).set('Cookie', await as(email));

const email = (who: string) => `${who}.plan.${RUN}@dev.local`;
const crew = { lead: email('lead'), ana: email('ana'), ben: email('ben'), web: email('web'), outsider: email('outsider'), teamId: '', webTeamId: '', projectId: '' };

const today = todayIn('Asia/Kolkata');
const THIS = mondayOf(today);
const NEXT = ymd(addDays(dayDate(THIS), 7));
const PREV = ymd(addDays(dayDate(THIS), -7));
const NEXT_DAYS = workingDaysOf(NEXT);

type Item = { id: string; day: string | null; title: string; taskId: string | null; statusType: string; state: string; minutes: number; clientName?: string | null; handoff: { toName: string; waiting: boolean; statusType: string } | null };
type Plan = { weekOf: string; days: string[]; lastDay: string; items: Item[]; leftLastWeek: number; dueNotPlanned: number };
const plan = async (who: string, week = NEXT) => (await get(who, `/api/v1/me/plan?week=${week}`)).body as Plan;
const item = async (who: string, id: string, week = NEXT) => (await plan(who, week)).items.find((i) => i.id === id)!;

beforeAll(async () => {
  ctx = await startApp();
  const p = ctx.prisma;
  const lead = await p.user.create({ data: { email: crew.lead, name: `Lena Lead ${RUN}`, roles: ['TEAM_LEADER'] } });
  const team = await p.team.create({ data: { name: `Plan SEO ${RUN}`, department: 'SEO', leaderId: lead.id } });
  await p.user.update({ where: { id: lead.id }, data: { teamId: team.id } });
  await p.user.create({ data: { email: crew.ana, name: `Ana Plan ${RUN}`, roles: ['TEAM_MEMBER'], teamId: team.id } });
  await p.user.create({ data: { email: crew.ben, name: `Ben Plan ${RUN}`, roles: ['TEAM_MEMBER'], teamId: team.id } });
  const web = await p.team.create({ data: { name: `Plan Web ${RUN}`, department: 'WEB_DEV' } });
  await p.user.create({ data: { email: crew.web, name: `Wes Web ${RUN}`, roles: ['TEAM_MEMBER'], teamId: web.id } });
  await p.user.create({ data: { email: crew.outsider, name: `Omar Other ${RUN}`, roles: ['TEAM_MEMBER'], teamId: web.id } });
  const project = await p.project.findFirstOrThrow({ where: { department: 'SEO', client: { companyName: 'Demo Co' } } });
  Object.assign(crew, { teamId: team.id, webTeamId: web.id, projectId: project.id });
});
afterAll(() => ctx.close());

describe('PRD 1.5 weekly plan: who may use it', () => {
  it('lets every role plan their own week, and gives the team view to Admin and Team Leaders', async () => {
    for (const who of [AS.ADMIN, AS.PM_OWN, AS.TEAM_LEADER, AS.TEAM_MEMBER, AS.ACCOUNTS, AS.HR]) {
      const res = await get(who, `/api/v1/me/plan?week=${NEXT}`);
      expect(res.status, who).toBe(200);
      expect(res.body.days, who).toEqual(NEXT_DAYS);
      expect(res.body.lastDay, who).toBe(lastWorkingDay(NEXT));
    }
    for (const who of [AS.ADMIN, AS.TEAM_LEADER]) expect((await get(who, `/api/v1/plans?week=${NEXT}`)).status, who).toBe(200);
    for (const who of [AS.PM_OWN, AS.TEAM_MEMBER, AS.ACCOUNTS, AS.HR]) expect((await get(who, `/api/v1/plans?week=${NEXT}`)).status, who).toBe(403);
  });

  it('lets HR plan "No client" work but not client work', async () => {
    const res = await post(AS.HR, '/api/v1/plan-items', { weekOf: NEXT, title: `Interviews ${RUN}` });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ statusType: 'NOT_STARTED', state: 'open' });
    expect(res.body.taskId).toBeUndefined();
    expect((await post(AS.HR, '/api/v1/plan-items', { weekOf: NEXT, title: 'x', projectId: crew.projectId })).status).toBe(403);
    await del(AS.HR, `/api/v1/plan-items/${res.body.id}`);
  });

  it('checks the week and the day', async () => {
    expect((await post(crew.ana, '/api/v1/plan-items', { weekOf: ymd(addDays(dayDate(NEXT), 1)), title: 'x' })).status).toBe(400);
    expect((await post(crew.ana, '/api/v1/plan-items', { weekOf: NEXT, day: ymd(addDays(dayDate(NEXT), 6)), title: 'x' })).status).toBe(400);
    expect((await post(crew.ana, '/api/v1/plan-items', { weekOf: PREV, title: 'x' })).status).toBe(400);
    expect((await get(crew.ana, `/api/v1/me/plan?week=${ymd(addDays(dayDate(NEXT), 2))}`)).status).toBe(400);
  });
});

describe('PRD 1.5 weekly plan: priorities and To do tasks', () => {
  it('keeps the status of a "No client" priority on the plan', async () => {
    const res = await post(crew.ana, '/api/v1/plan-items', { weekOf: NEXT, title: `Team training ${RUN}` });
    expect(res.status).toBe(201);
    const up = await patch(crew.ana, `/api/v1/plan-items/${res.body.id}`, { statusType: 'DONE' });
    expect(up.body).toMatchObject({ statusType: 'DONE', state: 'done' });
  });

  it('makes a client priority your own To do, due on its day, and follows its status both ways', async () => {
    const day = NEXT_DAYS[2]!;
    const res = await post(crew.ana, '/api/v1/plan-items', { weekOf: NEXT, day, projectId: crew.projectId, title: `Blog keywords ${RUN}` });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ day, clientName: 'Demo Co', statusType: 'NOT_STARTED', state: 'open' });
    const taskId = res.body.taskId as string;
    const task = (await get(crew.ana, `/api/v1/tasks/${taskId}`)).body;
    expect(task).toMatchObject({ assigneeName: `Ana Plan ${RUN}`, statusType: 'NOT_STARTED' });
    expect(task.dueDate.slice(0, 10)).toBe(day);
    const todo = (await get(crew.ana, '/api/v1/me/tasks?view=todo')).body as Array<{ id: string }>;
    expect(todo.map((t) => t.id)).toContain(taskId);

    // Change it on the plan: the task follows.
    expect((await patch(crew.ana, `/api/v1/plan-items/${res.body.id}`, { statusType: 'ACTIVE' })).body).toMatchObject({ statusType: 'ACTIVE', state: 'wip' });
    expect((await get(crew.ana, `/api/v1/tasks/${taskId}`)).body.statusType).toBe('ACTIVE');
    // Change it on My tasks: the plan follows.
    await patch(crew.ana, `/api/v1/tasks/${taskId}`, { statusType: 'DONE' });
    expect(await item(crew.ana, res.body.id)).toMatchObject({ statusType: 'DONE', state: 'done' });
  });

  it('moves the To do due date with the day, and uses the last working day for "any day"', async () => {
    const res = await post(crew.ana, '/api/v1/plan-items', { weekOf: NEXT, day: NEXT_DAYS[0], projectId: crew.projectId, title: `Backlinks ${RUN}` });
    const taskId = res.body.taskId as string;
    await patch(crew.ana, `/api/v1/plan-items/${res.body.id}`, { day: NEXT_DAYS[3] });
    expect((await get(crew.ana, `/api/v1/tasks/${taskId}`)).body.dueDate.slice(0, 10)).toBe(NEXT_DAYS[3]);
    const any = await patch(crew.ana, `/api/v1/plan-items/${res.body.id}`, { day: null });
    expect(any.body.day).toBeNull();
    expect((await get(crew.ana, `/api/v1/tasks/${taskId}`)).body.dueDate.slice(0, 10)).toBe(lastWorkingDay(NEXT));
  });

  it('refuses the same work twice on the same day, and reuses an open task with the same work', async () => {
    const body = { weekOf: NEXT, day: NEXT_DAYS[1], projectId: crew.projectId, title: `GMB posts ${RUN}` };
    const a = await post(crew.ana, '/api/v1/plan-items', body);
    expect((await post(crew.ana, '/api/v1/plan-items', body)).status).toBe(409);
    const b = await post(crew.ana, '/api/v1/plan-items', { ...body, day: NEXT_DAYS[4] });
    expect(b.status).toBe(201);
    expect(b.body.taskId).toBe(a.body.taskId);
  });

  it('lets only the owner change or remove a priority', async () => {
    const res = await post(crew.ana, '/api/v1/plan-items', { weekOf: NEXT, title: `Private ${RUN}` });
    expect((await patch(crew.ben, `/api/v1/plan-items/${res.body.id}`, { title: 'Mine now' })).status).toBe(404);
    expect((await patch(crew.lead, `/api/v1/plan-items/${res.body.id}`, { title: 'Mine now' })).status).toBe(404);
    expect((await del(crew.ben, `/api/v1/plan-items/${res.body.id}`)).status).toBe(404);
  });

  it('removes an untouched To do with its priority, and keeps one that has work on it', async () => {
    const a = await post(crew.ana, '/api/v1/plan-items', { weekOf: NEXT, projectId: crew.projectId, title: `Untouched ${RUN}` });
    expect((await del(crew.ana, `/api/v1/plan-items/${a.body.id}`)).status).toBe(200);
    expect((await get(AS.ADMIN, `/api/v1/tasks/${a.body.taskId}`)).status).toBe(404);

    const b = await post(crew.ana, '/api/v1/plan-items', { weekOf: NEXT, projectId: crew.projectId, title: `Started ${RUN}` });
    await patch(crew.ana, `/api/v1/plan-items/${b.body.id}`, { statusType: 'ACTIVE' });
    await del(crew.ana, `/api/v1/plan-items/${b.body.id}`);
    expect((await get(crew.ana, `/api/v1/tasks/${b.body.taskId}`)).body.statusType).toBe('ACTIVE');
  });
});

describe('PRD 1.5 weekly plan: the plan and the MIS', () => {
  it('links Daily Log work with the same client and work to the priority task', async () => {
    const res = await post(crew.ben, '/api/v1/plan-items', { weekOf: THIS, projectId: crew.projectId, title: `Meta descriptions ${RUN}` });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const activity = await ctx.prisma.misActivity.findUniqueOrThrow({ where: { name: 'On Page' } });
    const product = await ctx.prisma.misProduct.findUniqueOrThrow({ where: { name: 'SEO' } });
    const log = await post(crew.ben, '/api/v1/worklog', {
      date: THIS, projectId: crew.projectId, title: `meta descriptions ${RUN}`, activityId: activity.id, productId: product.id, minutes: 90, statusType: 'ACTIVE',
    });
    expect(log.status, JSON.stringify(log.body)).toBe(201);
    expect(log.body).toMatchObject({ taskId: res.body.taskId, taskStatus: 'ACTIVE' });
    expect(await item(crew.ben, res.body.id, THIS)).toMatchObject({ minutes: 90, state: 'wip', statusType: 'ACTIVE' });
    // A To do from the Daily Log for the same work does not make a second task.
    const again = await post(crew.ben, '/api/v1/worklog', { date: THIS, projectId: crew.projectId, title: `Meta descriptions ${RUN}`, activityId: activity.id, productId: product.id, minutes: 0, statusType: 'NOT_STARTED' });
    expect(again.body).toMatchObject({ entry: null, taskId: res.body.taskId });
  });

  it('puts tasks you are given or take into this week, and takes them out when you give them back', async () => {
    const benId = await ctx.userId(crew.ben);
    const given = await post(AS.ADMIN, '/api/v1/tasks', { projectId: crew.projectId, title: `Given to Ben ${RUN}`, assigneeId: benId });
    let mine = await plan(crew.ben, THIS);
    const line = mine.items.find((i) => i.taskId === given.body.id);
    expect(line).toBeTruthy();
    expect(line!.title).toBe(`Given to Ben ${RUN}`);

    const queued = await post(AS.ADMIN, '/api/v1/tasks', { projectId: crew.projectId, title: `Queue for plan ${RUN}`, teamId: crew.teamId, queue: true });
    expect((await post(crew.ben, `/api/v1/tasks/${queued.body.id}/take`)).status).toBe(201);
    mine = await plan(crew.ben, THIS);
    expect(mine.items.some((i) => i.taskId === queued.body.id)).toBe(true);
    await post(crew.ben, `/api/v1/tasks/${queued.body.id}/give-back`);
    mine = await plan(crew.ben, THIS);
    expect(mine.items.some((i) => i.taskId === queued.body.id)).toBe(false);
  });

  it('carries last week unfinished priorities over to this week', async () => {
    const benId = await ctx.userId(crew.ben);
    const p = ctx.prisma;
    const open = await p.task.create({ data: { projectId: crew.projectId, title: `Left over ${RUN}`, type: 'DELIVERABLE', assigneeId: benId, createdById: benId, description: 'Weekly plan · week of last week' } });
    await p.planItem.createMany({
      data: [
        { userId: benId, weekOf: dayDate(PREV), projectId: crew.projectId, title: `Left over ${RUN}`, taskId: open.id },
        { userId: benId, weekOf: dayDate(PREV), title: `Finished ${RUN}`, statusType: 'DONE' },
        { userId: benId, weekOf: dayDate(PREV), title: `Not started ${RUN}` },
      ],
    });
    expect((await plan(crew.ben, THIS)).leftLastWeek).toBe(2);
    const res = await post(crew.ben, '/api/v1/me/plan/carry-over', { weekOf: THIS });
    expect(res.status).toBe(201);
    const titles = (res.body as Plan).items.map((i) => i.title);
    expect(titles).toEqual(expect.arrayContaining([`Left over ${RUN}`, `Not started ${RUN}`]));
    expect(titles).not.toContain(`Finished ${RUN}`);
    expect(res.body.leftLastWeek).toBe(0);
    expect((await get(crew.ben, `/api/v1/tasks/${open.id}`)).body.dueDate.slice(0, 10)).toBe(lastWorkingDay(THIS));
    // Running it again adds nothing.
    expect(((await post(crew.ben, '/api/v1/me/plan/carry-over', { weekOf: THIS })).body as Plan).items.length).toBe((res.body as Plan).items.length);
  });

  it('marks a priority of a finished week with no MIS as not worked on', async () => {
    const benId = await ctx.userId(crew.ben);
    const row = await ctx.prisma.planItem.create({ data: { userId: benId, weekOf: dayDate(PREV), title: `Missed ${RUN}` } });
    expect(await item(crew.ben, row.id, PREV)).toMatchObject({ state: 'missed' });
  });
});

describe('PRD 1.5 weekly plan: Assign to Web', () => {
  it('hands the next step of a finished priority to a team queue', async () => {
    const res = await post(crew.ana, '/api/v1/plan-items', { weekOf: NEXT, projectId: crew.projectId, title: `Content for new page ${RUN}` });
    expect((await post(crew.ana, `/api/v1/plan-items/${res.body.id}/handoff`, { teamId: crew.webTeamId })).status).toBe(422);
    await patch(crew.ana, `/api/v1/plan-items/${res.body.id}`, { statusType: 'DONE' });
    const h = await post(crew.ana, `/api/v1/plan-items/${res.body.id}/handoff`, { teamId: crew.webTeamId, title: `Build the new page ${RUN}` });
    expect(h.status, JSON.stringify(h.body)).toBe(201);
    expect(h.body.handoff).toMatchObject({ toName: `Plan Web ${RUN} team`, waiting: true, statusType: 'NOT_STARTED' });
    const queue = (await get(crew.web, '/api/v1/me/tasks?view=queue')).body as Array<{ title: string }>;
    expect(queue.map((q) => q.title)).toContain(`Build the new page ${RUN}`);
    expect((await post(crew.ana, `/api/v1/plan-items/${res.body.id}/handoff`, { teamId: crew.webTeamId })).status).toBe(409);
  });

  it('needs a client and is not for Accounts or HR', async () => {
    const res = await post(crew.ana, '/api/v1/plan-items', { weekOf: NEXT, title: `No client step ${RUN}` });
    await patch(crew.ana, `/api/v1/plan-items/${res.body.id}`, { statusType: 'DONE' });
    expect((await post(crew.ana, `/api/v1/plan-items/${res.body.id}/handoff`, { teamId: crew.webTeamId })).status).toBe(400);
    for (const who of [AS.ACCOUNTS, AS.HR]) expect((await post(who, `/api/v1/plan-items/x/handoff`, { teamId: crew.webTeamId })).status, who).toBe(403);
  });
});

describe('PRD 1.5 weekly plan: team view', () => {
  it('shows a Team Leader the plans of their own team only', async () => {
    const people = (await get(crew.lead, `/api/v1/plans?week=${NEXT}`)).body as Array<{ name: string; items: Item[] }>;
    const names = people.map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining([`Ana Plan ${RUN}`, `Ben Plan ${RUN}`, `Lena Lead ${RUN}`]));
    expect(names).not.toContain(`Omar Other ${RUN}`);
    expect(people.find((p) => p.name === `Ana Plan ${RUN}`)!.items.length).toBeGreaterThan(3);
    const admin = (await get(AS.ADMIN, `/api/v1/plans?week=${NEXT}&teamId=${crew.webTeamId}`)).body as Array<{ name: string }>;
    expect(admin.map((p) => p.name).sort()).toEqual([`Omar Other ${RUN}`, `Wes Web ${RUN}`]);
  });
});
