// Quotations (PRD 4.6, 22 Dec 2026): price list (Admin), leads, quotations with a PDF, sending by
// contact id, replies spotted from the client's email, and the 3-day no-reply reminder. Invented data only.
import { FakeGmailClient, mimeToGmailPayload, parseGmailMessage } from '@opshub/integrations';
import { sendQuoteFollowups } from '@opshub/db';
import { scopeFromTemplate, type QuoteClientOption, type QuotePriceView, type QuoteTemplateView, type QuoteView } from '@opshub/shared';
import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GMAIL } from '../src/inbox/providers';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let gmail: FakeGmailClient;
const SALES = `q.sales.${RUN}@dev.local`;
const SALES2 = `q.sales2.${RUN}@dev.local`;
const MGR = `q.mgr.${RUN}@dev.local`;
const FOLLOW = `q.follow.${RUN}@dev.local`;
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const patch = async (who: string, url: string, body: object) => ctx.http().patch(url).set('Cookie', await cookie(who)).send(body);
const OTHERS = ['TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS', 'HR'] as const;

let n = 0;
/** A new lead made by the sales team, looked after by pm@dev.local if won. */
async function lead(by = SALES) {
  n++;
  const email = `lena.${RUN}.${n}@lead.example`;
  const pmId = await ctx.userId(AS.PM_OWN);
  const companyName = `Lead Co ${RUN} ${n}`;
  const res = await post(by, '/api/v1/leads', { companyName, market: 'IN', pmId, contact: { name: 'Lena Lead', email } });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const c = res.body as QuoteClientOption;
  return { clientId: c.id, contactId: c.newContactId!, email, companyName };
}

const items = [
  { name: 'SEO + AEO + GEO', unit: 'MONTHLY', price: '30000', timeline: [{ phase: 'Audit', weeks: 2 }] },
  { name: 'Basic website (with CMS)', unit: 'ONE_TIME', price: '45000.50', description: 'Five pages', timeline: [{ phase: 'Design', weeks: 1 }, { phase: 'Build', weeks: 2 }] },
];

beforeAll(async () => {
  ctx = await startApp();
  gmail = ctx.app.get(GMAIL);
  const sales =
    (await ctx.prisma.team.findFirst({ where: { department: 'PRE_SALES' } })) ?? (await ctx.prisma.team.create({ data: { name: `Pre-Sales ${RUN}`, department: 'PRE_SALES' } }));
  await ctx.prisma.user.create({ data: { email: SALES, name: 'Quinn Sales', roles: ['TEAM_MEMBER'], teamId: sales.id } });
  await ctx.prisma.user.create({ data: { email: SALES2, name: 'Quentin Sales', roles: ['TEAM_MEMBER'], teamId: sales.id } });
  await ctx.prisma.user.create({ data: { email: MGR, name: 'Mona Manager', roles: ['TEAM_MEMBER'], teamId: sales.id, salesLevel: 'MANAGEMENT' } });
  // In no team, so it changes no team's head count in other test files.
  await ctx.prisma.user.create({ data: { email: FOLLOW, name: 'Fay Follow', roles: ['TEAM_MEMBER'], extraAccess: ['quote.followup'] } });
});
afterAll(async () => ctx?.close());

describe('price list', () => {
  it('starts with the services seeded empty; Admin edits it; quotation makers read it; others cannot', async () => {
    const rows = (await get('ADMIN', '/api/v1/quote-prices')).body as QuotePriceView[];
    expect(rows.map((r) => r.name)).toEqual(expect.arrayContaining(['SEO - Keywords', 'SEO + AEO + GEO', 'Basic website (with CMS)', 'E-commerce website (without CMS)', 'WooCommerce website', 'Wix website', 'Shopify store', 'Custom website']));
    const shopify = rows.find((r) => r.id === 'qp_web_shopify')!;
    expect(shopify.timeline.length).toBeGreaterThan(0);
    const upd = await patch('ADMIN', `/api/v1/quote-prices/${shopify.id}`, { price: '55000', currency: 'INR' });
    expect(upd.status, JSON.stringify(upd.body)).toBe(200);
    expect(upd.body).toMatchObject({ price: '55000.00' });
    const made = await post('ADMIN', '/api/v1/quote-prices', { group: 'Ads', name: `Google Ads ${RUN}`, unit: 'MONTHLY', price: '15000', timeline: [] });
    expect(made.status).toBe(201);
    await patch('ADMIN', `/api/v1/quote-prices/${(made.body as QuotePriceView).id}`, { active: false });

    for (const who of ['PM_OWN', SALES]) {
      const seen = (await get(who, '/api/v1/quote-prices')).body as QuotePriceView[];
      expect(seen.some((r) => r.name === `Google Ads ${RUN}`), who).toBe(false);
      expect(seen.find((r) => r.id === shopify.id)?.price, who).toBe('55000.00');
      expect((await patch(who, `/api/v1/quote-prices/${shopify.id}`, { price: '1' })).status, who).toBe(403);
    }
    for (const who of OTHERS) expect((await get(who, '/api/v1/quote-prices')).status, who).toBe(403);
  });
});

