// Social Media Tracker (PRD 1.5): posts move through Content plan, Checklist, Plan approval (client),
// Design, Internal review, Creative approval (client), Approved and Scheduled / Posted. Admin, PMs on
// their own clients, the Social Media team and people given social.tracker.
import type { SocialMonthView, SocialPostView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let demoId = '';
let otherClientId = '';
let designerId = '';
let reviewerId = '';
const DESIGNER = `designer.social.${RUN}@dev.local`;
const REVIEWER = `reviewer.social.${RUN}@dev.local`;
const OTHER_DESIGN = `other.design.${RUN}@dev.local`;
const MONTH = '2031-03';
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const patch = async (who: string, url: string, body: object) => ctx.http().patch(url).set('Cookie', await cookie(who)).send(body);
const del = async (who: string, url: string) => ctx.http().delete(url).set('Cookie', await cookie(who));

beforeAll(async () => {
  ctx = await startApp();
  const team = (d: 'SOCIAL_MEDIA' | 'GRAPHIC_DESIGN') => ctx.prisma.team.findFirstOrThrow({ where: { department: d } });
  const social = await team('SOCIAL_MEDIA');
  const design = await team('GRAPHIC_DESIGN');
  reviewerId = (await ctx.prisma.user.create({ data: { email: REVIEWER, name: 'Rita Reviewer', roles: ['TEAM_LEADER'], teamId: social.id } })).id;
  designerId = (await ctx.prisma.user.create({ data: { email: DESIGNER, name: 'Dina Designer', roles: ['TEAM_MEMBER'], teamId: design.id, extraAccess: ['social.tracker'] } })).id;
  await ctx.prisma.user.create({ data: { email: OTHER_DESIGN, name: 'Oscar Design', roles: ['TEAM_MEMBER'], teamId: design.id } });
  const pm = await ctx.prisma.user.findUniqueOrThrow({ where: { email: AS.PM_OWN } });
  demoId = (await ctx.prisma.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } })).id;
  await ctx.prisma.client.update({ where: { id: demoId }, data: { pmId: pm.id } });
  const pm2 = await ctx.prisma.user.findUniqueOrThrow({ where: { email: AS.PM_OTHER } });
  otherClientId = (await ctx.prisma.client.create({ data: { companyName: `Example Pty Ltd social ${RUN}`, market: 'AU', pmId: pm2.id } })).id;
});
afterAll(async () => ctx?.close());

