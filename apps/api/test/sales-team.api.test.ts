// Sales levels (PRD 4.8): executives see their own leads and quotations, a Team Leader their team's,
// management all. Invented data only.
import type { QuoteClientOption, QuoteView, SalesPersonView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
const mail = (n: string) => `sl.${n}.${RUN}@dev.local`;
const [EXEC, EXEC2, LEAD, LEAD2, MGR, BOSS] = ['exec', 'exec2', 'lead', 'lead2', 'mgr', 'boss'].map(mail) as [string, string, string, string, string, string];
const ids: Record<string, string> = {};
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const level = async (who: string, id: string, body: object) => ctx.http().patch(`/api/v1/sales-team/${id}`).set('Cookie', await cookie(who)).send(body);
const people = async () => (await get('ADMIN', '/api/v1/sales-team')).body as SalesPersonView[];
const person = async (email: string) => (await people()).find((p) => p.id === ids[email])!;

let n = 0;
/** A lead and a quotation for it, made by `who`. */
async function sale(who: string) {
  n++;
  const lead = await post(who, '/api/v1/leads', { companyName: `Level Lead ${RUN} ${n}`, market: 'IN', pmId: await ctx.userId(AS.PM_OWN), contact: { name: 'Lena Lead', email: `sl.${RUN}.${n}@lead.example` } });
  expect(lead.status, JSON.stringify(lead.body)).toBe(201);
  const clientId = (lead.body as QuoteClientOption).id;
  const q = await post(who, '/api/v1/quotes', { clientId, currency: 'INR', items: [{ name: 'SEO', unit: 'MONTHLY', price: '30000' }] });
  expect(q.status, JSON.stringify(q.body)).toBe(201);
  return { clientId, quoteId: (q.body as QuoteView).id };
}
const sees = async (who: string, s: { clientId: string; quoteId: string }) => {
  const one = (await get(who, `/api/v1/quotes/${s.quoteId}`)).status;
  const listed = ((await get(who, '/api/v1/quotes')).body as QuoteView[]).some((q) => q.id === s.quoteId);
  const lead = ((await get(who, '/api/v1/quote-clients')).body as QuoteClientOption[]).some((c) => c.id === s.clientId);
  // The page, the list and the picker always agree.
  expect([listed, lead], who).toEqual([one === 200, one === 200]);
  if (one !== 200) expect(one, who).toBe(404);
  return one === 200;
};

beforeAll(async () => {
  ctx = await startApp();
  const user = async (email: string, name: string, teamId: string | null, role: 'TEAM_MEMBER' | 'TEAM_LEADER' = 'TEAM_MEMBER') => {
    ids[email] = (await ctx.prisma.user.create({ data: { email, name, roles: [role], teamId } })).id;
  };
  // A Pre-Sales team of its own, led by BOSS, so the default levels can be checked.
  await user(BOSS, 'Bo Boss', null, 'TEAM_LEADER');
  const team = await ctx.prisma.team.create({ data: { name: `Levels ${RUN}`, department: 'PRE_SALES', leaderId: ids[BOSS] } });
  await user(EXEC, 'Eve Executive', team.id);
  await user(EXEC2, 'Ed Executive', team.id);
  await user(LEAD, 'Lee Lead', team.id);
  await user(LEAD2, 'Lou Lead', team.id);
  await user(MGR, 'Max Manager', team.id);
});
afterAll(async () => ctx?.close());

describe('sales levels', () => {
  it('start as executive, with the team leader as Team Leader who sees the whole team', async () => {
    expect(await person(EXEC)).toMatchObject({ level: 'EXECUTIVE', levelSet: false, leadId: null });
    expect(await person(BOSS)).toMatchObject({ level: 'TEAM_LEAD', levelSet: false });
    const s = await sale(EXEC);
    expect(await sees(EXEC, s)).toBe(true);
    expect(await sees(EXEC2, s)).toBe(false);
    expect(await sees(BOSS, s)).toBe(true);
  });

  it('are Admin only, for people in Pre-Sales, with a real Team Leader to report to', async () => {
    for (const who of ['PM_OWN', 'TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS', 'HR', BOSS]) {
      expect((await get(who, '/api/v1/sales-team')).status, who).toBe(403);
      expect((await level(who, ids[EXEC]!, { level: 'MANAGEMENT' })).status, who).toBe(403);
    }
    expect((await level('ADMIN', await ctx.userId(AS.HR), { level: 'EXECUTIVE' })).status).toBe(404);
    expect((await level('ADMIN', ids[EXEC]!, { level: 'EXECUTIVE', leadId: ids[EXEC2] })).status).toBe(400);
    expect((await level('ADMIN', ids[LEAD]!, { level: 'TEAM_LEAD', leadId: ids[BOSS] })).status).toBe(400);
    expect((await level('ADMIN', ids[EXEC]!, { level: 'KING' })).status).toBe(400);
  });

  it('decide who sees a lead and its quotation, without prices for the levels above', async () => {
    for (const l of [LEAD, LEAD2]) expect((await level('ADMIN', ids[l]!, { level: 'TEAM_LEAD' })).status).toBe(200);
    await level('ADMIN', ids[MGR]!, { level: 'MANAGEMENT' });
    expect((await level('ADMIN', ids[EXEC]!, { level: 'EXECUTIVE', leadId: ids[LEAD] })).body).toMatchObject({ level: 'EXECUTIVE', levelSet: true, leadId: ids[LEAD] });
    const s = await sale(EXEC);
    expect(await sees(EXEC, s)).toBe(true);
    expect(await sees(LEAD, s)).toBe(true);
    expect(await sees(MGR, s)).toBe(true);
    for (const who of [EXEC2, LEAD2, BOSS]) expect(await sees(who, s), who).toBe(false);
    for (const who of [LEAD, MGR]) {
      const q = (await get(who, `/api/v1/quotes/${s.quoteId}`)).body as QuoteView;
      expect(q.total, who).toBeUndefined();
      expect(q.can, who).toEqual([]);
      expect((await get(who, `/api/v1/quotes/${s.quoteId}/pdf`)).status, who).toBe(403);
    }
    // An executive cannot quote someone else's lead, but can quote an existing client.
    const item = [{ name: 'SEO', unit: 'MONTHLY', price: '1000' }];
    expect((await post(EXEC2, '/api/v1/quotes', { clientId: s.clientId, currency: 'INR', items: item })).status).toBe(404);
    const demo = await ctx.prisma.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } });
    expect((await post(EXEC2, '/api/v1/quotes', { clientId: demo.id, currency: 'INR', items: item })).status).toBe(201);
    // Once won it is a client: anyone in sales can quote it, but the old quotation stays with its team.
    await ctx.prisma.client.update({ where: { id: s.clientId }, data: { status: 'ACTIVE' } });
    expect(((await get(EXEC2, '/api/v1/quote-clients')).body as QuoteClientOption[]).some((c) => c.id === s.clientId)).toBe(true);
    expect((await get(EXEC2, `/api/v1/quotes/${s.quoteId}`)).status).toBe(404);
  });

  it('keep a leaver\'s leads with their Team Leader, and show leads nobody owns to Team Leaders only', async () => {
    const s = await sale(EXEC);
    await ctx.prisma.user.update({ where: { id: ids[EXEC] }, data: { active: false } });
    expect(await sees(LEAD, s)).toBe(true);
    await ctx.prisma.user.update({ where: { id: ids[EXEC] }, data: { active: true } });
    await ctx.prisma.client.update({ where: { id: s.clientId }, data: { salesOwnerId: null } });
    expect(await sees(LEAD2, s)).toBe(true);
    expect(await sees(EXEC2, s)).toBe(false);
  });

  it('free the people who reported to someone who stops being a Team Leader, and are audit logged', async () => {
    expect((await level('ADMIN', ids[LEAD]!, { level: 'EXECUTIVE' })).status).toBe(200);
    expect(await person(EXEC)).toMatchObject({ level: 'EXECUTIVE', leadId: null });
    const s = await sale(EXEC);
    expect(await sees(LEAD, s)).toBe(false);
    expect(await sees(BOSS, s)).toBe(true);
    const log = await ctx.prisma.auditLog.findFirst({ where: { action: 'SALES_LEVEL_CHANGE', entityId: ids[LEAD] }, orderBy: { at: 'desc' } });
    expect(log?.meta).toMatchObject({ from: { level: 'TEAM_LEAD' }, to: { level: 'EXECUTIVE' } });
  });
});
