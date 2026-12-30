// Contracts (PRD 4.9, 29 Dec 2026): a won quotation makes one, it is emailed by contact id, the signed PDF
// comes back or the client signs through the private link, and the invoice request starts from it. Same access as the quotation. Invented data only.
import { FakeGmailClient, mimeToGmailPayload, parseGmailMessage } from '@opshub/integrations';
import type { BillingRequestDetailView, ContractView, QuoteClientOption, QuoteTemplateView, QuoteView } from '@opshub/shared';
import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { periodText } from '../src/contracts/contract-pdf';
import { GMAIL } from '../src/inbox/providers';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let gmail: FakeGmailClient;
const SALES = `c.sales.${RUN}@dev.local`;
const SALES2 = `c.sales2.${RUN}@dev.local`;
const MGR = `c.mgr.${RUN}@dev.local`;
const OTHERS = ['TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS', 'HR'] as const;
const PDF = Buffer.from('%PDF-1.4\n% invented signed contract\ntrailer << >>\n%%EOF\n');
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const patch = async (who: string, url: string, body: object) => ctx.http().patch(url).set('Cookie', await cookie(who)).send(body);
const signed = async (who: string, id: string, signedOn = '2026-12-01', file = PDF) =>
  ctx.http().post(`/api/v1/contracts/${id}/signed`).set('Cookie', await cookie(who)).field('signedOn', signedOn).attach('file', file, { filename: 'signed.pdf', contentType: 'application/pdf' });
const download = async (who: string, url: string) =>
  ctx.http().get(url).set('Cookie', await cookie(who)).buffer(true).parse((r, cb) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => cb(null, Buffer.concat(chunks)));
  });
const CLAUSES = [{ title: 'Payment', items: ['Invoices are due within 15 days.'] }];

let n = 0;
/** A lead's quotation by the sales person, sent and marked won. */
async function won(by = SALES) {
  n++;
  const email = `sign.${RUN}.${n}@lead.example`;
  const companyName = `Contract Co ${RUN} ${n}`;
  const l = (await post(by, '/api/v1/leads', { companyName, market: 'IN', pmId: await ctx.userId(AS.PM_OWN), contact: { name: 'Sana Signer', email } })).body as QuoteClientOption;
  const items = [
    { name: 'SEO Plan', unit: 'MONTHLY', price: '30000', timeline: [{ phase: 'Audit', weeks: 2 }] },
    { name: 'Landing page', unit: 'ONE_TIME', price: '12345.50', timeline: [] },
  ];
  const q = (await post(by, '/api/v1/quotes', { clientId: l.id, contactId: l.newContactId, currency: 'INR', items })).body as QuoteView;
  expect((await post(by, `/api/v1/quotes/${q.id}/send`)).status).toBe(200);
  const w = (await post(by, `/api/v1/quotes/${q.id}/won`)).body as QuoteView;
  return { quote: w, contractId: w.contractId!, clientId: l.id, contactId: l.newContactId!, email, companyName };
}

beforeAll(async () => {
  ctx = await startApp();
  gmail = ctx.app.get(GMAIL);
  const team = (await ctx.prisma.team.findFirst({ where: { department: 'PRE_SALES' } })) ?? (await ctx.prisma.team.create({ data: { name: `Pre-Sales C ${RUN}`, department: 'PRE_SALES' } }));
  await ctx.prisma.user.create({ data: { email: SALES, name: 'Cora Sales', roles: ['TEAM_MEMBER'], teamId: team.id } });
  await ctx.prisma.user.create({ data: { email: SALES2, name: 'Cyrus Sales', roles: ['TEAM_MEMBER'], teamId: team.id } });
  await ctx.prisma.user.create({ data: { email: MGR, name: 'Mia Manager', roles: ['TEAM_MEMBER'], teamId: team.id, salesLevel: 'MANAGEMENT' } });
});
afterAll(async () => ctx?.close());

