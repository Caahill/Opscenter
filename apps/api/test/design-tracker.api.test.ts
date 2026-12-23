// Design Tracker (asked for by Vedika on 23 Dec 2026): the reviewer sends content to the designer, the
// designer sends the design back, the client's changes go to the reviewer first and then to the
// designer. Each handover alerts the other one at once (only those two), design work that is not a
// post starts at Design, and the daily reminder lists work waiting on you or on the other one for over
// a day. Invented data only.
import { sendSocialReminders } from '@opshub/db';
import { designColumn, type SocialMonthView, type SocialPostView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let clientId = '';
let designerId = '';
let reviewerId = '';
let pmId = '';
const DESIGNER = `bee.design.${RUN}@dev.local`;
const REVIEWER = `sam.review.${RUN}@dev.local`;
const MONTH = '2033-06';
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const move = (who: string, id: string, to: string, note?: string) => post(who, `/api/v1/social/${id}/move`, note ? { to, note } : { to });
const handovers = (userId: string) => ctx.prisma.notification.findMany({ where: { userId, kind: 'SOCIAL_HANDOVER' }, orderBy: { createdAt: 'asc' } });
/** An instant at the given IST day and hour. */
const istAt = (ymd: string, hour: number) => new Date(`${ymd}T${String(hour).padStart(2, '0')}:05:00+05:30`);

beforeAll(async () => {
  ctx = await startApp();
  const social = await ctx.prisma.team.findFirstOrThrow({ where: { department: 'SOCIAL_MEDIA' } });
  // Reminders at 8 pm, an hour no other test uses.
  reviewerId = (await ctx.prisma.user.create({ data: { email: REVIEWER, name: 'Sam Review', roles: ['TEAM_LEADER'], teamId: social.id, socialRemindHour: 20 } })).id;
  designerId = (await ctx.prisma.user.create({ data: { email: DESIGNER, name: 'Bee Design', roles: ['TEAM_MEMBER'], teamId: social.id, socialRemindHour: 20 } })).id;
  pmId = (await ctx.prisma.user.findUniqueOrThrow({ where: { email: AS.PM_OWN } })).id;
  clientId = (await ctx.prisma.client.create({ data: { companyName: `Demo Co design ${RUN}`, market: 'IN', pmId } })).id;
});
afterAll(async () => ctx?.close());

async function newPost(title: string) {
  const res = await post(REVIEWER, '/api/v1/social', { month: MONTH, clientId, title, kind: 'STATIC', designerId, reviewerId, dueDate: '2033-06-20' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as SocialPostView;
}

describe('design tracker: handovers between the designer and the reviewer', () => {
  it('alerts the other one at each handover, and changes from the client go through the reviewer', async () => {
    const p = await newPost(`Monsoon post ${RUN}`);
    for (const to of ['CHECKLIST', 'PLAN_APPROVAL', 'DESIGN']) expect((await move(REVIEWER, p.id, to)).status, to).toBe(200);
    let d = await handovers(designerId);
    expect(d.map((n) => n.title)).toEqual([`New content for you: Demo Co design ${RUN} - Monsoon post ${RUN}`]);
    expect(d[0]?.link).toBe(`/design?month=${MONTH}`);

    // The designer sends it: the reviewer hears, by first name on the button.
    expect((await move(DESIGNER, p.id, 'INTERNAL_REVIEW')).status).toBe(200);
    let r = await handovers(reviewerId);
    expect(r.at(-1)?.title).toBe(`Design ready for you: Demo Co design ${RUN} - Monsoon post ${RUN}`);
    expect(r.at(-1)?.body).toBe('Bee Design sent it to you.');

    expect((await move(REVIEWER, p.id, 'CREATIVE_APPROVAL')).status).toBe(200);
    d = await handovers(designerId);
    expect(d.at(-1)?.title).toContain('Sent to the client');

    // The client asks for changes: back to the reviewer first (with a phone number in it, masked).
    expect((await move('PM_OWN', p.id, 'INTERNAL_REVIEW', 'Brighter colours, call +91 98200 12345')).status).toBe(200);
    r = await handovers(reviewerId);
    expect(r.at(-1)?.title).toContain('Client asked for changes');
    expect(r.at(-1)?.body).toContain('Brighter colours');
    expect(r.at(-1)?.body).not.toContain('98200 12345');
    expect(r.at(-1)?.body).toContain('Send it to Bee Design with the changes.');

    // The reviewer sends the changes to the designer: the post lands in her Changes column.
    const sent = await move(REVIEWER, p.id, 'DESIGN', 'Brighter colours please');
    expect(sent.status).toBe(200);
    expect(designColumn(sent.body as SocialPostView)).toBe('CHANGES');
    d = await handovers(designerId);
    expect(d.at(-1)?.title).toBe(`Changes for you: Demo Co design ${RUN} - Monsoon post ${RUN}`);
    expect(d.at(-1)?.body).toBe('Sam Review: Brighter colours please');

    expect((await move(DESIGNER, p.id, 'INTERNAL_REVIEW')).status).toBe(200);
    expect((await handovers(reviewerId)).at(-1)?.title).toContain('Changes done');
    expect((await move(REVIEWER, p.id, 'CREATIVE_APPROVAL')).status).toBe(200);
    // The PM logs the client's yes: both hear (whoever moves it is never told about their own move).
    expect((await move('PM_OWN', p.id, 'APPROVED')).status).toBe(200);
    expect((await handovers(reviewerId)).at(-1)?.title).toContain('Client approved');
    expect((await handovers(designerId)).at(-1)?.title).toContain('Client approved your design');

    // Only the two of them: nobody hears about their own move, and the PM hears nothing.
    expect((await handovers(pmId)).filter((n) => n.title.includes(`Monsoon post ${RUN}`))).toHaveLength(0);
    expect((await handovers(reviewerId)).filter((n) => n.title.includes('Sent to the client'))).toHaveLength(0);
  });
});

describe('design tracker: design work that is not a post', () => {
  it('starts at Design with the designer alerted, needs a due date, and stays out of monthly posts', async () => {
    const base = { month: MONTH, clientId, title: `Ads banner set ${RUN}`, kind: 'BANNER', designerId, reviewerId, designRequest: true };
    const noDue = await post(REVIEWER, '/api/v1/social', base);
    expect(noDue.status).toBe(400);
    expect(JSON.stringify(noDue.body)).toContain('due date');

    const made = await post(REVIEWER, '/api/v1/social', { ...base, dueDate: '2033-06-10' });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const r = made.body as SocialPostView;
    expect(r).toMatchObject({ step: 'DESIGN', designRequest: true, kind: 'BANNER' });
    expect(designColumn(r)).toBe('NEW');
    expect((await handovers(designerId)).at(-1)?.title).toBe(`New design request: Demo Co design ${RUN} - Ads banner set ${RUN}`);

    // The designer sees it on the same month view the Design Tracker reads.
    const view = (await get(DESIGNER, `/api/v1/social?month=${MONTH}`)).body as SocialMonthView;
    expect(view.posts.find((x) => x.id === r.id)?.designRequest).toBe(true);
    // A normal post is still a post.
    expect(view.posts.filter((x) => !x.designRequest).length).toBeGreaterThan(0);
  });

  it('is still closed to people without the tracker', async () => {
    const res = await post('TEAM_MEMBER', '/api/v1/social', { month: MONTH, clientId, title: 'x', kind: 'BANNER', designRequest: true, dueDate: '2033-06-10' });
    expect(res.status).toBe(403);
  });
});

describe('design tracker: daily reminders for each other', () => {
  it('lists work waiting on you, or sitting with the other one, for over a day', async () => {
    const waiting = await newPost(`Waiting post ${RUN}`);
    for (const to of ['CHECKLIST', 'PLAN_APPROVAL', 'DESIGN']) expect((await move(REVIEWER, waiting.id, to)).status).toBe(200);
    // Due far ahead, so only the waiting rule can bring it up; it reached Design three days ago.
    await ctx.prisma.socialPost.update({ where: { id: waiting.id }, data: { dueDate: new Date('2033-06-30'), stepAt: istAt('2033-06-03', 11) } });

    const out = await sendSocialReminders(ctx.prisma, istAt('2033-06-06', 20));
    expect(out.notified).toBeGreaterThanOrEqual(2);
    const today = (userId: string) => ctx.prisma.notification.findFirstOrThrow({ where: { userId, dedupeKey: `social:${userId}:2033-06-06` } });
    expect((await today(designerId)).body).toContain(`Waiting post ${RUN} - Design, waiting on you since 3 Jun`);
    expect((await today(reviewerId)).body).toContain(`Waiting post ${RUN} - with Bee Design since 3 Jun`);
  });
});

describe('design tracker: files shared on a post', () => {
  it('lets the designer and the reviewer share files, tells the other one, and keeps them to who can see the post', async () => {
    const p = await newPost(`Diwali post ${RUN}`);
    const up = async (who: string, name: string) =>
      ctx.http().post(`/api/v1/social/${p.id}/files`).set('Cookie', await cookie(who)).attach('file', Buffer.from(`design ${RUN}`), name);

    // The reviewer adds the brief: only the designer hears.
    const brief = await up(REVIEWER, 'brief.txt');
    expect(brief.status, JSON.stringify(brief.body)).toBe(201);
    const withBrief = brief.body as SocialPostView;
    expect(withBrief.files.map((f) => [f.fileName, f.uploadedByName])).toEqual([['brief.txt', 'Sam Review']]);
    expect((await handovers(designerId)).at(-1)).toMatchObject({ title: `New file: Demo Co design ${RUN} - Diwali post ${RUN}`, body: 'Sam Review added brief.txt.', link: `/design?month=${MONTH}` });

    // The designer adds the design: the reviewer hears, and both see both files on the month view.
    expect((await up(DESIGNER, 'diwali-v1.png')).status).toBe(201);
    expect((await handovers(reviewerId)).at(-1)?.body).toBe('Bee Design added diwali-v1.png.');
    const view = (await get(DESIGNER, `/api/v1/social?month=${MONTH}`)).body as SocialMonthView;
    const files = view.posts.find((x) => x.id === p.id)!.files;
    expect(files.map((f) => f.fileName)).toEqual(['brief.txt', 'diwali-v1.png']);

    // Download: the PM of the client can, a PM of another client cannot even find it.
    const fileId = files[0]!.id;
    const dl = await get('PM_OWN', `/api/v1/social/files/${fileId}`);
    expect(dl.status).toBe(200);
    expect(String(dl.headers['content-disposition'])).toContain('brief.txt');
    expect((await get('PM_OTHER', `/api/v1/social/files/${fileId}`)).status).toBe(404);
    expect((await get('TEAM_MEMBER', `/api/v1/social/files/${fileId}`)).status).toBe(403);

    // No file: 400. Only the one who added a file (or the Social Media team) takes it off.
    expect((await ctx.http().post(`/api/v1/social/${p.id}/files`).set('Cookie', await cookie(DESIGNER))).status).toBe(400);
    expect((await ctx.http().delete(`/api/v1/social/files/${fileId}`).set('Cookie', await cookie('PM_OWN'))).status).toBe(403);
    expect((await ctx.http().delete(`/api/v1/social/files/${fileId}`).set('Cookie', await cookie(REVIEWER))).status).toBe(200);
    const after = (await get(REVIEWER, `/api/v1/social?month=${MONTH}`)).body as SocialMonthView;
    expect(after.posts.find((x) => x.id === p.id)!.files.map((f) => f.fileName)).toEqual(['diwali-v1.png']);

    // Deleting the post takes its files with it.
    expect((await ctx.http().delete(`/api/v1/social/${p.id}`).set('Cookie', await cookie(REVIEWER))).status).toBe(200);
    expect(await ctx.prisma.socialAttachment.count({ where: { postId: p.id } })).toBe(0);
  });
});
