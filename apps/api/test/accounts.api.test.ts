// Accounts module (PRD 4.11, 29 Dec 2026): payments and outstanding, expenses, bank debits. Invented data only.
import type { BankDebitView, BillingRequestDetailView, ExpensesView, ExpenseView, OutstandingRowView, OutstandingView, ReconcileView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
const OTHERS: Who[] = ['PM_OWN', 'PM_OTHER', 'TEAM_LEADER', 'TEAM_MEMBER', 'HR'];
const call = async (who: Who, method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string, body?: object) => {
  const req = ctx.http()[method](`/api/v1${url}`).set('Cookie', await ctx.cookieFor(AS[who]));
  return body ? req.send(body) : req;
};
let n = 0;
/** A sent invoice of pm@dev.local's client. */
async function invoiced(market = 'IN', amount = '10000', raisedBy: Who = 'PM_OWN') {
  n++;
  const c = await ctx.prisma.client.create({ data: { companyName: `Accounts Co ${RUN} ${n}`, market: market as 'IN', pmId: await ctx.userId(AS.PM_OWN) } });
  const project = await call('PM_OWN', 'post', '/projects', { clientId: c.id, department: 'SEO' });
  expect(project.status, JSON.stringify(project.body)).toBe(201);
  const r = await call(raisedBy, 'post', '/billing-requests', { projectId: (project.body as { id: string }).id, reason: 'NEW_PACKAGE', description: 'First month', amount });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const id = (r.body as { id: string }).id;
  expect((await call('ACCOUNTS', 'patch', `/billing-requests/${id}`, { status: 'INVOICED', invoiceNo: `PI-${RUN}-${n}`, invoicedAt: '2026-11-02' })).status).toBe(200);
  return { id, name: c.companyName };
}
const detail = async (who: Who, id: string) => (await call(who, 'get', `/billing-requests/${id}`)).body as BillingRequestDetailView;
const pay = (id: string, body: object, who: Who = 'ACCOUNTS') => call(who, 'post', `/billing-requests/${id}/payments`, { receivedOn: '2026-11-20', ...body });
const row = async (id: string, region = 'DOMESTIC'): Promise<OutstandingRowView | undefined> =>
  ((await call('ACCOUNTS', 'get', `/accounts/outstanding?region=${region}`)).body as OutstandingView).rows.find((r) => r.billingRequestId === id);

beforeAll(async () => {
  ctx = await startApp();
});
afterAll(() => ctx?.close());

describe('access', () => {
  it('only Accounts and Admin reach the module', async () => {
    const { id } = await invoiced();
    const routes: Array<['get' | 'post' | 'put' | 'patch' | 'delete', string, object?]> = [
      ['get', '/accounts/outstanding'],
      ['get', '/accounts/expenses?month=2026-11'],
      ['get', '/accounts/reconcile?month=2026-11'],
      ['post', '/accounts/expenses', {}],
      ['put', '/accounts/expenses/x', {}],
      ['delete', '/accounts/expenses/x'],
      ['post', '/accounts/debits', {}],
      ['put', '/accounts/debits/x/match', {}],
      ['delete', '/accounts/debits/x'],
      ['post', `/billing-requests/${id}/payments`, {}],
      ['patch', `/billing-requests/${id}/ledger`, {}],
      ['delete', `/billing-requests/${id}/payments/x`],
    ];
    for (const who of OTHERS) for (const [m, url, body] of routes) expect((await call(who, m, url, body)).status, `${who} ${m} ${url}`).toBe(403);
    for (const who of ['ADMIN', 'ACCOUNTS'] as const) for (const [m, url] of routes.slice(0, 3)) expect((await call(who, m, url)).status, `${who} ${url}`).toBe(200);
  });
});

describe('payments and outstanding', () => {
  it('takes part payments and TDS until nothing is left, then marks it paid', async () => {
    const { id, name } = await invoiced();
    expect(await row(id)).toMatchObject({ clientName: name, taxable: '10000.00', gst: null, total: '10000.00', outstanding: '10000.00', invoicedAt: '2026-11-02T00:00:00.000Z' });
    // India: GST first.
    expect((await pay(id, { amount: '500' })).status).toBe(400);
    for (const bad of [{ amount: '0' }, { amount: '-5' }, { amount: '1.234' }, { amount: '500', receivedOn: '2099-01-01' }]) expect((await pay(id, { gst: '1800', ...bad })).status, JSON.stringify(bad)).toBe(400);
    expect((await pay(id, { amount: '4000.50', gst: '1800', note: 'Call +91 98200 12345' })).status).toBe(201);
    expect((await call('ACCOUNTS', 'patch', `/billing-requests/${id}/ledger`, { remark: 'Will pay the rest in December' })).status).toBe(200);
    expect(await row(id)).toMatchObject({ gst: '1800.00', total: '11800.00', paid: '4000.50', tds: '0.00', outstanding: '7799.50', remark: 'Will pay the rest in December' });
    // Never more than what is left; GST cannot drop below what was paid.
    expect((await pay(id, { amount: '7799.51' })).status).toBe(400);
    expect((await pay(id, { amount: '7000', tds: '799.51' })).status).toBe(400);

    // The PM sees the payments, not Accounts' remark; other PMs see nothing.
    const pm = await detail('PM_OWN', id);
    expect(pm.ledger).toMatchObject({ outstanding: '7799.50', payments: [{ amount: '4000.50' }] });
    expect(pm.ledger).not.toHaveProperty('remark');
    expect(JSON.stringify(pm)).not.toContain('98200 12345');
    expect(pm.can).not.toContain('LEDGER');
    expect((await call('PM_OTHER', 'get', `/billing-requests/${id}`)).status).toBe(404);

    expect((await pay(id, { amount: '6799.50', tds: '1000', receivedOn: '2026-12-01' })).status).toBe(201);
    const done = await detail('ACCOUNTS', id);
    expect(done).toMatchObject({ status: 'PAID', paidAt: '2026-12-01T00:00:00.000Z', ledger: { outstanding: '0.00', tds: '1000.00' } });
    expect(await row(id)).toBeUndefined();
    expect((await pay(id, { amount: '1' })).status).toBe(422);
    expect((await call('ACCOUNTS', 'patch', `/billing-requests/${id}/ledger`, { gst: '0' })).status).toBe(422);

    // Taken back: outstanding again.
    const last = done.ledger.payments!.at(-1)!;
    expect((await call('ACCOUNTS', 'delete', `/billing-requests/${id}/payments/${last.id}`)).status).toBe(200);
    expect(await detail('ACCOUNTS', id)).toMatchObject({ status: 'INVOICED', paidAt: null, ledger: { outstanding: '7799.50' } });
    expect((await call('ACCOUNTS', 'delete', `/billing-requests/${id}/payments/${last.id}`)).status).toBe(404);
  });

  it('two payments at once cannot pay more than the total', async () => {
    const { id } = await invoiced();
    await call('ACCOUNTS', 'patch', `/billing-requests/${id}/ledger`, { gst: '0' });
    const results = await Promise.all([1, 2, 3].map(() => pay(id, { amount: '6000' })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect((await row(id))!.outstanding).toBe('4000.00');
    // A lower GST or a full "Paid" closes it too.
    expect((await call('ACCOUNTS', 'patch', `/billing-requests/${id}`, { status: 'PAID', paidAt: '2026-12-02' })).body).toMatchObject({ status: 'PAID', ledger: { paid: '10000.00', outstanding: '0.00' } });
  });

  it('lowering the GST to what was paid closes the request', async () => {
    const { id } = await invoiced();
    expect((await pay(id, { amount: '10000', gst: '1800' })).status).toBe(201);
    expect((await call('ACCOUNTS', 'patch', `/billing-requests/${id}/ledger`, { gst: '0' })).status).toBe(200);
    expect(await detail('ACCOUNTS', id)).toMatchObject({ status: 'PAID', paidAt: '2026-11-20T00:00:00.000Z' });
  });

  it('clients outside India are in International and need no GST; Admin does not record on their own request', async () => {
    const { id } = await invoiced('AU', '900', 'ADMIN');
    expect(await row(id)).toBeUndefined();
    expect(await row(id, 'INTERNATIONAL')).toMatchObject({ currency: 'AUD', outstanding: '900.00' });
    expect((await pay(id, { amount: '100' }, 'ADMIN')).status).toBe(403);
    expect((await pay(id, { amount: '100' })).status).toBe(201);
    const totals = ((await call('ADMIN', 'get', '/accounts/outstanding?region=INTERNATIONAL')).body as OutstandingView).totals;
    expect(totals.some((t) => t.currency === 'INR')).toBe(false);
    // Not on one that is only requested, nor once cancelled.
    await call('ACCOUNTS', 'patch', `/billing-requests/${id}`, { status: 'CANCELLED', cancelReason: 'Credit note' });
    expect((await pay(id, { amount: '100' })).status).toBe(422);
    expect(await row(id, 'INTERNATIONAL')).toBeUndefined();
  });

  it('keeps a payment whose sales incentive was paid out', async () => {
    const { id } = await invoiced();
    await pay(id, { amount: '10000', gst: '0' });
    const user = await ctx.prisma.user.create({ data: { email: `a.seller.${RUN}@dev.local`, name: 'Ana Seller', roles: ['TEAM_MEMBER'] } });
    await ctx.prisma.incentive.create({ data: { billingRequestId: id, userId: user.id, percent: '5', paidOutAt: new Date() } });
    const payment = (await detail('ACCOUNTS', id)).ledger.payments![0]!;
    expect((await call('ACCOUNTS', 'delete', `/billing-requests/${id}/payments/${payment.id}`)).status).toBe(422);
  });
});

describe('expenses and bank debits', () => {
  const expense = async (over: object = {}) => {
    const res = await call('ACCOUNTS', 'post', '/accounts/expenses', { paidOn: '2026-03-05', category: 'Rent', particulars: `Office rent ${RUN}`, amount: '1000', ...over });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body as ExpenseView;
  };
  const reconcile = async () => (await call('ACCOUNTS', 'get', '/accounts/reconcile?month=2026-03')).body as ReconcileView;

  it('adds, changes, totals and deletes expenses', async () => {
    for (const bad of [{ amount: '0' }, { amount: '100', operations: '60', sales: '50' }, { category: ' ' }, { paidOn: '2099-01-01' }])
      expect((await call('ACCOUNTS', 'post', '/accounts/expenses', { paidOn: '2026-02-05', category: 'Rent', particulars: 'x', amount: '100', ...bad })).status, JSON.stringify(bad)).toBe(400);
    const a = await expense({ paidOn: '2026-02-28', amount: '100.10', operations: '60.10', sales: '40', source: 'HDFC card', vendor: 'Landlord Ltd' });
    await expense({ paidOn: '2026-02-01', amount: '0.20', category: 'Tea' });
    await expense({ paidOn: '2026-03-01' });
    const list = async () => (await call('ACCOUNTS', 'get', '/accounts/expenses?month=2026-02')).body as ExpensesView;
    expect(await list()).toMatchObject({ total: '100.30', operations: '60.10', sales: '40.00', rows: [{ category: 'Tea' }, { vendor: 'Landlord Ltd' }] });
    expect((await list()).categories).toEqual(expect.arrayContaining(['Rent', 'Tea']));
    const changed = await call('ADMIN', 'put', `/accounts/expenses/${a.id}`, { paidOn: '2026-02-28', category: 'Rent', particulars: 'Rent', amount: '200' });
    expect(changed.body).toMatchObject({ amount: '200.00', operations: null, vendor: null });
    expect((await call('ACCOUNTS', 'delete', `/accounts/expenses/${a.id}`)).status).toBe(200);
    expect((await list()).total).toBe('0.20');
    expect((await call('ACCOUNTS', 'get', '/accounts/expenses?month=2026-13')).status).toBe(400);
  });

  it('matches a debit to its expenses, each expense once', async () => {
    const [one, two, cash] = [await expense({ amount: '700' }), await expense({ amount: '300' }), await expense({ amount: '50', inCash: true })];
    const add = async (amount: string) => (await call('ACCOUNTS', 'post', '/accounts/debits', { debitedOn: '2026-03-06', description: `NEFT ${RUN}`, amount })).body as BankDebitView;
    const [debit, other] = [await add('1000'), await add('1000')];
    const match = (id: string, body: object) => call('ACCOUNTS', 'put', `/accounts/debits/${id}/match`, body);
    expect(debit).toMatchObject({ state: 'OPEN', difference: '1000.00' });
    let open = (await reconcile()).openExpenses.map((e) => e.id);
    expect(open).toEqual(expect.arrayContaining([one.id, two.id]));
    expect(open).not.toContain(cash.id);

    expect((await match(debit.id, { expenseIds: [one.id] })).body).toMatchObject({ state: 'DIFFERENCE', difference: '300.00' });
    expect((await match(debit.id, { expenseIds: [one.id, two.id] })).body).toMatchObject({ state: 'MATCHED', difference: '0.00' });
    open = (await reconcile()).openExpenses.map((e) => e.id);
    expect(open).not.toContain(one.id);
    // On another debit, in cash, unknown, or with "not an expense": refused, and nothing changes.
    for (const ids of [[one.id], [cash.id], ['nope']]) expect((await match(other.id, { expenseIds: ids })).status).toBe(409);
    expect((await match(other.id, { expenseIds: [two.id], notExpense: true })).status).toBe(400);
    expect((await call('ACCOUNTS', 'put', `/accounts/expenses/${one.id}`, { paidOn: '2026-03-05', category: 'Rent', particulars: 'x', amount: '700', inCash: true })).status).toBe(422);
    expect((await match(other.id, { notExpense: true })).body).toMatchObject({ state: 'NOT_EXPENSE' });
    const r = await reconcile();
    expect(r.debits.find((d) => d.id === debit.id)).toMatchObject({ state: 'MATCHED' });
    expect(r).toMatchObject({ toCheck: 0, debitTotal: '2000.00', toCheckTotal: '0.00' });

    // Deleting the debit frees its expenses.
    expect((await call('ACCOUNTS', 'delete', `/accounts/debits/${debit.id}`)).status).toBe(200);
    expect((await reconcile()).openExpenses.map((e) => e.id)).toEqual(expect.arrayContaining([one.id, two.id]));
  });
});
