// PRD 4.4 invoice approval: Pre-Sales (or the client's PM) asks for an invoice, Accounts uploads the
// PDF, the person who asked approves it, and only then is it emailed to the client's billing
// contact. Invented clients and example.com style addresses only.
import { FakeGmailClient, mimeToGmailPayload, parseGmailMessage } from '@opshub/integrations';
import type { BillingOptionsView, BillingRequestDetailView, BillingRequestView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GMAIL } from '../src/inbox/providers';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let gmail: FakeGmailClient;
const SALES = `sales.${RUN}@dev.local`;
const SALES2 = `sales2.${RUN}@dev.local`;
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const PDF = Buffer.from('%PDF-1.4\n% invented test invoice\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
const upload = async (who: string, id: string, invoiceNo: string, file = PDF, name = 'invoice.pdf', invoiceType?: 'PROFORMA' | 'TAX') => {
  const req = ctx
    .http()
    .post(`/api/v1/billing-requests/${id}/invoice`)
    .set('Cookie', await cookie(who))
    .field('invoiceNo', invoiceNo);
  if (invoiceType) req.field('invoiceType', invoiceType);
  return req
    .attach('file', file, { filename: name, contentType: 'application/pdf' });
};

let n = 0;
async function client(withBillingContact = true) {
  n++;
  const c = (await post('PM_OWN', '/api/v1/clients', { companyName: `Invoice Co ${RUN} ${n}`, market: 'IN' })).body as { id: string };
  const p = (await post('PM_OWN', '/api/v1/projects', { clientId: c.id, department: 'SEO', type: 'RETAINER', value: '50000.00' })).body as { id: string };
  if (withBillingContact) await post('PM_OWN', `/api/v1/clients/${c.id}/contacts`, { role: 'BILLING', name: 'Bill Payer', email: `pay.${RUN}.${n}@billing.example` });
  return { clientId: c.id, projectId: p.id, address: `pay.${RUN}.${n}@billing.example` };
}

beforeAll(async () => {
  ctx = await startApp();
  gmail = ctx.app.get(GMAIL);
  const sales =
    (await ctx.prisma.team.findFirst({ where: { department: 'PRE_SALES' } })) ?? (await ctx.prisma.team.create({ data: { name: `Pre-Sales ${RUN}`, department: 'PRE_SALES' } }));
  await ctx.prisma.user.create({ data: { email: SALES, name: 'Sam Sales', roles: ['TEAM_MEMBER'], teamId: sales.id } });
  await ctx.prisma.user.create({ data: { email: SALES2, name: 'Sid Sales', roles: ['TEAM_MEMBER'], teamId: sales.id } });
});
afterAll(async () => ctx?.close());

describe('PRD 4.4 who asks for invoices', () => {
  it('Pre-Sales and PMs may ask; other teams, Accounts and HR may not', async () => {
    const s = await client();
    const body = { projectId: s.projectId, reason: 'NEW_PACKAGE', description: 'New SEO package, first month', amount: '25000' };
    expect((await post(SALES, '/api/v1/billing-requests', body)).status).toBe(201);
    expect((await post('PM_OWN', '/api/v1/billing-requests', body)).status).toBe(201);
    for (const who of ['TEAM_MEMBER', 'TEAM_LEADER', 'ACCOUNTS', 'HR']) {
      expect((await post(who, '/api/v1/billing-requests', body)).status, who).toBe(403);
      expect((await get(who, '/api/v1/billing-requests/options')).status, who).toBe(403);
    }
    // Pre-Sales sees every active client to choose from; a PM sees their own.
    const opts = (await get(SALES, '/api/v1/billing-requests/options')).body as BillingOptionsView;
    expect(opts.clients.find((c) => c.id === s.clientId)?.projects.map((p) => p.id)).toEqual([s.projectId]);
    expect(((await get('PM_OTHER', '/api/v1/billing-requests/options')).body as BillingOptionsView).clients.some((c) => c.id === s.clientId)).toBe(false);
    // Pre-Sales cannot list tasks, which is the PM confirming extra work.
    expect((await post(SALES, '/api/v1/billing-requests', { ...body, reason: 'ADDITIONAL_TASK', taskIds: ['t1'] })).status).toBe(403);
  });

  it('Pre-Sales sees only what they asked for, in full, and nothing else', async () => {
    const s = await client();
    const mine = (await post(SALES, '/api/v1/billing-requests', { projectId: s.projectId, reason: 'NEW_PACKAGE', description: 'Mine', amount: '1000' })).body as BillingRequestDetailView;
    const pms = (await post('PM_OWN', '/api/v1/billing-requests', { projectId: s.projectId, reason: 'NEW_PACKAGE', description: 'The PM one', amount: '2000' })).body as BillingRequestDetailView;
    expect(mine).toMatchObject({ amount: '1000', raisedByName: 'Sam Sales', can: expect.arrayContaining(['EDIT', 'CANCEL']) });
    const list = (await get(SALES, `/api/v1/billing-requests?clientId=${s.clientId}`)).body as BillingRequestView[];
    expect(list.map((r) => r.id)).toEqual([mine.id]);
    expect((await get(SALES, `/api/v1/billing-requests/${pms.id}`)).status).toBe(404);
    expect((await get(SALES2, `/api/v1/billing-requests/${mine.id}`)).status).toBe(404);
    // The client's PM still sees it.
    expect((await get('PM_OWN', `/api/v1/billing-requests/${mine.id}`)).status).toBe(200);
  });
});

describe('PRD 4.4 invoice approval', () => {
  it('the requester asks for a Proforma invoice; Accounts uploads that one, not a Tax invoice', async () => {
    const s = await client();
    const r = (await post(SALES, '/api/v1/billing-requests', { projectId: s.projectId, reason: 'NEW_PACKAGE', description: 'Advance', amount: '5000', invoiceType: 'PROFORMA' })).body as BillingRequestDetailView;
    expect(r.invoiceType).toBe('PROFORMA');
    // A PM asks the same way, and asking for nothing means a Tax invoice.
    expect(((await post('PM_OWN', '/api/v1/billing-requests', { projectId: s.projectId, reason: 'NEW_PACKAGE', description: 'PM proforma', amount: '10', invoiceType: 'PROFORMA' })).body as BillingRequestDetailView).invoiceType).toBe('PROFORMA');
    expect(((await post('PM_OWN', '/api/v1/billing-requests', { projectId: s.projectId, reason: 'NEW_PACKAGE', description: 'Default', amount: '10' })).body as BillingRequestDetailView).invoiceType).toBe('TAX');
    // Accounts cannot upload the other type.
    expect((await upload('ACCOUNTS', r.id, `TI-${n}`, PDF, 'invoice.pdf', 'TAX')).status).toBe(400);
    expect((await upload('ACCOUNTS', r.id, `PI-${n}`)).body).toMatchObject({ invoiceType: 'PROFORMA', invoiceNo: `PI-${n}` });
    const before = gmail.sent.length;
    expect((await post(SALES, `/api/v1/billing-requests/${r.id}/approve`)).status).toBe(200);
    const sent = gmail.sent.at(-1)!;
    expect(gmail.sent.length).toBe(before + 1);
    const parsed = parseGmailMessage({ id: sent.id, threadId: sent.threadId, payload: mimeToGmailPayload(sent.raw) });
    expect(parsed.subject).toBe(`Proforma invoice PI-${n} from SySpree Digital`);
    // Any other type is refused.
    const other = (await post(SALES, '/api/v1/billing-requests', { projectId: s.projectId, reason: 'NEW_PACKAGE', description: 'Other', amount: '10' })).body as BillingRequestDetailView;
    const bad = await ctx.http().post(`/api/v1/billing-requests/${other.id}/invoice`).set('Cookie', await cookie('ACCOUNTS')).field('invoiceNo', 'X-1').field('invoiceType', 'RECEIPT').attach('file', PDF, { filename: 'i.pdf', contentType: 'application/pdf' });
    expect(bad.status).toBe(400);
    expect((await post(SALES, '/api/v1/billing-requests', { projectId: s.projectId, reason: 'NEW_PACKAGE', description: 'Bad', amount: '10', invoiceType: 'RECEIPT' })).status).toBe(400);
  });

  it('Accounts uploads the PDF, the person who asked approves, and it is emailed once', async () => {
    const s = await client();
    const r = (await post(SALES, '/api/v1/billing-requests', { projectId: s.projectId, reason: 'NEW_PACKAGE', description: 'SEO setup', amount: '15000' })).body as BillingRequestDetailView;

    // Only Accounts (or Admin) uploads, and only a real PDF.
    expect((await upload(SALES, r.id, 'INV-1')).status).toBe(403);
    expect((await upload('ACCOUNTS', r.id, 'INV-1', Buffer.from('not a pdf'), 'fake.pdf')).status).toBe(400);
    const before = gmail.sent.length;
    const up = await upload('ACCOUNTS', r.id, `INV-${n}`);
    expect(up.status, JSON.stringify(up.body)).toBe(200);
    expect(up.body).toMatchObject({ status: 'AWAITING_APPROVAL', invoiceNo: `INV-${n}`, invoiceType: 'TAX', invoiceFileName: `INV-${n}.pdf`, sentAt: null });
    expect(gmail.sent.length).toBe(before);

    // The person who asked is told, and can open the PDF.
    const alerts = (await get(SALES, '/api/v1/notifications')).body.items as Array<{ title: string }>;
    expect(alerts.some((a) => a.title.startsWith('Invoice ready for your approval'))).toBe(true);
    const pdf = await get(SALES, `/api/v1/billing-requests/${r.id}/invoice`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(((await get(SALES, `/api/v1/billing-requests/${r.id}`)).body as BillingRequestDetailView).can).toContain('APPROVE');

    // Nobody else approves: not Accounts, not the client's PM, not another salesperson.
    for (const who of ['ACCOUNTS', 'PM_OWN']) expect((await post(who, `/api/v1/billing-requests/${r.id}/approve`)).status, who).toBe(403);
    expect((await post(SALES2, `/api/v1/billing-requests/${r.id}/approve`)).status).toBe(404);

    const ok = await post(SALES, `/api/v1/billing-requests/${r.id}/approve`);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ status: 'INVOICED', approvedByName: 'Sam Sales', sentAt: expect.any(String) });
    expect(gmail.sent.length).toBe(before + 1);
    const sent = gmail.sent.at(-1)!;
    const parsed = parseGmailMessage({ id: sent.id, threadId: sent.threadId, payload: mimeToGmailPayload(sent.raw) });
    expect(parsed.to).toEqual([{ name: null, address: s.address }]);
    expect(parsed.subject).toBe(`Tax invoice INV-${n} from SySpree Digital`);
    expect(sent.raw).toContain(`INV-${n}.pdf`);
    // Once only.
    expect((await post(SALES, `/api/v1/billing-requests/${r.id}/approve`)).status).toBe(422);
    expect(gmail.sent.length).toBe(before + 1);
    // Accounts hears it went out.
    const acc = (await get('ACCOUNTS', '/api/v1/notifications')).body.items as Array<{ title: string }>;
    expect(acc.some((a) => a.title.startsWith('Invoice sent'))).toBe(true);
  });

  it('the person who asked can send it back for changes; Accounts uploads again', async () => {
    const s = await client();
    const r = (await post('PM_OWN', '/api/v1/billing-requests', { projectId: s.projectId, reason: 'NEW_PACKAGE', description: 'Ads setup', amount: '9000' })).body as BillingRequestDetailView;
    await upload('ACCOUNTS', r.id, 'INV-A');
    const back = await post('PM_OWN', `/api/v1/billing-requests/${r.id}/changes`, { note: 'Use the new GST number' });
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect(back.body.status).toBe('REQUESTED');
    expect((back.body as BillingRequestDetailView).messages.at(-1)?.body).toContain('Use the new GST number');
    expect((await post('PM_OWN', `/api/v1/billing-requests/${r.id}/approve`)).status).toBe(422);
    expect((await upload('ACCOUNTS', r.id, 'INV-B')).body).toMatchObject({ status: 'AWAITING_APPROVAL', invoiceNo: 'INV-B' });
    expect((await post('PM_OWN', `/api/v1/billing-requests/${r.id}/approve`)).body.status).toBe('INVOICED');
  });

  it('without a billing contact nothing is sent and it stays waiting', async () => {
    const s = await client(false);
    const r = (await post(SALES, '/api/v1/billing-requests', { projectId: s.projectId, reason: 'NEW_PACKAGE', description: 'No contact', amount: '500' })).body as BillingRequestDetailView;
    await upload('ACCOUNTS', r.id, 'INV-X');
    const before = gmail.sent.length;
    expect((await post(SALES, `/api/v1/billing-requests/${r.id}/approve`)).status).toBe(422);
    expect(gmail.sent.length).toBe(before);
    expect((await get(SALES, `/api/v1/billing-requests/${r.id}`)).body).toMatchObject({ status: 'AWAITING_APPROVAL', approvedAt: null });
  });
});