describe('templates per service', () => {
  const template = { name: `Template ${RUN}`, plans: ['Basic', 'Plus'], rows: [{ label: 'Posts', values: ['8', '12'] }, { label: 'Strategy call', values: ['No', 'Yes'] }], sections: [{ title: 'Reports', items: ['Monthly report'] }], clientNeeds: ['Logo'], terms: ['Unused posts do not carry over.'] };

  it('every service on the price list starts with one; Admin edits, quotation makers read, others are refused', async () => {
    const all = (await get('ADMIN', '/api/v1/quote-templates')).body as QuoteTemplateView[];
    expect(all.map((t) => t.name)).toEqual(expect.arrayContaining(['Common terms', 'SEO', 'SEO + AEO + GEO', 'Google Ads', 'Social Media', 'Website', 'E-commerce website', 'AMC', 'Speed audit', 'Meta Ads', 'Graphic design', 'Content']));
    for (const t of all) for (const r of t.rows) expect(r.values.length, `${t.name}: ${r.label}`).toBe(Math.max(1, t.plans.length));
    const prices = (await get('ADMIN', '/api/v1/quote-prices')).body as QuotePriceView[];
    expect(prices.filter((p) => p.id.startsWith('qp_') && !p.templateId)).toEqual([]);
    expect(prices.find((p) => p.id === 'qp_seo_plan2')).toMatchObject({ templateId: 'qt_seo', plan: 'Plan 2', price: null });

    const made = await post('ADMIN', '/api/v1/quote-templates', template);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const id = (made.body as QuoteTemplateView).id;
    for (const who of ['PM_OWN', SALES]) {
      expect(((await get(who, '/api/v1/quote-templates')).body as QuoteTemplateView[]).find((t) => t.id === id), who).toMatchObject(template);
      expect((await patch(who, `/api/v1/quote-templates/${id}`, template)).status, who).toBe(403);
      expect((await post(who, '/api/v1/quote-templates', template)).status, who).toBe(403);
    }
    for (const who of OTHERS) expect((await get(who, '/api/v1/quote-templates')).status, who).toBe(403);

    // One value per plan; a price row takes only a plan of its template, and that plan cannot then be removed.
    expect((await patch('ADMIN', `/api/v1/quote-templates/${id}`, { ...template, rows: [{ label: 'Posts', values: ['8'] }] })).status).toBe(400);
    const row = { group: 'Test', name: `Row ${RUN}`, unit: 'MONTHLY', templateId: id };
    expect((await post('ADMIN', '/api/v1/quote-prices', { ...row, plan: 'Gold' })).status).toBe(400);
    expect((await post('ADMIN', '/api/v1/quote-prices', { ...row, templateId: 'qt_common' })).status).toBe(400);
    expect((await post('ADMIN', '/api/v1/quote-prices', { ...row, plan: 'Plus' })).body).toMatchObject({ templateId: id, plan: 'Plus' });
    expect((await patch('ADMIN', `/api/v1/quote-templates/${id}`, { ...template, plans: ['Basic'], rows: [] })).status).toBe(400);
    // Hidden ones are for Admin only.
    expect((await patch('ADMIN', `/api/v1/quote-templates/${id}`, { ...template, active: false })).body).toMatchObject({ active: false });
    expect(((await get(SALES, '/api/v1/quote-templates')).body as QuoteTemplateView[]).some((t) => t.id === id)).toBe(false);
  });

  it('a line keeps its own copy, a gap stops sending, and common terms are fixed when it is sent', async () => {
    const l = await lead();
    const seo = ((await get(SALES, '/api/v1/quote-templates')).body as QuoteTemplateView[]).find((t) => t.id === 'qt_seo')!;
    const scope = scopeFromTemplate(seo, 'Plan 1');
    const line = { name: 'SEO Plan 1', unit: 'MONTHLY', price: '30000', timeline: [], scope };
    const q = (await post(SALES, '/api/v1/quotes', { clientId: l.clientId, contactId: l.contactId, currency: 'INR', items: [line] })).body as QuoteView;
    expect(q.items[0]!.scope).toMatchObject({ plan: 'Plan 1', included: expect.arrayContaining([{ label: 'Keywords', value: '30' }]) });

    // The seeded baseline report time is still open, so it cannot go out.
    const sentBefore = gmail.sent.length;
    const blocked = await post(SALES, `/api/v1/quotes/${q.id}/send`);
    expect(blocked.status).toBe(400);
    expect(JSON.stringify(blocked.body)).toContain('Fill in [');
    expect(gmail.sent.length).toBe(sentBefore);

    // Filled in on this quotation only; phone numbers typed into the wording are masked.
    const filled = { ...scope, sections: [{ title: 'Reports', items: ['Baseline report: same day'] }], clientNeeds: ['Call +91 98200 55555'] };
    const ed = (await patch(SALES, `/api/v1/quotes/${q.id}`, { items: [{ ...line, scope: filled }] })).body as QuoteView;
    expect(ed.items[0]!.scope!.sections).toEqual(filled.sections);
    expect(ed.items[0]!.scope!.clientNeeds[0]).toContain('[phone hidden]');
    // A hidden phone reads as a gap too, so it is taken out before sending.
    expect((await post(SALES, `/api/v1/quotes/${q.id}/send`)).status).toBe(400);
    await patch(SALES, `/api/v1/quotes/${q.id}`, { items: [{ ...line, scope: { ...filled, clientNeeds: ['Website access'] } }] });
    const pdf = await ctx.http().get(`/api/v1/quotes/${q.id}/pdf`).set('Cookie', await cookie(SALES)).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(pdf.status).toBe(200);
    expect((await PDFDocument.load(pdf.body as Buffer)).getPageCount()).toBeGreaterThanOrEqual(2);

    expect((await post(SALES, `/api/v1/quotes/${q.id}/send`)).body).toMatchObject({ status: 'SENT' });
    const common = ((await get('ADMIN', '/api/v1/quote-templates')).body as QuoteTemplateView[]).find((t) => t.id === 'qt_common')!;
    const { id: _id, ...body } = common;
    await patch('ADMIN', '/api/v1/quote-templates/qt_common', { ...body, terms: [...common.terms, `Later term ${RUN}`] });
    expect((await ctx.prisma.quotation.findUniqueOrThrow({ where: { id: q.id } })).terms).toEqual(common.terms);
    await patch('ADMIN', '/api/v1/quote-templates/qt_common', body);
  });
});

