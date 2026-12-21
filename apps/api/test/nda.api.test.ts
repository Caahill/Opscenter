// NDA requests (21 Dec 2026): the client's PM or the director (Admin) asks; the NDA maker (Extra
// access "Makes NDAs") uploads the PDF; whoever asked approves and it is emailed to the picked client
// contact. Also: "Whole MIS" lets one person see every team's MIS. Invented data only.
import { FakeGmailClient, mimeToGmailPayload, parseGmailMessage } from '@opshub/integrations';
import type { NdaView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GMAIL } from '../src/inbox/providers';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let gmail: FakeGmailClient;
const MAKER = `nda.maker.${RUN}@dev.local`;
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const PDF = Buffer.from('%PDF-1.4\n% invented test NDA\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
const upload = async (who: string, id: string, file = PDF) =>
  ctx.http().post(`/api/v1/ndas/${id}/file`).set('Cookie', await cookie(who)).attach('file', file, { filename: 'nda.pdf', contentType: 'application/pdf' });

let n = 0;
async function client() {
  n++;
  const c = (await post('PM_OWN', '/api/v1/clients', { companyName: `NDA Co ${RUN} ${n}`, market: 'IN' })).body as { id: string };
  const contact = (await post('PM_OWN', `/api/v1/clients/${c.id}/contacts`, { role: 'DECISION_MAKER', name: 'Dee Signer', email: `dee.${RUN}.${n}@nda.example` })).body as { id: string };
  const noEmail = (await post('PM_OWN', `/api/v1/clients/${c.id}/contacts`, { role: 'MARKETING', name: 'No Mail', phone: '+919800000000' })).body as { id: string };
  return { clientId: c.id, contactId: contact.id, noEmailId: noEmail.id, address: `dee.${RUN}.${n}@nda.example` };
}

beforeAll(async () => {
  ctx = await startApp();
  gmail = ctx.app.get(GMAIL);
  const team = await ctx.prisma.team.findFirstOrThrow({ where: { department: 'CONTENT' } }).catch(() => ctx.prisma.team.findFirstOrThrow());
  await ctx.prisma.user.create({ data: { email: MAKER, name: 'Nick Maker', roles: ['TEAM_MEMBER'], teamId: team.id, extraAccess: ['nda.make'] } });
});
afterAll(async () => ctx?.close());

describe('NDA requests', () => {
  it('the PM asks, the maker uploads, whoever asked approves, and it is emailed once to the contact', async () => {
    const s = await client();
    // Only a contact of this client with an email.
    expect((await post('PM_OWN', `/api/v1/clients/${s.clientId}/ndas`, { contactId: s.noEmailId })).status).toBe(400);
    const res = await post('PM_OWN', `/api/v1/clients/${s.clientId}/ndas`, { contactId: s.contactId, note: 'Mutual NDA, 2 years' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const r = res.body as NdaView;
    expect(r).toMatchObject({ status: 'REQUESTED', contactLabel: expect.any(String), can: expect.arrayContaining(['CANCEL']) });
    expect(JSON.stringify(r)).not.toContain(s.address);

    // The maker is told and sees it; they upload a real PDF only.
    const alerts = await ctx.prisma.notification.findMany({ where: { user: { email: MAKER }, kind: 'NDA' } });
    expect(alerts.some((a) => a.title.startsWith('NDA needed') && a.link === `/ndas/${r.id}`)).toBe(true);
    expect(((await get(MAKER, '/api/v1/ndas')).body as NdaView[]).some((x) => x.id === r.id)).toBe(true);
    expect((await upload(MAKER, r.id, Buffer.from('not a pdf'))).status).toBe(400);
    for (const who of ['PM_OWN', 'TEAM_MEMBER', 'ACCOUNTS']) expect([403, 404], who).toContain((await upload(who, r.id)).status);
    const up = await upload(MAKER, r.id);
    expect(up.status, JSON.stringify(up.body)).toBe(200);
    expect(up.body).toMatchObject({ status: 'AWAITING_APPROVAL', uploadedByName: 'Nick Maker' });

    // Whoever asked checks and sends it back once, then approves the corrected one.
    expect(((await get('PM_OWN', `/api/v1/ndas/${r.id}`)).body as NdaView).can).toEqual(expect.arrayContaining(['APPROVE', 'CHANGES']));
    expect((await get('PM_OWN', `/api/v1/ndas/${r.id}/file`)).headers['content-type']).toContain('application/pdf');
    expect((await post('PM_OWN', `/api/v1/ndas/${r.id}/changes`, { note: 'Make it 3 years' })).body).toMatchObject({ status: 'REQUESTED', changeNote: 'Make it 3 years' });
    expect((await ctx.prisma.notification.findMany({ where: { user: { email: MAKER }, title: { startsWith: 'NDA needs changes' } } })).length).toBe(1);
    await upload(MAKER, r.id);
    // The maker cannot approve their own NDA; another PM cannot either.
    expect((await post(MAKER, `/api/v1/ndas/${r.id}/approve`)).status).toBe(403);
    expect([403, 404]).toContain((await post('PM_OTHER', `/api/v1/ndas/${r.id}/approve`)).status);
    const before = gmail.sent.length;
    const ok = await post('PM_OWN', `/api/v1/ndas/${r.id}/approve`);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ status: 'SENT', sentAt: expect.any(String) });
    expect(gmail.sent.length).toBe(before + 1);
    const sent = gmail.sent.at(-1)!;
    const parsed = parseGmailMessage({ id: sent.id, threadId: sent.threadId, payload: mimeToGmailPayload(sent.raw) });
    expect(parsed.to).toEqual([{ name: null, address: s.address }]);
    expect(parsed.subject).toBe('Non-Disclosure Agreement from SySpree Digital');
    expect(sent.raw).toContain('.pdf');
    expect((await post('PM_OWN', `/api/v1/ndas/${r.id}/approve`)).status).toBe(422);
    expect(gmail.sent.length).toBe(before + 1);
    expect((await ctx.prisma.notification.findMany({ where: { user: { email: MAKER }, title: { startsWith: 'NDA sent' } } })).length).toBe(1);
  });

  it('the director (Admin) can ask for any client; others cannot ask or see', async () => {
    const s = await client();
    const r = (await post('ADMIN', `/api/v1/clients/${s.clientId}/ndas`, { contactId: s.contactId })).body as NdaView;
    expect(r.status).toBe('REQUESTED');
    for (const who of ['TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS', 'HR']) {
      expect((await post(who, `/api/v1/clients/${s.clientId}/ndas`, { contactId: s.contactId })).status, who).toBe(403);
      expect((await get(who, '/api/v1/ndas')).status, who).toBe(403);
    }
    // Another PM cannot ask for this client and does not see its NDAs.
    expect([403, 404]).toContain((await post('PM_OTHER', `/api/v1/clients/${s.clientId}/ndas`, { contactId: s.contactId })).status);
    expect(((await get('PM_OTHER', '/api/v1/ndas')).body as NdaView[]).some((x) => x.id === r.id)).toBe(false);
    expect((await get('PM_OTHER', `/api/v1/ndas/${r.id}`)).status).toBe(404);
    // The client's PM sees it; the maker cannot ask (only make).
    expect((await get('PM_OWN', `/api/v1/ndas/${r.id}`)).status).toBe(200);
    expect((await post(MAKER, `/api/v1/clients/${s.clientId}/ndas`, { contactId: s.contactId })).status).toBe(403);
    // Whoever asked cancels.
    expect((await post('ADMIN', `/api/v1/ndas/${r.id}/cancel`)).body).toMatchObject({ status: 'CANCELLED' });
    expect((await upload(MAKER, r.id)).status).toBe(422);
  });
});

describe('Whole MIS (Extra access)', () => {
  it('lets one person see every team in Team MIS; without it they see nothing', async () => {
    const email = `whole.mis.${RUN}@dev.local`;
    const u = await ctx.prisma.user.create({ data: { email, name: 'Whole Mis', roles: ['PM'] } });
    const q = '/api/v1/mis/team?from=2031-03-03&to=2031-03-08';
    expect((await get(email, q)).status).toBe(403);
    await ctx.prisma.user.update({ where: { id: u.id }, data: { extraAccess: ['mis.read'] } });
    const res = await get(email, q);
    expect(res.status).toBe(200);
    const people = (res.body as { people: Array<{ name: string }> }).people.map((p) => p.name);
    // Every active person, across teams: the SEO member and the Team Leader of another team alike.
    const all = await ctx.prisma.user.count({ where: { active: true } });
    expect(people.length).toBe(all);
    expect((await get(email, `/api/v1/mis/export?from=2031-03-03&to=2031-03-08`)).status).toBe(200);
  });
});
