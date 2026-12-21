// Content Tracker (PRD 1.5, from Loop): Admin, the SEO and Advanced SEO teams, and people Admin gave
// content.tracker to. Blogs are one row each and move through six steps; pages count up with +1.
import type { ContentItemView, ContentMonthView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let demoId: string;
let writerId: string;
const WRITER = `writer.content.${RUN}@dev.local`;
const OTHER_CONTENT = `other.content.${RUN}@dev.local`;
const ADV = `adv.content.${RUN}@dev.local`;
const WEB = `web.content.${RUN}@dev.local`;
const MONTH = '2030-05';
const NEXT = '2030-06';
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const patch = async (who: string, url: string, body: object) => ctx.http().patch(url).set('Cookie', await cookie(who)).send(body);

beforeAll(async () => {
  ctx = await startApp();
  const team = (d: 'CONTENT' | 'ADVANCED_SEO' | 'WEB_DEV') => ctx.prisma.team.findFirstOrThrow({ where: { department: d } });
  const content = await team('CONTENT');
  writerId = (await ctx.prisma.user.create({ data: { email: WRITER, name: 'Wanda Writer', roles: ['TEAM_MEMBER'], teamId: content.id, extraAccess: ['content.tracker'] } })).id;
  await ctx.prisma.user.create({ data: { email: OTHER_CONTENT, name: 'Otto Content', roles: ['TEAM_MEMBER'], teamId: content.id } });
  await ctx.prisma.user.create({ data: { email: ADV, name: 'Adv Content', roles: ['TEAM_MEMBER'], teamId: (await team('ADVANCED_SEO')).id } });
  await ctx.prisma.user.create({ data: { email: WEB, name: 'Web Content', roles: ['TEAM_MEMBER'], teamId: (await team('WEB_DEV')).id } });
  demoId = (await ctx.prisma.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } })).id;
  await ctx.prisma.contentItem.deleteMany({ where: { month: { in: ['2030-04', MONTH, NEXT] } } });
});

afterAll(async () => ctx?.close());

describe('content tracker: who may use it', () => {
  it('Admin, the SEO and Advanced SEO teams, and people given it; nobody else', async () => {
    for (const who of ['ADMIN', 'TEAM_LEADER', 'TEAM_MEMBER', ADV, WRITER]) {
      expect((await get(who, `/api/v1/content?month=${MONTH}`)).status, who).toBe(200);
    }
    for (const who of ['PM_OWN', 'PM_OTHER', 'ACCOUNTS', 'HR', WEB, OTHER_CONTENT]) {
      expect((await get(who, `/api/v1/content?month=${MONTH}`)).status, who).toBe(403);
      expect((await post(who, '/api/v1/content', { month: MONTH, clientId: demoId, section: 'SEO_PACKAGE', kind: 'BLOG', qty: 1 })).status, who).toBe(403);
    }
  });
});