describe('leads', () => {
  it('Pre-Sales adds a lead for any PM; a PM only for themselves; other roles cannot', async () => {
    const l = await lead();
    const client = await ctx.prisma.client.findUniqueOrThrow({ where: { id: l.clientId } });
    expect(client).toMatchObject({ status: 'LEAD', pmId: await ctx.userId(AS.PM_OWN) });
    const opts = (await get(SALES, '/api/v1/quote-clients')).body as QuoteClientOption[];
    const mine = opts.find((o) => o.id === l.clientId)!;
    expect(mine).toMatchObject({ isLead: true, contacts: [{ id: l.contactId, label: expect.any(String) }] });
    expect(JSON.stringify(opts)).not.toContain(l.email);

    const body = (pmId: string) => ({ companyName: `PM Lead ${RUN}`, market: 'AU', pmId, contact: { name: 'Pat', email: `pat.${RUN}@lead.example` } });
    expect((await post('PM_OWN', '/api/v1/leads', body(await ctx.userId(AS.PM_OTHER)))).status).toBe(403);
    expect((await post('PM_OWN', '/api/v1/leads', body(await ctx.userId(AS.PM_OWN)))).status).toBe(201);
    for (const who of OTHERS) expect((await post(who, '/api/v1/leads', body(await ctx.userId(AS.PM_OWN)))).status, who).toBe(403);
    // A PM picks only from their own clients; Pre-Sales from every client.
    const pmOther = (await get('PM_OTHER', '/api/v1/quote-clients')).body as QuoteClientOption[];
    expect(pmOther.some((o) => o.id === l.clientId)).toBe(false);
  });
});

