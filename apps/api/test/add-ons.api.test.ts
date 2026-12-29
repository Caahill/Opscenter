// Add-on requests (PRD 4.7, 28 Dec 2026): anyone on a project asks for more than the package gives,
// the people who get quotation reminders are alerted and quote it or mark it not needed, and the
// quotation's outcome goes back to whoever asked. Invented data only.
import type { AddOnView, QuoteView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
const FOLLOW = `addon.follow.${RUN}@dev.local`;
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);

let projectId = '';
let clientId = '';
const ask = (who: string, body: object = { item: 'Blogs', quantity: 2, reason: 'To push rankings for the main keywords' }) =>
  post(who, `/api/v1/projects/${projectId}/add-ons`, body);
const alertsFor = async (email: string, key: string) =>
  ctx.prisma.notification.findMany({ where: { user: { email }, kind: 'ADD_ON', dedupeKey: key } });

beforeAll(async () => {
  ctx = await startApp();
  const p = await ctx.prisma.project.findFirstOrThrow({ where: { department: 'SEO', client: { companyName: 'Demo Co' } } });
  projectId = p.id;
  clientId = p.clientId;
  // In no team, so it changes no team's head count in other test files.
  await ctx.prisma.user.create({ data: { email: FOLLOW, name: 'Aya Follow', roles: ['TEAM_MEMBER'], extraAccess: ['quote.followup'] } });
});
afterAll(async () => {
  await ctx?.prisma.addOnRequest.deleteMany({ where: { projectId } });
  await ctx?.close();
});

describe('asking for an add-on', () => {
  it('anyone on the project asks; a PM on another client gets 404; Accounts and HR get 403', async () => {
    for (const who of ['ADMIN', 'PM_OWN', 'TEAM_LEADER', 'TEAM_MEMBER'] as const) {
      const res = await ask(who);
      expect(res.status, `${who} ${JSON.stringify(res.body)}`).toBe(201);
      expect(res.body).toMatchObject({ item: 'Blogs', quantity: 2, status: 'OPEN', clientName: 'Demo Co', department: 'SEO' });
    }
    expect((await ask('PM_OTHER')).status).toBe(404);
    for (const who of ['ACCOUNTS', 'HR'] as const) expect((await ask(who)).status, who).toBe(403);
    expect((await ask('TEAM_MEMBER', { item: '', quantity: 0, reason: '' })).status).toBe(400);
  });

  it('alerts the people who get quotation reminders, not the person who asked', async () => {
    const res = await ask('TEAM_MEMBER', { item: 'Blogs', quantity: 3, reason: 'Two pages lost rank this month' });
    const a = res.body as AddOnView;
    const alerts = await alertsFor(FOLLOW, `add-on:${a.id}`);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ title: 'Add-on asked for: Demo Co - 3 Blogs', link: '/quotes#add-ons', category: 'BILLING' });
    expect(await alertsFor(AS.TEAM_MEMBER, `add-on:${a.id}`)).toHaveLength(0);
  });

  it('lists the project requests for people on it; the handler list is for Admin and reminder people only', async () => {
    const mine = (await get('TEAM_MEMBER', `/api/v1/projects/${projectId}/add-ons`)).body as AddOnView[];
    expect(mine.length).toBeGreaterThan(0);
    expect((await get('PM_OTHER', `/api/v1/projects/${projectId}/add-ons`)).status).toBe(404);
    for (const who of ['ADMIN', FOLLOW]) {
      const res = await get(who, '/api/v1/add-ons');
      expect(res.status, who).toBe(200);
      expect((res.body as AddOnView[]).some((a) => a.projectId === projectId), who).toBe(true);
    }
    for (const who of ['PM_OWN', 'PM_OTHER', 'TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS', 'HR'] as const) {
      expect((await get(who, '/api/v1/add-ons')).status, who).toBe(403);
    }
  });
});