describe('content tracker: the month', () => {
  it('adds one row per blog, with the writer and who asked', async () => {
    const asker = await ctx.prisma.user.findFirstOrThrow({ where: { email: AS.TEAM_MEMBER } });
    const res = await post('TEAM_MEMBER', '/api/v1/content', {
      month: MONTH, clientId: demoId, section: 'SEO_PACKAGE', kind: 'BLOG', qty: 2, words: '2000', writerId, askedById: asker.id, dueDate: '2030-05-20', note: 'Topics in the brief',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const rows = res.body as ContentItemView[];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ clientName: 'Demo Co', kind: 'BLOG', qty: 1, words: '2000', writerName: 'Wanda Writer', askedByName: asker.name, dueDate: '2030-05-20', steps: {}, hold: false });

    const month = (await get(WRITER, `/api/v1/content?month=${MONTH}`)).body as ContentMonthView;
    expect(month.items.filter((i) => i.clientId === demoId)).toHaveLength(2);
    expect(month.writers.map((w) => w.name)).toContain('Wanda Writer');
    expect(month.writers.map((w) => w.name)).not.toContain('Adv Content');
    expect(month.clients.some((c) => c.name === 'Demo Co')).toBe(true);
  });

  it('ticks and unticks steps, and refuses unknown ones', async () => {
    const [blog] = ((await get(WRITER, `/api/v1/content?month=${MONTH}`)).body as ContentMonthView).items;
    let r = await post(WRITER, `/api/v1/content/${blog!.id}/step`, { step: 'written', on: true });
    expect(r.status).toBe(200);
    expect(Object.keys((r.body as ContentItemView).steps)).toEqual(['written']);
    r = await post(WRITER, `/api/v1/content/${blog!.id}/step`, { step: 'images', on: true });
    r = await post(WRITER, `/api/v1/content/${blog!.id}/step`, { step: 'written', on: false });
    expect(Object.keys((r.body as ContentItemView).steps)).toEqual(['images']);
    expect((await post(WRITER, `/api/v1/content/${blog!.id}/step`, { step: 'published', on: true })).status).toBe(400);
    expect((await post(WRITER, '/api/v1/content/nope/step', { step: 'written', on: true })).status).toBe(404);
  });

  it('pages count up with +1 and are done with the last page', async () => {
    const [pages] = (await post(ADV, '/api/v1/content', { month: MONTH, clientId: demoId, section: 'PAGES', kind: 'WEB_PAGES', qty: 2 })).body as ContentItemView[];
    expect(pages).toMatchObject({ qty: 2, done: 0 });
    let r = (await post(WRITER, `/api/v1/content/${pages!.id}/plus`)).body as ContentItemView;
    expect(r.done).toBe(1);
    // Pages have no steps: +1 only counts.
    expect(r.steps).toEqual({});
    r = (await post(WRITER, `/api/v1/content/${pages!.id}/plus`)).body as ContentItemView;
    expect(r).toMatchObject({ done: 2 });
    expect(r.steps.completed).toEqual(expect.any(String));
    r = (await post(WRITER, `/api/v1/content/${pages!.id}/plus`)).body as ContentItemView;
    expect(r.done).toBe(2);
    // -1 takes one back and clears Done; it never goes below 0.
    r = (await post(WRITER, `/api/v1/content/${pages!.id}/minus`)).body as ContentItemView;
    expect(r.done).toBe(1);
    expect(r.steps.completed).toBeUndefined();
    await post(WRITER, `/api/v1/content/${pages!.id}/minus`);
    r = (await post(WRITER, `/api/v1/content/${pages!.id}/minus`)).body as ContentItemView;
    expect(r.done).toBe(0);
    await post(WRITER, `/api/v1/content/${pages!.id}/plus`);
    r = (await post(WRITER, `/api/v1/content/${pages!.id}/plus`)).body as ContentItemView;
    expect(r.done).toBe(2);
    // Changing the done count in the form keeps Done in step.
    r = (await patch(WRITER, `/api/v1/content/${pages!.id}`, { done: 1 })).body as ContentItemView;
    expect(r.done).toBe(1);
    expect(r.steps.completed).toBeUndefined();
    r = (await patch(WRITER, `/api/v1/content/${pages!.id}`, { done: 2 })).body as ContentItemView;
    expect(r.steps.completed).toEqual(expect.any(String));
  });

  it('has no Index step any more', async () => {
    const [row] = (await post('ADMIN', '/api/v1/content', { month: '2030-09', clientId: demoId, section: 'SEO_PACKAGE', kind: 'BLOG', qty: 1 })).body as ContentItemView[];
    expect((await post(WRITER, `/api/v1/content/${row!.id}/step`, { step: 'indexed', on: true })).status).toBe(400);
  });

  it('edits a row, puts it on hold and removes it', async () => {
    const [row] = (await post('ADMIN', '/api/v1/content', { month: MONTH, clientId: demoId, section: 'SEO_NON_PACKAGE', kind: 'BLOG', qty: 1 })).body as ContentItemView[];
    const r = await patch(WRITER, `/api/v1/content/${row!.id}`, { hold: true, words: '1000-1500', writerId: null, link: 'https://docs.example.com/brief' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ hold: true, words: '1000-1500', writerId: null, link: 'https://docs.example.com/brief' });
    expect((await patch(WRITER, `/api/v1/content/${row!.id}`, { qty: 3 })).status).toBe(400);
    expect((await ctx.http().delete(`/api/v1/content/${row!.id}`).set('Cookie', await cookie(WRITER))).status).toBe(200);
    expect(await ctx.prisma.contentItem.count({ where: { id: row!.id } })).toBe(0);
  });

  it('shows last month unfinished work, starts next month once, and exports Excel', async () => {
    const view = (await get(WRITER, `/api/v1/content?month=${NEXT}`)).body as ContentMonthView;
    // May's two blogs are not done; the pages row is.
    expect(view.carry.map((c) => c.kind)).toEqual(['BLOG', 'BLOG']);
    expect(view.earlierPending).toBe(2);

    const copy = await post(WRITER, '/api/v1/content/copy-month', { from: MONTH, to: NEXT });
    expect(copy.status, JSON.stringify(copy.body)).toBe(201);
    expect(copy.body).toEqual({ copied: 3, month: NEXT });
    const june = (await get(WRITER, `/api/v1/content?month=${NEXT}`)).body as ContentMonthView;
    expect(june.items.map((i) => [Object.keys(i.steps).length, i.done, i.note ?? null])).toEqual([[0, 0, null], [0, 0, null], [0, 0, null]]);
    expect((await post(WRITER, '/api/v1/content/copy-month', { from: MONTH, to: NEXT })).status).toBe(409);
    expect((await post(WRITER, '/api/v1/content/copy-month', { from: NEXT, to: MONTH })).status).toBe(400);

    const xlsx = await get(WRITER, `/api/v1/content/export?month=${MONTH}`);
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    expect((await get(WEB, `/api/v1/content/export?month=${MONTH}`)).status).toBe(403);
  });
});