describe('contracts', () => {
  it('a won quotation makes one; only whoever sees the quotation sees it, prices as on the quotation', async () => {
    const s = await won();
    expect(s.quote.contractNumber).toMatch(/^C-\d{4,}$/);
    const c = (await get(SALES, `/api/v1/contracts/${s.contractId}`)).body as ContractView;
    expect(c).toMatchObject({
      status: 'DRAFT', quotationNumber: s.quote.number, services: ['SEO Plan', 'Landing page'], contactId: s.contactId, ownClauses: false,
      subtotal: '42345.50', tax: '7622.19', total: '49967.69', madeByName: 'Cora Sales', invoices: [], can: ['EDIT', 'SEND', 'CANCEL'],
    });
    expect(c.contacts).toEqual([{ id: s.contactId, label: expect.any(String) }]);
    expect(c.clauses.length).toBeGreaterThan(3);
    expect(JSON.stringify(c)).not.toContain(s.email);

    for (const who of ['ADMIN', 'PM_OWN']) {
      const seen = (await get(who, `/api/v1/contracts/${s.contractId}`)).body as ContractView;
      expect(seen.total, who).toBe('49967.69');
      expect((await get(who, `/api/v1/contracts/${s.contractId}/pdf`)).status, who).toBe(200);
    }
    // Management sees the contract, not the prices or the PDF, and cannot act on it.
    const mgr = (await get(MGR, `/api/v1/contracts/${s.contractId}`)).body as ContractView;
    expect(mgr).toMatchObject({ status: 'DRAFT', can: [], contacts: [] });
    expect(JSON.stringify(mgr)).not.toMatch(/42345|49967|7622/);
    expect((await get(MGR, `/api/v1/contracts/${s.contractId}/pdf`)).status).toBe(403);
    expect((await post(MGR, `/api/v1/contracts/${s.contractId}/send`)).status).toBe(403);
    // Another executive and another PM: not found, and not in the list.
    for (const who of [SALES2, 'PM_OTHER']) {
      expect((await get(who, `/api/v1/contracts/${s.contractId}`)).status, who).toBe(404);
      expect((await get(who, `/api/v1/contracts/${s.contractId}/pdf`)).status, who).toBe(404);
      expect((await patch(who, `/api/v1/contracts/${s.contractId}`, { months: 3 })).status, who).toBe(404);
      expect((await signed(who, s.contractId)).status, who).toBe(404);
      expect(((await get(who, '/api/v1/contracts')).body as ContractView[]).some((x) => x.id === s.contractId), who).toBe(false);
    }
    for (const who of OTHERS) {
      expect((await get(who, '/api/v1/contracts')).status, who).toBe(403);
      expect((await get(who, `/api/v1/contracts/${s.contractId}`)).status, who).toBe(403);
      expect((await post(who, `/api/v1/contracts/${s.contractId}/send`)).status, who).toBe(403);
      expect((await signed(who, s.contractId)).status, who).toBe(403);
    }
    expect(((await get(SALES, `/api/v1/contracts?clientId=${s.clientId}&status=DRAFT`)).body as ContractView[]).map((x) => x.id)).toEqual([s.contractId]);
  });

  it('a gap in the terms stops sending; sent once to the contact; then signed; then the invoice', async () => {
    const s = await won();
    const url = `/api/v1/contracts/${s.contractId}`;
    const before = gmail.sent.length;
    // The standard terms still have gaps for SySpree to fill in.
    const blocked = await post(SALES, `${url}/send`);
    expect(blocked.status).toBe(400);
    expect(JSON.stringify(blocked.body)).toContain('Fill in [');
    expect((await signed(SALES, s.contractId)).status).toBe(422);

    const other = await won();
    expect((await patch(SALES, url, { contactId: other.contactId })).status).toBe(400);
    expect((await patch(SALES, url, { months: 0 })).status).toBe(400);
    const ed = await patch(SALES, url, { startsOn: '2027-01-01', months: 12, clauses: [{ title: 'Contact', items: ['Call +91 98200 55555'] }] });
    expect(ed.body).toMatchObject({ startsOn: '2027-01-01', months: 12, ownClauses: true });
    expect((ed.body as ContractView).clauses[0]!.items[0]).toContain('[phone hidden]');
    expect((await patch(SALES, url, { clauses: null })).body).toMatchObject({ ownClauses: false, months: 12 });
    await patch(SALES, url, { contactId: null, clauses: CLAUSES });
    expect((await post(SALES, `${url}/send`)).status).toBe(400);
    await patch(SALES, url, { contactId: s.contactId });
    expect(gmail.sent.length).toBe(before + 1); // only the other quotation went out

    const res = await post(SALES, `${url}/send`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ status: 'SENT', sentByName: 'Cora Sales', can: ['LINK', 'UPLOAD', 'REOPEN', 'CANCEL'] });
    const mail = gmail.sent.at(-1)!;
    const parsed = parseGmailMessage({ id: mail.id, threadId: mail.threadId, payload: mimeToGmailPayload(mail.raw) });
    expect(parsed.to).toEqual([{ name: null, address: s.email }]);
    expect(parsed.subject).toBe(`Contract ${(res.body as ContractView).number} from SySpree Digital`);
    expect(parsed.text).toContain('Dear Sana Signer');
    expect(mail.raw).toContain('.pdf');
    const count = gmail.sent.length;
    expect((await post(SALES, `${url}/send`)).status).toBe(422);
    expect((await patch(SALES, url, { months: 6 })).status).toBe(422);
    expect(gmail.sent.length).toBe(count);

    // The stored PDF is what the client got, even if the company is renamed later.
    const first = await download(SALES, `${url}/pdf?inline=1`);
    expect(first.headers['content-disposition']).toContain('inline');
    expect((await PDFDocument.load(first.body as Buffer)).getPageCount()).toBeGreaterThanOrEqual(1);
    await ctx.prisma.client.update({ where: { id: s.clientId }, data: { companyName: `Renamed ${RUN}` } });
    expect((await download(SALES, `${url}/pdf`)).body as Buffer).toEqual(first.body);

    // Signed: a real PDF, not dated in the future.
    const make = (extra: object = {}) => ({ projectId, reason: 'NEW_PACKAGE', description: 'First month', amount: '42345.50', contractId: s.contractId, ...extra });
    const projectId = ((await post('PM_OWN', '/api/v1/projects', { clientId: s.clientId, department: 'SEO' })).body as { id: string }).id;
    expect((await post(SALES, '/api/v1/billing-requests', make())).status).toBe(400); // not signed yet
    expect((await signed(SALES, s.contractId, '2026-12-01', Buffer.from('not a pdf'))).status).toBe(400);
    expect((await signed(SALES, s.contractId, '2099-01-01')).status).toBe(400);
    const done = await signed(SALES, s.contractId);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body).toMatchObject({ status: 'SIGNED', signedOn: '2026-12-01', signedUploadedByName: 'Cora Sales', can: ['UPLOAD', 'INVOICE'] });
    expect((await download('PM_OWN', `${url}/signed`)).body as Buffer).toEqual(PDF);
    expect((await get(MGR, `${url}/signed`)).status).toBe(403);
    expect((await get(SALES2, `${url}/signed`)).status).toBe(404);
    const told = await ctx.prisma.notification.findMany({ where: { kind: 'CONTRACT', link: `/contracts/${s.contractId}` }, include: { user: { select: { email: true } } } });
    expect(told.map((t) => t.user.email)).toEqual([AS.PM_OWN]);
    // A wrong file can be replaced, with no second alert.
    expect((await signed(SALES, s.contractId, '2026-12-02')).body).toMatchObject({ status: 'SIGNED', signedOn: '2026-12-02' });
    expect(await ctx.prisma.notification.count({ where: { kind: 'CONTRACT', link: `/contracts/${s.contractId}` } })).toBe(1);
    expect((await post(SALES, `${url}/cancel`, { reason: 'x' })).status).toBe(422);

    // Invoice request from it: only by those who see its prices, and only for this client.
    expect((await post(SALES2, '/api/v1/billing-requests', make())).status).toBe(400);
    const otherProject = ((await post('PM_OWN', '/api/v1/projects', { clientId: other.clientId, department: 'SEO' })).body as { id: string }).id;
    expect((await post(SALES, '/api/v1/billing-requests', make({ projectId: otherProject }))).status).toBe(400);
    const inv = await post(SALES, '/api/v1/billing-requests', make());
    expect(inv.status, JSON.stringify(inv.body)).toBe(201);
    const invoice = { id: (inv.body as BillingRequestDetailView).id, status: 'REQUESTED' };
    expect(((await get(SALES, url)).body as ContractView).invoices).toEqual([invoice]);
    expect(((await get('PM_OWN', url)).body as ContractView).invoices).toEqual([invoice]);
    // Management did not ask for it, so it is not listed for them.
    expect(((await get(MGR, url)).body as ContractView).invoices).toEqual([]);
  });

  it('can go back to draft and be sent again; cancelled needs a reason and can be reopened', async () => {
    const s = await won('PM_OWN');
    const url = `/api/v1/contracts/${s.contractId}`;
    await patch('PM_OWN', url, { clauses: CLAUSES });
    expect((await post('PM_OWN', `${url}/reopen`)).status).toBe(422);
    await post('PM_OWN', `${url}/send`);
    expect((await post('ADMIN', `${url}/reopen`)).body).toMatchObject({ status: 'DRAFT', sentAt: null, ownClauses: true, clauses: CLAUSES });
    expect((await post('PM_OWN', `${url}/send`)).body).toMatchObject({ status: 'SENT' });
    expect((await post('PM_OWN', `${url}/cancel`)).status).toBe(400);
    expect((await post('PM_OWN', `${url}/cancel`, { reason: 'Client is waiting for budget' })).body).toMatchObject({ status: 'CANCELLED', cancelReason: 'Client is waiting for budget', can: ['REOPEN'] });
    expect((await post('PM_OWN', `${url}/reopen`)).body).toMatchObject({ status: 'DRAFT', cancelReason: null });
  });

  it('a failed email leaves it a draft', async () => {
    const s = await won();
    const url = `/api/v1/contracts/${s.contractId}`;
    await patch(SALES, url, { clauses: CLAUSES });
    const real = gmail.send.bind(gmail);
    gmail.send = () => Promise.reject(new Error('mail is down'));
    try {
      expect((await post(SALES, `${url}/send`)).status).toBeGreaterThanOrEqual(500);
    } finally {
      gmail.send = real;
    }
    expect((await get(SALES, url)).body).toMatchObject({ status: 'DRAFT', sentAt: null, can: ['EDIT', 'SEND', 'CANCEL'] });
    expect((await post(SALES, `${url}/send`)).body).toMatchObject({ status: 'SENT' });
  });

  it('a quotation won earlier gets its contract by hand, once; an open one cannot', async () => {
    const s = await won();
    await ctx.prisma.contract.delete({ where: { id: s.contractId } });
    expect((await get(SALES, `/api/v1/quotes/${s.quote.id}`)).body).toMatchObject({ contractId: null, can: ['CONTRACT'] });
    expect((await post(MGR, `/api/v1/quotes/${s.quote.id}/contract`)).status).toBe(403);
    expect((await post(SALES2, `/api/v1/quotes/${s.quote.id}/contract`)).status).toBe(404);
    for (const who of OTHERS) expect((await post(who, `/api/v1/quotes/${s.quote.id}/contract`)).status, who).toBe(403);
    expect((await post(SALES, `/api/v1/quotes/${s.quote.id}/contract`)).body).toMatchObject({ contractId: expect.any(String), can: [] });
    expect((await post(SALES, `/api/v1/quotes/${s.quote.id}/contract`)).status).toBe(422);
  });

  it('drafts follow the standard terms Admin edits; the terms row is not a service', async () => {
    const s = await won();
    const url = `/api/v1/contracts/${s.contractId}`;
    const { id: _id, ...body } = ((await get('ADMIN', '/api/v1/quote-templates')).body as QuoteTemplateView[]).find((t) => t.id === 'qt_contract')!;
    expect((await patch(SALES, '/api/v1/quote-templates/qt_contract', body)).status).toBe(403);
    expect((await post('ADMIN', '/api/v1/quote-prices', { group: 'T', name: `T ${RUN}`, unit: 'MONTHLY', templateId: 'qt_contract' })).status).toBe(400);
    try {
      expect((await patch('ADMIN', '/api/v1/quote-templates/qt_contract', { ...body, sections: CLAUSES })).status).toBe(200);
      expect((await get(SALES, url)).body).toMatchObject({ clauses: CLAUSES, ownClauses: false });
      expect((await post(SALES, `${url}/send`)).body).toMatchObject({ status: 'SENT' });
    } finally {
      await patch('ADMIN', '/api/v1/quote-templates/qt_contract', body);
    }
    // Sent keeps the terms it went out with.
    expect((await get(SALES, url)).body).toMatchObject({ clauses: CLAUSES });
  });

  // ---- Signing online through the private link ----

  const open = (token: string) => ctx.http().post('/api/v1/sign/contract').send({ token });
  const sign = (token: string, extra: object = {}) => ctx.http().post('/api/v1/sign').send({ token, name: 'Sana Signer', jobTitle: 'Director', agree: true, strokes: null, ...extra });
  const clientPdf = (token: string) =>
    ctx.http().post('/api/v1/sign/pdf').send({ token }).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
  /** The secret from the link in the last email that went out. */
  const lastLink = () => {
    const mail = gmail.sent.at(-1)!;
    const text = parseGmailMessage({ id: mail.id, threadId: mail.threadId, payload: mimeToGmailPayload(mail.raw) }).text;
    return /\/sign#([\w-]{43})(?:\s|$)/.exec(text)![1]!;
  };
  async function sent() {
    const s = await won();
    const url = `/api/v1/contracts/${s.contractId}`;
    await patch(SALES, url, { clauses: CLAUSES });
    expect((await post(SALES, `${url}/send`)).status).toBe(200);
    return { ...s, url, token: lastLink() };
  }
  const NO_LINK = { code: 'NOT_FOUND', message: 'Signing link not found' };

  it('the client reads and signs through the link, with no sign-in; the PDF sent stays as it was', async () => {
    const s = await sent();
    const view = await open(s.token);
    expect(view.status).toBe(200);
    // Only what the page needs: no prices, contact, ids or anything about us.
    expect(view.body).toEqual({ number: expect.stringMatching(/^C-/), companyName: s.companyName, services: ['SEO Plan', 'Landing page'], signed: false, signedOn: null, linkExpiresAt: expect.any(String) });
    const before = (await download(SALES, `${s.url}/pdf`)).body as Buffer;
    const shown = await clientPdf(s.token);
    expect(shown.headers['content-type']).toBe('application/pdf');
    expect(shown.headers['cache-control']).toContain('no-store');
    expect(shown.body as Buffer).toEqual(before);

    for (const bad of [{ agree: false }, { name: ' ' }, { name: 'सना' }, { strokes: [] }, { strokes: [[[0, 999]]] }]) expect((await sign(s.token, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await open(s.token)).body).toMatchObject({ signed: false });

    const done = await sign(s.token, { strokes: [[[10, 100], [200, 40], [400, 150]], [[500, 100]]] });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body).toMatchObject({ signed: true, signedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    const c = (await get(SALES, s.url)).body as ContractView;
    expect(c).toMatchObject({ status: 'SIGNED', signedOnline: true, signedUploadedByName: null, signLinkExpiresAt: null, can: ['INVOICE'] });
    // What was sent is untouched; the signed copy is the same pages plus one.
    expect((await download(SALES, `${s.url}/pdf`)).body as Buffer).toEqual(before);
    const copy = (await clientPdf(s.token)).body as Buffer;
    expect((await download('PM_OWN', `${s.url}/signed`)).body as Buffer).toEqual(copy);
    expect((await PDFDocument.load(copy)).getPageCount()).toBe((await PDFDocument.load(before)).getPageCount() + 1);
    // Nobody can swap what the client signed.
    expect((await signed(SALES, s.contractId)).status).toBe(422);
    const told = await ctx.prisma.notification.findMany({ where: { kind: 'CONTRACT', link: `/contracts/${s.contractId}` }, include: { user: { select: { email: true } } } });
    expect(told.map((t) => t.user.email).sort()).toEqual([AS.PM_OWN, SALES].sort());
    expect(JSON.stringify(told)).not.toContain(s.token);
  });

  it('two clicks at once sign it once', async () => {
    const s = await sent();
    const all = await Promise.all([sign(s.token), sign(s.token, { name: 'Someone Else' }), sign(s.token)]);
    for (const r of all) expect(r.body, JSON.stringify(r.body)).toMatchObject({ signed: true });
    const first = (await clientPdf(s.token)).body as Buffer;
    expect((await sign(s.token, { name: 'Later Person' })).body).toMatchObject({ signed: true });
    expect((await clientPdf(s.token)).body as Buffer).toEqual(first);
    expect(await ctx.prisma.notification.count({ where: { kind: 'CONTRACT', link: `/contracts/${s.contractId}` } })).toBe(2);
  });

  it('a wrong, old, replaced or cancelled link gets the same answer everywhere', async () => {
    const dead = async (token: string, why: string) => {
      for (const r of [await open(token), await sign(token), await ctx.http().post('/api/v1/sign/pdf').send({ token })]) {
        expect(r.status, why).toBe(404);
        expect(r.body.error, why).toMatchObject(NO_LINK);
      }
    };
    await dead('x'.repeat(43), 'made up');
    expect((await open('short')).status).toBe(400);
    expect(JSON.stringify((await open('short-secret')).body)).not.toContain('short-secret');

    const s = await sent();
    // A new link replaces the old one. Only the people who act on the contract can send it.
    for (const who of [SALES2, 'PM_OTHER']) expect((await post(who, `${s.url}/link`)).status, who).toBe(404);
    for (const who of [MGR, ...OTHERS]) expect((await post(who, `${s.url}/link`)).status, who).toBe(403);
    expect((await open(s.token)).status).toBe(200);
    expect((await post('PM_OWN', `${s.url}/link`)).body).toMatchObject({ status: 'SENT', signLinkExpiresAt: expect.any(String) });
    const second = lastLink();
    expect(second).not.toBe(s.token);
    await dead(s.token, 'replaced');
    // If the email cannot go out, the link the client has keeps working.
    const real = gmail.send.bind(gmail);
    gmail.send = () => Promise.reject(new Error('mail is down'));
    try {
      expect((await post(SALES, `${s.url}/link`)).status).toBeGreaterThanOrEqual(500);
    } finally {
      gmail.send = real;
    }
    expect((await open(second)).status).toBe(200);
    // Run out.
    await ctx.prisma.contract.update({ where: { id: s.contractId }, data: { signLinkExpiresAt: new Date(Date.now() - 1000) } });
    await dead(second, 'run out');
    // Back to draft and sent again: only the newest link works.
    await post(SALES, `${s.url}/link`);
    const third = lastLink();
    await post(SALES, `${s.url}/reopen`);
    await dead(third, 'back to draft');
    expect((await post(SALES, `${s.url}/link`)).status).toBe(422);
    await post(SALES, `${s.url}/send`);
    const fourth = lastLink();
    expect((await open(fourth)).status).toBe(200);
    await dead(third, 'sent again');
    await post(SALES, `${s.url}/cancel`, { reason: 'Not now' });
    await dead(fourth, 'cancelled');
    // Signed by hand and uploaded: the link has done its job.
    const u = await sent();
    await signed(SALES, u.contractId);
    await dead(u.token, 'uploaded');
  });

  it('the secret is stored only as a hash and is hidden from people who see masked mail', async () => {
    const s = await sent();
    const row = await ctx.prisma.contract.findUniqueOrThrow({ where: { id: s.contractId } });
    expect(JSON.stringify(row)).not.toContain(s.token);
    const mail = await ctx.prisma.communication.findUniqueOrThrow({ where: { id: row.communicationId! } });
    expect(mail.bodyMasked).toContain('[signing link hidden]');
    expect(mail.bodyMasked).not.toContain(s.token);
    expect(mail.bodyMasked).not.toContain('sign#');
    for (const who of ['ADMIN', SALES, MGR]) expect(JSON.stringify((await get(who, s.url)).body), who).not.toContain(s.token);
  });

  it('says the period in words', () => {
    const items = (unit: 'MONTHLY' | 'ONE_TIME') => [{ name: 'x', description: null, unit, price: '1', timeline: [] }];
    expect(periodText({ startsOn: new Date('2027-01-01T00:00:00Z'), months: 1, items: items('MONTHLY') })).toEqual(['Starts on 01 Jan 2027.', 'Runs for 1 month.']);
    expect(periodText({ startsOn: null, months: null, items: items('MONTHLY') })[0]).toBe('Starts on the day the client signs.');
    expect(periodText({ startsOn: null, months: null, items: items('MONTHLY') })[1]).toBe('Monthly services run until either side ends them.');
    expect(periodText({ startsOn: null, months: null, items: items('ONE_TIME') })[1]).toBe('Runs until the services are delivered.');
  });
});