describe('handling an add-on', () => {
  it('not needed: closes it and tells the person who asked', async () => {
    const a = (await ask('TEAM_MEMBER')).body as AddOnView;
    expect((await post('TEAM_MEMBER', `/api/v1/add-ons/${a.id}/decline`, {})).status).toBe(403);
    const res = await post(FOLLOW, `/api/v1/add-ons/${a.id}/decline`, { note: 'Already in next month plan' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ status: 'DECLINED', closeNote: 'Already in next month plan' });
    const told = await alertsFor(AS.TEAM_MEMBER, `add-on-result:${a.id}`);
    expect(told[0]?.title).toBe('Add-on not needed: Demo Co - 2 Blogs');
    expect((await post(FOLLOW, `/api/v1/add-ons/${a.id}/decline`, {})).status).toBe(422);
  });

  it('a quotation made from it links once; won tells the person who asked to go ahead', async () => {
    const a = (await ask('TEAM_MEMBER')).body as AddOnView;
    const items = [{ name: 'Blogs x 2', unit: 'ONE_TIME', price: '4000', timeline: [] }];
    const q = await post('ADMIN', '/api/v1/quotes', { clientId, currency: 'INR', items, addOnRequestId: a.id });
    expect(q.status, JSON.stringify(q.body)).toBe(201);
    const quote = q.body as QuoteView;
    const after = (await get('ADMIN', `/api/v1/add-ons/${a.id}`)).body as AddOnView;
    expect(after).toMatchObject({ status: 'QUOTED', quotationId: quote.id, quoteNumber: quote.number });
    // Quoted once only, and only for its own client.
    expect((await post('ADMIN', '/api/v1/quotes', { clientId, currency: 'INR', items, addOnRequestId: a.id })).status).toBe(422);

    await ctx.prisma.quotation.update({ where: { id: quote.id }, data: { status: 'SENT', sentAt: new Date() } });
    expect((await post('ADMIN', `/api/v1/quotes/${quote.id}/won`)).status).toBe(200);
    expect(((await get('ADMIN', `/api/v1/add-ons/${a.id}`)).body as AddOnView).status).toBe('WON');
    const told = await alertsFor(AS.TEAM_MEMBER, `add-on-result:${a.id}`);
    expect(told[0]).toMatchObject({ title: 'Add-on approved, go ahead: Demo Co - 2 Blogs', link: `/projects/${projectId}#add-ons` });
  });

  it('lost tells the person who asked; cancelled puts it back in the open list', async () => {
    const items = [{ name: 'Blogs x 2', unit: 'ONE_TIME', price: '4000', timeline: [] }];
    const lost = (await ask('TEAM_MEMBER')).body as AddOnView;
    const q1 = (await post('ADMIN', '/api/v1/quotes', { clientId, currency: 'INR', items, addOnRequestId: lost.id })).body as QuoteView;
    await ctx.prisma.quotation.update({ where: { id: q1.id }, data: { status: 'SENT', sentAt: new Date() } });
    expect((await post('ADMIN', `/api/v1/quotes/${q1.id}/lost`, { reason: 'Budget is fixed this quarter' })).status).toBe(200);
    expect(((await get('ADMIN', `/api/v1/add-ons/${lost.id}`)).body as AddOnView).status).toBe('DECLINED');
    expect((await alertsFor(AS.TEAM_MEMBER, `add-on-result:${lost.id}`))[0]?.title).toBe('Add-on not going ahead: Demo Co - 2 Blogs');

    const back = (await ask('TEAM_MEMBER')).body as AddOnView;
    const q2 = (await post('ADMIN', '/api/v1/quotes', { clientId, currency: 'INR', items, addOnRequestId: back.id })).body as QuoteView;
    expect((await post('ADMIN', `/api/v1/quotes/${q2.id}/cancel`)).status).toBe(200);
    expect((await get('ADMIN', `/api/v1/add-ons/${back.id}`)).body).toMatchObject({ status: 'OPEN', quotationId: null });
  });

  it('a quotation for another client cannot use it', async () => {
    const a = (await ask('TEAM_MEMBER')).body as AddOnView;
    const other = await ctx.prisma.client.findFirstOrThrow({ where: { id: { not: clientId }, pmId: await ctx.userId(AS.PM_OWN) } });
    const res = await post('ADMIN', '/api/v1/quotes', { clientId: other.id, currency: 'INR', items: [{ name: 'Blogs', unit: 'ONE_TIME', price: '1', timeline: [] }], addOnRequestId: a.id });
    expect(res.status).toBe(400);
  });
});