describe('quotations', () => {
  it('Pre-Sales makes one, totals and GST are worked out, prices stay with Admin, the PM and the maker', async () => {
    const l = await lead();
    const res = await post(SALES, '/api/v1/quotes', { clientId: l.clientId, contactId: l.contactId, currency: 'INR', items, notes: 'Call me on +91 98200 55555' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const q = res.body as QuoteView;
    expect(q).toMatchObject({ status: 'DRAFT', isLead: true, gstPercent: '18', subtotal: '75000.50', tax: '13500.09', total: '88500.59', can: ['EDIT', 'SEND', 'CANCEL'] });
    expect(q.number).toMatch(/^Q-\d{4,}$/);
    expect(q.notes).toContain('[phone hidden]');
    expect(new Date(q.validUntil).getTime()).toBeGreaterThan(Date.now() + 28 * 86_400_000);

    // Prices: the maker, the client's PM and Admin. Sales management sees the
    // quotation, not the prices; another executive does not see it (PRD 4.8, sales-team.api.test).
    for (const who of [SALES, 'PM_OWN', 'ADMIN']) {
      const seen = (await get(who, `/api/v1/quotes/${q.id}`)).body as QuoteView;
      expect(seen.total, who).toBe('88500.59');
      expect(seen.items[1]!.price, who).toBe('45000.50');
    }
    const other = (await get(MGR, `/api/v1/quotes/${q.id}`)).body as QuoteView;
    expect(other).toMatchObject({ number: q.number, status: 'DRAFT', can: [] });
    expect(JSON.stringify(other)).not.toMatch(/88500|75000|45000|30000/);
    expect((await get(MGR, `/api/v1/quotes/${q.id}/pdf`)).status).toBe(403);
    expect((await patch(MGR, `/api/v1/quotes/${q.id}`, { notes: 'x' })).status).toBe(403);
    expect((await get(SALES2, `/api/v1/quotes/${q.id}`)).status).toBe(404);
    expect((await get(SALES2, `/api/v1/quotes/${q.id}/pdf`)).status).toBe(404);
    expect((await patch(SALES2, `/api/v1/quotes/${q.id}`, { notes: 'x' })).status).toBe(404);
    // Another PM, and roles without quotations, see nothing.
    expect((await get('PM_OTHER', `/api/v1/quotes/${q.id}`)).status).toBe(404);
    expect(((await get('PM_OTHER', '/api/v1/quotes')).body as QuoteView[]).some((x) => x.id === q.id)).toBe(false);
    for (const who of OTHERS) {
      expect((await get(who, '/api/v1/quotes')).status, who).toBe(403);
      expect((await get(who, `/api/v1/quotes/${q.id}`)).status, who).toBe(403);
      expect((await post(who, '/api/v1/quotes', { clientId: l.clientId, currency: 'INR', items })).status, who).toBe(403);
    }

    // Editing a draft replaces the services and works the totals out again; no GST when turned off.
    const ed = await patch(SALES, `/api/v1/quotes/${q.id}`, { gst: false, items: [items[0]] });
    expect(ed.status, JSON.stringify(ed.body)).toBe(200);
    expect(ed.body).toMatchObject({ gstPercent: null, subtotal: '30000.00', tax: '0.00', total: '30000.00' });
    await patch(SALES, `/api/v1/quotes/${q.id}`, { gst: true, items });

    // The PDF.
    const pdf = await ctx.http().get(`/api/v1/quotes/${q.id}/pdf`).set('Cookie', await cookie(SALES)).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect((pdf.body as Buffer).length).toBeGreaterThan(1500);
  });

  it('sends once to the contact by id; a reply marks it replied; won makes the lead a client', async () => {
    const l = await lead();
    const q = (await post(SALES, '/api/v1/quotes', { clientId: l.clientId, currency: 'INR', items })).body as QuoteView;
    // Needs a contact first; the contact must have an email and belong to this client.
    expect((await post(SALES, `/api/v1/quotes/${q.id}/send`)).status).toBe(400);
    const other = await lead();
    expect((await patch(SALES, `/api/v1/quotes/${q.id}`, { contactId: other.contactId })).status).toBe(400);
    await patch(SALES, `/api/v1/quotes/${q.id}`, { contactId: l.contactId });
    expect((await post(MGR, `/api/v1/quotes/${q.id}/send`)).status).toBe(403);
    expect((await post(SALES2, `/api/v1/quotes/${q.id}/send`)).status).toBe(404);

    const before = gmail.sent.length;
    const sent = await post(SALES, `/api/v1/quotes/${q.id}/send`);
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    expect(sent.body).toMatchObject({ status: 'SENT', sentAt: expect.any(String), sentByName: 'Quinn Sales', can: ['WON', 'LOST', 'CANCEL'] });
    expect(gmail.sent.length).toBe(before + 1);
    const mail = gmail.sent.at(-1)!;
    const parsed = parseGmailMessage({ id: mail.id, threadId: mail.threadId, payload: mimeToGmailPayload(mail.raw) });
    expect(parsed.to).toEqual([{ name: null, address: l.email }]);
    expect(parsed.subject).toBe(`Quotation ${q.number} from SySpree Digital`);
    expect(parsed.text).toContain('Dear Lena Lead');
    expect(mail.raw).toContain('.pdf');
    expect((await post(SALES, `/api/v1/quotes/${q.id}/send`)).status).toBe(422);
    expect(gmail.sent.length).toBe(before + 1);
    // It sits in the client's email thread.
    const row = await ctx.prisma.quotation.findUniqueOrThrow({ where: { id: q.id } });
    expect((await ctx.prisma.communication.findUniqueOrThrow({ where: { id: row.communicationId! } })).clientId).toBe(l.clientId);

    // The client writes back: replied, and the maker is told.
    const sim = await post('ADMIN', '/api/v1/dev/inbox/simulate', { channel: 'EMAIL', from: l.email, subject: `Re: Quotation ${q.number}`, body: 'Looks good, can we talk on Monday?' });
    expect(sim.status, JSON.stringify(sim.body)).toBe(201);
    const after = (await get(SALES, `/api/v1/quotes/${q.id}`)).body as QuoteView;
    expect(after).toMatchObject({ status: 'REPLIED', repliedAt: expect.any(String) });
    const told = await ctx.prisma.notification.findMany({ where: { user: { email: SALES }, kind: 'QUOTE', link: `/quotes/${q.id}` } });
    expect(told.map((t) => t.title)).toEqual([expect.stringContaining('replied to quotation')]);

    const won = await post(SALES, `/api/v1/quotes/${q.id}/won`);
    expect(won.body).toMatchObject({ status: 'WON', isLead: false, can: [] });
    expect((await ctx.prisma.client.findUniqueOrThrow({ where: { id: l.clientId } })).status).toBe('ACTIVE');
    expect((await post(SALES, `/api/v1/quotes/${q.id}/lost`, { reason: 'x' })).status).toBe(422);
  });

  it('the PM quotes their own clients only; lost needs a reason; cancel closes it', async () => {
    const own = await ctx.prisma.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } });
    const res = await post('PM_OWN', '/api/v1/quotes', { clientId: own.id, currency: 'USD', gst: false, items: [items[0]] });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const q = res.body as QuoteView;
    expect([403, 404]).toContain((await post('PM_OTHER', '/api/v1/quotes', { clientId: own.id, currency: 'USD', items })).status);
    expect((await get('PM_OTHER', `/api/v1/quotes/${q.id}`)).status).toBe(404);
    // Sales management sees it without prices and cannot act on it; an executive does not see it.
    expect((await get(SALES, `/api/v1/quotes/${q.id}`)).status).toBe(404);
    const seen = (await get(MGR, `/api/v1/quotes/${q.id}`)).body as QuoteView;
    expect(seen.total).toBeUndefined();
    expect((await post(MGR, `/api/v1/quotes/${q.id}/cancel`)).status).toBe(403);
    // Admin may act on any quotation.
    await ctx.prisma.quotation.update({ where: { id: q.id }, data: { status: 'SENT', sentAt: new Date() } });
    expect((await post('ADMIN', `/api/v1/quotes/${q.id}/lost`, {})).status).toBe(400);
    expect((await post('ADMIN', `/api/v1/quotes/${q.id}/lost`, { reason: 'Went with a cheaper agency' })).body).toMatchObject({ status: 'LOST', lostReason: 'Went with a cheaper agency' });
    const draft = (await post('PM_OWN', '/api/v1/quotes', { clientId: own.id, currency: 'INR', items: [items[0]] })).body as QuoteView;
    expect((await post('PM_OWN', `/api/v1/quotes/${draft.id}/cancel`)).body).toMatchObject({ status: 'CANCELLED' });
    expect((await patch('PM_OWN', `/api/v1/quotes/${draft.id}`, { notes: 'x' })).status).toBe(422);
  });
});

