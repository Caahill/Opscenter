// Sales incentives (PRD 4.10, 29 Dec 2026): a % per service, credited when an invoice for a sale is asked
// for, ready once the client pays, marked paid out by Accounts. Invented data only.
import type { BillingRequestDetailView, Department, IncentiveRateView, IncentivesView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
const SALES = `i.sales.${RUN}@dev.local`;
const SALES2 = `i.sales2.${RUN}@dev.local`;
const MGR = `i.mgr.${RUN}@dev.local`;
const ids: Record<string, string> = {};
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const put = async (who: string, url: string, body: object) => ctx.http().put(url).set('Cookie', await cookie(who)).send(body);
const patch = async (who: string, url: string, body: object) => ctx.http().patch(url).set('Cookie', await cookie(who)).send(body);
const rate = (department: string, percent: string | null, who = 'ADMIN') => put(who, `/api/v1/incentive-rates/${department}`, { percent });
const mine = async (who: string, q = '') => ((await get(who, `/api/v1/incentives${q}`)).body as IncentivesView).rows;

let n = 0;
/** An active client of pm@dev.local with one project; `salesOwnerId` is its sales person. */
async function client(department: Department, salesOwnerId: string | null = null) {
  n++;
  const c = await ctx.prisma.client.create({ data: { companyName: `Incentive Co ${RUN} ${n}`, market: 'IN', pmId: await ctx.userId(AS.PM_OWN), salesOwnerId } });
  const res = await post('PM_OWN', '/api/v1/projects', { clientId: c.id, department });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return { clientId: c.id, name: c.companyName, projectId: (res.body as { id: string }).id };
}
async function invoice(who: string, projectId: string, amount = '10000.50', extra: object = {}) {
  const res = await post(who, '/api/v1/billing-requests', { projectId, reason: 'NEW_PACKAGE', description: 'First month', amount, ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as BillingRequestDetailView;
}
const pay = async (id: string) => {
  expect((await patch('ACCOUNTS', `/api/v1/billing-requests/${id}`, { status: 'INVOICED', invoiceNo: `INV-${RUN}-${n}` })).status).toBe(200);
  expect((await patch('ACCOUNTS', `/api/v1/billing-requests/${id}`, { status: 'PAID' })).status).toBe(200);
};

beforeAll(async () => {
  ctx = await startApp();
  const team = (await ctx.prisma.team.findFirst({ where: { department: 'PRE_SALES' } })) ?? (await ctx.prisma.team.create({ data: { name: `Pre-Sales I ${RUN}`, department: 'PRE_SALES' } }));
  for (const [email, name] of [[SALES, 'Iris Sales'], [SALES2, 'Ivan Sales']] as const) ids[email] = (await ctx.prisma.user.create({ data: { email, name, roles: ['TEAM_MEMBER'], teamId: team.id } })).id;
  ids[MGR] = (await ctx.prisma.user.create({ data: { email: MGR, name: 'Ines Manager', roles: ['TEAM_MEMBER'], teamId: team.id, salesLevel: 'MANAGEMENT' } })).id;
});
afterAll(async () => {
  // Rates are shared with other files in the same database.
  await ctx?.prisma.incentiveRate.deleteMany();
  await ctx?.close();
});

describe('sales incentives', () => {
  it('only Admin sets a % per service', async () => {
    for (const who of ['PM_OWN', 'PM_OTHER', 'TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS', 'HR', SALES, MGR]) {
      expect((await get(who, '/api/v1/incentive-rates')).status, who).toBe(403);
      expect((await rate('SEO', '5', who)).status, who).toBe(403);
    }
    for (const bad of ['0', '101', '-1', '5.123', 'abc', '']) expect((await rate('SEO', bad)).status, bad).toBe(400);
    expect((await rate('PRE_SALES', '5')).status).toBe(400);
    expect((await rate('NOPE', '5')).status).toBe(400);
    expect((await rate('SEO', '7.5')).body as IncentiveRateView[]).toContainEqual({ department: 'SEO', percent: '7.5' });
    expect(((await rate('WEB_DEV', '10')).body as IncentiveRateView[]).find((r) => r.department === 'WEB_DEV')).toEqual({ department: 'WEB_DEV', percent: '10' });
    const log = await ctx.prisma.auditLog.findFirst({ where: { action: 'INCENTIVE_RATE_CHANGE', entityId: 'SEO' }, orderBy: { at: 'desc' } });
    expect(log!.meta).toMatchObject({ to: '7.5' });
  });

  it('credits the sales person; earned when the client pays; only they, Accounts and Admin see it', async () => {
    await rate('SEO', '7.5');
    const c = await client('SEO', ids[SALES2]);
    // The client's sales person comes before whoever asked.
    const r = await invoice(SALES, c.projectId);
    expect(r.incentive).toBeNull();
    const inc = ((await get('ADMIN', `/api/v1/billing-requests/${r.id}`)).body as BillingRequestDetailView).incentive!;
    expect(inc).toMatchObject({ userId: ids[SALES2], userName: 'Ivan Sales', percent: '7.5', base: '10000.50', amount: '750.04', currency: 'INR', state: 'EXPECTED', department: 'SEO' });
    expect(((await get('ACCOUNTS', `/api/v1/billing-requests/${r.id}`)).body as BillingRequestDetailView).incentive).toMatchObject({ amount: '750.04' });
    expect(((await get('PM_OWN', `/api/v1/billing-requests/${r.id}`)).body as BillingRequestDetailView).incentive).toBeNull();

    // The list: their own only, management included; other roles are refused.
    expect((await mine(SALES2)).map((x) => x.id)).toEqual([inc.id]);
    for (const who of [SALES, MGR]) {
      expect(await mine(who), who).toEqual([]);
      expect(await mine(who, `?userId=${ids[SALES2]}`), who).toEqual([]);
    }
    for (const who of ['PM_OWN', 'PM_OTHER', 'TEAM_LEADER', 'TEAM_MEMBER', 'HR']) expect((await get(who, '/api/v1/incentives')).status, who).toBe(403);

    // A later % does not change it.
    await rate('SEO', '20');
    expect((await mine(SALES2))[0]).toMatchObject({ percent: '7.5' });
    await rate('SEO', '7.5');

    // Not before the client pays, and only by Accounts or Admin.
    const payOut = (who: string, paidOut = true) => post(who, '/api/v1/incentives/pay-out', { ids: [inc.id], paidOut });
    expect((await payOut('ACCOUNTS')).status).toBe(422);
    let totals = ((await get(SALES2, '/api/v1/incentives')).body as IncentivesView).totals;
    expect(totals).toEqual([{ userId: ids[SALES2], userName: 'Ivan Sales', currency: 'INR', expected: '750.04', ready: '0.00' }]);
    await pay(r.id);
    totals = ((await get(SALES2, '/api/v1/incentives')).body as IncentivesView).totals;
    expect(totals[0]).toMatchObject({ expected: '0.00', ready: '750.04' });
    expect(await mine(SALES2, '?state=EXPECTED')).toEqual([]);
    expect((await mine(SALES2, '?state=READY')).map((x) => x.id)).toEqual([inc.id]);
    for (const who of [SALES2, MGR, 'PM_OWN', 'TEAM_LEADER', 'TEAM_MEMBER', 'HR']) expect((await payOut(who)).status, who).toBe(403);
    // All or none.
    expect((await post('ACCOUNTS', '/api/v1/incentives/pay-out', { ids: [inc.id, 'nope'], paidOut: true })).status).toBe(422);
    expect((await payOut('ACCOUNTS')).status).toBe(200);
    expect((await payOut('ACCOUNTS')).status).toBe(422);
    expect(await mine(SALES2, '?state=PAID_OUT')).toEqual([expect.objectContaining({ state: 'PAID_OUT', paidOutAt: expect.any(String) })]);
    expect(((await get(SALES2, '/api/v1/incentives')).body as IncentivesView).totals).toEqual([]);
    expect((await put('ADMIN', `/api/v1/billing-requests/${r.id}/incentive`, { userId: null, percent: null })).status).toBe(422);
    expect((await payOut('ADMIN', false)).status).toBe(200);
    expect(await mine(SALES2, '?state=READY')).toHaveLength(1);
  });

  it("goes to whoever made the contract's quotation first; to the raiser when nobody else sold it; to nobody without sales", async () => {
    const pmId = await ctx.userId(AS.PM_OWN);
    const c = await client('WEB_DEV', ids[SALES2]);
    const q = await ctx.prisma.quotation.create({
      data: { clientId: c.clientId, status: 'WON', currency: 'INR', validUntil: new Date('2031-01-31'), subtotal: '100', tax: '0', total: '100', createdById: ids[SALES]!, contract: { create: { clientId: c.clientId, status: 'SIGNED' } } },
      include: { contract: true },
    });
    const byContract = await invoice('PM_OWN', c.projectId, '200', { contractId: q.contract!.id });
    const of = async (id: string) => ctx.prisma.incentive.findUnique({ where: { billingRequestId: id } });
    expect((await of(byContract.id))!.userId).toBe(ids[SALES]);
    // They see it though a PM asked for the invoice, and still cannot open that request.
    expect((await mine(SALES)).find((x) => x.billingRequestId === byContract.id)).toMatchObject({ base: '200.00', amount: '20.00', canOpen: false });
    expect((await get(SALES, `/api/v1/billing-requests/${byContract.id}`)).status).toBe(404);

    const plain = await client('WEB_DEV', pmId); // the PM is not in the sales team
    expect((await of((await invoice(SALES, plain.projectId)).id))!.userId).toBe(ids[SALES]);
    const none = await invoice('PM_OWN', plain.projectId);
    expect(await of(none.id)).toBeNull();

    // Admin adds one by hand, for sales people only; the person sees it on their list; then takes it off.
    const url = `/api/v1/billing-requests/${none.id}/incentive`;
    for (const who of ['PM_OWN', 'ACCOUNTS', SALES, 'TEAM_LEADER', 'TEAM_MEMBER', 'HR']) expect((await put(who, url, { userId: ids[SALES], percent: '5' })).status, who).toBe(403);
    expect((await put('ADMIN', url, { userId: pmId, percent: '5' })).status).toBe(400);
    expect((await put('ADMIN', url, { userId: ids[SALES], percent: '5' })).status).toBe(200);
    expect((await mine(SALES)).find((x) => x.billingRequestId === none.id)).toMatchObject({ amount: '500.03' });
    expect((await put('ADMIN', url, { userId: null, percent: null })).status).toBe(200);
    expect(await of(none.id)).toBeNull();
  });

  it('a service without a % waits for one; a cancelled request earns nothing', async () => {
    await rate('CONTENT', null);
    const c = await client('CONTENT', ids[SALES]);
    const r = await invoice(SALES, c.projectId, '1000');
    expect(r.incentive).toMatchObject({ percent: null, amount: null, base: '1000.00', canOpen: true });
    await pay(r.id);
    expect((await post('ACCOUNTS', '/api/v1/incentives/pay-out', { ids: [r.incentive!.id], paidOut: true })).status).toBe(422);
    await rate('CONTENT', '4');
    expect((await mine(SALES)).find((x) => x.billingRequestId === r.id)).toMatchObject({ percent: '4', amount: '40.00', state: 'READY' });

    const gone = await invoice(SALES, c.projectId, '3000');
    expect((await patch(SALES, `/api/v1/billing-requests/${gone.id}`, { status: 'CANCELLED', cancelReason: 'Asked twice' })).status).toBe(403); // Pre-Sales has no billing.update
    await patch('ADMIN', `/api/v1/billing-requests/${gone.id}`, { status: 'CANCELLED', cancelReason: 'Asked twice' });
    expect((await mine(SALES)).some((x) => x.billingRequestId === gone.id)).toBe(false);
    expect((await put('ADMIN', `/api/v1/billing-requests/${gone.id}/incentive`, { userId: ids[SALES], percent: '4' })).status).toBe(422);
  });
});