async function newPost(who = REVIEWER, clientId = demoId, title = `Launch reel ${RUN}`) {
  const res = await post(who, '/api/v1/social', { month: MONTH, clientId, title, kind: 'REEL', designerId, reviewerId, dueDate: '2031-03-20', note: 'Brand colours only' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as SocialPostView;
}
const move = (who: string, id: string, to: string, note?: string) => post(who, `/api/v1/social/${id}/move`, note ? { to, note } : { to });

describe('social tracker: who may use it', () => {
  it('Admin, PMs, the Social Media team and people given it; nobody else', async () => {
    for (const who of ['ADMIN', 'PM_OWN', 'PM_OTHER', REVIEWER, DESIGNER]) {
      expect((await get(who, `/api/v1/social?month=${MONTH}`)).status, who).toBe(200);
    }
    for (const who of ['TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS', 'HR', OTHER_DESIGN]) {
      expect((await get(who, `/api/v1/social?month=${MONTH}`)).status, who).toBe(403);
      expect((await post(who, '/api/v1/social', { month: MONTH, clientId: demoId, title: 'x' })).status, who).toBe(403);
    }
  });

  it('shows a PM only their own clients, and keeps them from adding to others', async () => {
    const mine = await newPost('PM_OWN');
    const theirs = await newPost('ADMIN', otherClientId, `Other client post ${RUN}`);
    const own = (await get('PM_OWN', `/api/v1/social?month=${MONTH}`)).body as SocialMonthView;
    expect(own.posts.map((p) => p.id)).toContain(mine.id);
    expect(own.posts.map((p) => p.id)).not.toContain(theirs.id);
    expect(own.clients.map((c) => c.id)).not.toContain(otherClientId);
    expect((await post('PM_OWN', '/api/v1/social', { month: MONTH, clientId: otherClientId, title: 'Not mine' })).status).toBe(400);
    expect((await move('PM_OWN', theirs.id, 'CHECKLIST')).status).toBe(404);
    expect((await del('PM_OWN', `/api/v1/social/${theirs.id}`)).status).toBe(404);
    const team = (await get(REVIEWER, `/api/v1/social?month=${MONTH}`)).body as SocialMonthView;
    expect(team.posts.map((p) => p.id)).toEqual(expect.arrayContaining([mine.id, theirs.id]));
  });
});

describe('social tracker: the flow', () => {
  it('goes plan, checklist, client approval, design, review, client approval, approved, posted', async () => {
    const p = await newPost();
    expect(p).toMatchObject({ step: 'CONTENT_PLAN', clientName: 'Demo Co', kind: 'REEL', designerName: 'Dina Designer', reviewerName: 'Rita Reviewer', dueDate: '2031-03-20' });
    for (const [who, to] of [
      [REVIEWER, 'CHECKLIST'],
      [REVIEWER, 'PLAN_APPROVAL'],
      ['PM_OWN', 'DESIGN'],
      [DESIGNER, 'INTERNAL_REVIEW'],
      [REVIEWER, 'CREATIVE_APPROVAL'],
      ['PM_OWN', 'APPROVED'],
      [REVIEWER, 'POSTED'],
    ] as const) {
      const res = await move(who, p.id, to);
      expect(res.status, `${to}: ${JSON.stringify(res.body)}`).toBe(200);
      expect(res.body.step).toBe(to);
    }
    const done = (await get('ADMIN', `/api/v1/social?month=${MONTH}`)).body as SocialMonthView;
    const row = done.posts.find((x) => x.id === p.id)!;
    expect(row.history.map((h) => h.to)).toEqual(['CHECKLIST', 'PLAN_APPROVAL', 'DESIGN', 'INTERNAL_REVIEW', 'CREATIVE_APPROVAL', 'APPROVED', 'POSTED']);
    expect(row.history[2]?.byName).toBeTruthy();
  });

  it('sends back with a note: reviewer to design, client changes back to internal review', async () => {
    const p = await newPost();
    for (const to of ['CHECKLIST', 'PLAN_APPROVAL', 'DESIGN', 'INTERNAL_REVIEW']) expect((await move(REVIEWER, p.id, to)).status).toBe(200);

    const noNote = await move(REVIEWER, p.id, 'DESIGN');
    expect(noNote.status).toBe(400);
    expect(noNote.body.error.message).toContain('note');
    expect((await move(REVIEWER, p.id, 'DESIGN', 'Logo too small')).body.step).toBe('DESIGN');
    expect((await move(DESIGNER, p.id, 'INTERNAL_REVIEW')).status).toBe(200);
    expect((await move(REVIEWER, p.id, 'CREATIVE_APPROVAL')).status).toBe(200);

    const changes = await move('PM_OWN', p.id, 'INTERNAL_REVIEW', 'Client wants a brighter background');
    expect(changes.status).toBe(200);
    expect(changes.body.step).toBe('INTERNAL_REVIEW');
    expect((changes.body as SocialPostView).history.at(-1)).toMatchObject({ from: 'CREATIVE_APPROVAL', to: 'INTERNAL_REVIEW', note: 'Client wants a brighter background' });
  });

  it('refuses skipping steps or going somewhere the flow does not go', async () => {
    const p = await newPost();
    for (const to of ['DESIGN', 'APPROVED', 'POSTED', 'INTERNAL_REVIEW']) {
      expect((await move(REVIEWER, p.id, to, 'skip')).status, to).toBe(422);
    }
    expect((await move(REVIEWER, p.id, 'CHECKLIST')).status).toBe(200);
    expect((await move(REVIEWER, p.id, 'CREATIVE_APPROVAL')).status).toBe(422);
  });

  it('edits, deletes, and carries unposted posts into the next month', async () => {
    const p = await newPost();
    const edited = await patch(REVIEWER, `/api/v1/social/${p.id}`, { title: `Festive static ${RUN}`, kind: 'STATIC', postOn: '2031-03-28' });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect(edited.body).toMatchObject({ kind: 'STATIC', postOn: '2031-03-28' });

    const next = (await get(REVIEWER, '/api/v1/social?month=2031-04')).body as SocialMonthView;
    expect(next.posts.find((x) => x.id === p.id)?.month).toBe(MONTH);

    expect((await del(REVIEWER, `/api/v1/social/${p.id}`)).status).toBe(200);
    expect(((await get(REVIEWER, `/api/v1/social?month=${MONTH}`)).body as SocialMonthView).posts.map((x) => x.id)).not.toContain(p.id);
  });

  it('ticks and unticks the monthly report per client', async () => {
    const on = await post(REVIEWER, '/api/v1/social/report', { clientId: demoId, month: MONTH, sent: true });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    expect((on.body as SocialMonthView).reports.find((r) => r.clientId === demoId)?.sentByName).toBe('Rita Reviewer');
    // Ticking twice keeps one.
    expect((await post(REVIEWER, '/api/v1/social/report', { clientId: demoId, month: MONTH, sent: true })).status).toBe(200);
    expect(await ctx.prisma.socialReport.count({ where: { clientId: demoId, month: MONTH } })).toBe(1);
    expect((await post('PM_OWN', '/api/v1/social/report', { clientId: otherClientId, month: MONTH, sent: true })).status).toBe(404);
    const off = await post('PM_OWN', '/api/v1/social/report', { clientId: demoId, month: MONTH, sent: false });
    expect((off.body as SocialMonthView).reports.find((r) => r.clientId === demoId)).toBeUndefined();
  });

  it('masks notes for the team and keeps them for Admin and the PM', async () => {
    const p = await newPost('PM_OWN', demoId, `Notes post ${RUN}`);
    await patch('PM_OWN', `/api/v1/social/${p.id}`, { note: 'Call +91 98200 12345 before posting' });
    const find = async (who: string) => ((await get(who, `/api/v1/social?month=${MONTH}`)).body as SocialMonthView).posts.find((x) => x.id === p.id)!;
    expect((await find('ADMIN')).note).toContain('98200 12345');
    expect((await find(REVIEWER)).note).not.toContain('98200 12345');
  });
});