describe('3-day reminders', () => {
  it('reach only the ticked people, every 3 days, until the client replies', async () => {
    const l = await lead();
    const q = (await post(SALES, '/api/v1/quotes', { clientId: l.clientId, contactId: l.contactId, currency: 'INR', items })).body as QuoteView;
    await post(SALES, `/api/v1/quotes/${q.id}/send`);
    const day = (d: string) => new Date(`${d}T04:30:00Z`); // 10:00 IST
    await ctx.prisma.quotation.update({ where: { id: q.id }, data: { sentAt: new Date('2031-05-01T06:00:00Z') } });
    // Other test files may have ticked people of their own, so this counts one holder's alerts and checks
    // that everyone reminded is ticked.
    const all = () => ctx.prisma.notification.findMany({ where: { kind: 'QUOTE', link: `/quotes/${q.id}`, title: { contains: 'no reply yet' } }, include: { user: { select: { email: true, extraAccess: true } } } });
    const mine = async () => (await all()).filter((a) => a.user.email === FOLLOW);

    await sendQuoteFollowups(ctx.prisma, day('2031-05-03'));
    expect(await all()).toEqual([]);
    const r = await sendQuoteFollowups(ctx.prisma, day('2031-05-04'));
    expect(r.reminded).toBeGreaterThanOrEqual(1);
    let alerts = await mine();
    expect(alerts.map((a) => a.user.email)).toEqual([FOLLOW]);
    expect((await all()).filter((a) => !a.user.extraAccess.includes('quote.followup'))).toEqual([]);
    expect(alerts[0]!.title).toBe(`Quotation ${q.number} to ${l.companyName}: 3 days, no reply yet`);
    // Same day again, and the next two days: nothing new.
    await sendQuoteFollowups(ctx.prisma, day('2031-05-04'));
    await sendQuoteFollowups(ctx.prisma, day('2031-05-06'));
    expect((await mine()).length).toBe(1);
    await sendQuoteFollowups(ctx.prisma, day('2031-05-07'));
    alerts = await mine();
    expect(alerts.map((a) => a.title)).toEqual(expect.arrayContaining([expect.stringContaining(': 6 days, no reply yet')]));

    // The reminder holder lists quotations without prices and cannot make them.
    const list = (await get(FOLLOW, '/api/v1/quotes')).body as QuoteView[];
    expect(list.find((x) => x.id === q.id)).toMatchObject({ status: 'SENT' });
    expect(list.find((x) => x.id === q.id)!.total).toBeUndefined();
    expect((await post(FOLLOW, '/api/v1/quotes', { clientId: l.clientId, currency: 'INR', items })).status).toBe(403);

    // A reply (even one linked later) stops the reminders.
    await ctx.prisma.communication.create({
      data: { channel: 'EMAIL', direction: 'INBOUND', externalId: `q-reply-${RUN}`, threadKey: `q-thread-${RUN}`, clientId: l.clientId, fromEnc: Buffer.from('x'), bodyMasked: 'ok', bodyEnc: Buffer.from('x'), attachments: [], sentAt: new Date('2031-05-08T05:00:00Z'), triageState: 'DISMISSED' },
    });
    const later = await sendQuoteFollowups(ctx.prisma, day('2031-05-10'));
    expect(later.replied).toBeGreaterThanOrEqual(1);
    expect((await mine()).length).toBe(2);
    expect((await ctx.prisma.quotation.findUniqueOrThrow({ where: { id: q.id } })).status).toBe('REPLIED');
  });
});
