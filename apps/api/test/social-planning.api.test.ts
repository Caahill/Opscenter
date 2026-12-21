// Social Media planning (21 Dec 2026): a month's posts are planned from the 15th to the last day of
// the month before; client-approved posts are scheduled the same day; client requests are logged on
// a post and the team is told; each person picks when their daily reminder comes. Invented data only.
import { sendSocialReminders } from '@opshub/db';
import { socialFlags, socialWindow, type SocialPostView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let clientId = '';
let designerId = '';
let leaderId = '';
const DESIGNER = `designer.plan.${RUN}@dev.local`;
const LEADER = `leader.plan.${RUN}@dev.local`;
const MONTH = '2032-01';
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const patch = async (who: string, url: string, body: object) => ctx.http().patch(url).set('Cookie', await cookie(who)).send(body);
const put = async (who: string, url: string, body: object) => ctx.http().put(url).set('Cookie', await cookie(who)).send(body);
/** An instant at the given IST day and hour. */
const istAt = (ymd: string, hour: number) => new Date(`${ymd}T${String(hour).padStart(2, '0')}:05:00+05:30`);

beforeAll(async () => {
  ctx = await startApp();
  const social = await ctx.prisma.team.findFirstOrThrow({ where: { department: 'SOCIAL_MEDIA' } });
  leaderId = (await ctx.prisma.user.create({ data: { email: LEADER, name: 'Lena Leader', roles: ['TEAM_LEADER'], teamId: social.id, socialRemindHour: 9 } })).id;
  await ctx.prisma.team.update({ where: { id: social.id }, data: { leaderId } });
  designerId = (await ctx.prisma.user.create({ data: { email: DESIGNER, name: 'Dev Designer', roles: ['TEAM_MEMBER'], teamId: social.id } })).id;
  const pm = await ctx.prisma.user.findUniqueOrThrow({ where: { email: AS.PM_OWN } });
  clientId = (await ctx.prisma.client.create({ data: { companyName: `Demo Co social plan ${RUN}`, market: 'IN', pmId: pm.id } })).id;
});
afterAll(async () => ctx?.close());

describe('planning window', () => {
  it('January posts are planned 15 to 31 Dec; March 15 to 28 or 29 Feb', () => {
    expect(socialWindow('2027-01')).toEqual({ start: '2026-12-15', deadline: '2026-12-31' });
    expect(socialWindow('2028-03')).toEqual({ start: '2028-02-15', deadline: '2028-02-29' });
    const p = { month: '2027-01', step: 'DESIGN' as const, dueDate: null, stepAt: '2026-12-20T05:00:00Z' };
    expect(socialFlags(p, '2026-12-31').late).toBe(false);
    expect(socialFlags(p, '2027-01-01').late).toBe(true);
    expect(socialFlags({ ...p, step: 'POSTED' }, '2027-01-05').late).toBe(false);
    // Client approved on 20 Dec: schedule that day, late from the next day.
    const ok = { ...p, step: 'APPROVED' as const };
    expect(socialFlags(ok, '2026-12-20')).toMatchObject({ scheduleToday: true, scheduleLate: false });
    expect(socialFlags(ok, '2026-12-21')).toMatchObject({ scheduleToday: true, scheduleLate: true });
  });

  it('a post with no due date gets the last day of the window', async () => {
    const res = await post(LEADER, '/api/v1/social', { month: MONTH, clientId, title: `New year post ${RUN}`, kind: 'STATIC' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect((res.body as SocialPostView).dueDate).toBe('2031-12-31');
  });
});

describe('client requests', () => {
  it('are stored masked, shown on the post, and the designer and Team Leader are told', async () => {
    const made = await post('PM_OWN', '/api/v1/social', { month: MONTH, clientId, title: `Offer post ${RUN}`, kind: 'STATIC', designerId });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const created = made.body as SocialPostView;
    // Empty masked text is left out of the response, like the post's comments.
    expect(created.clientRequest ?? null).toBeNull();
    const res = await patch('PM_OWN', `/api/v1/social/${created.id}`, { clientRequest: 'Post on 5 Jan, call me on +91 98200 12345' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const p = res.body as SocialPostView;
    expect(p.clientRequest).toContain('Post on 5 Jan');
    expect(p.clientRequest).not.toContain('98200 12345');
    expect(p.clientRequestAt).toEqual(expect.any(String));
    const told = await ctx.prisma.notification.findMany({ where: { kind: 'SOCIAL_CLIENT_REQUEST', link: `/social?month=${MONTH}` } });
    expect(told.map((n) => n.userId)).toEqual(expect.arrayContaining([designerId, leaderId]));
    expect(told.every((n) => !(n.body ?? '').includes('98200'))).toBe(true);
    // Saving the same request again tells nobody twice; clearing it removes it.
    await patch('PM_OWN', `/api/v1/social/${created.id}`, { clientRequest: 'Post on 5 Jan, call me on +91 98200 12345', title: `Offer post ${RUN} v2` });
    expect(await ctx.prisma.notification.count({ where: { kind: 'SOCIAL_CLIENT_REQUEST', userId: designerId, link: `/social?month=${MONTH}` } })).toBe(1);
    expect(((await patch('PM_OWN', `/api/v1/social/${created.id}`, { clientRequest: null })).body as SocialPostView).clientRequest ?? null).toBeNull();
  });
});

describe('reminders', () => {
  it('each person sets their own time and how early', async () => {
    expect((await get(DESIGNER, '/api/v1/social/reminder')).body).toEqual({ hour: 10, days: 1 });
    expect((await put(DESIGNER, '/api/v1/social/reminder', { hour: 25, days: 1 })).status).toBe(400);
    expect((await put(DESIGNER, '/api/v1/social/reminder', { hour: 11, days: 2 })).body).toEqual({ hour: 11, days: 2 });
    expect((await get(AS.TEAM_MEMBER, '/api/v1/social/reminder')).status).toBe(403);
    expect((await put(AS.HR, '/api/v1/social/reminder', { hour: null, days: 0 })).status).toBe(403);
  });

  it('come once a day at the picked hour, with posts due within the picked days and same-day scheduling', async () => {
    const month = '2033-02';
    const mk = async (title: string, step: string, dueDate: string) =>
      ctx.prisma.socialPost.create({ data: { month, clientId, title: `${title} ${RUN}`, step: step as never, designerId, dueDate: new Date(dueDate), createdById: leaderId, stepAt: istAt('2033-01-20', 10) } });
    await mk('Soon', 'DESIGN', '2033-01-22');
    await mk('Later', 'DESIGN', '2033-01-30');
    await mk('Approved', 'APPROVED', '2033-01-31');
    await ctx.prisma.user.update({ where: { id: designerId }, data: { socialRemindHour: 11, socialRemindDays: 2 } });

    // 10 am: not the designer's hour.
    await sendSocialReminders(ctx.prisma, istAt('2033-01-20', 10));
    expect(await ctx.prisma.notification.count({ where: { userId: designerId, kind: 'SOCIAL_DUE' } })).toBe(0);
    // 11 am: the post due in 2 days, not the one due in 10. The approved one is the Team Leader's.
    await sendSocialReminders(ctx.prisma, istAt('2033-01-20', 11));
    await sendSocialReminders(ctx.prisma, istAt('2033-01-20', 11));
    const mine = await ctx.prisma.notification.findMany({ where: { userId: designerId, kind: 'SOCIAL_DUE' } });
    expect(mine).toHaveLength(1);
    expect(mine[0]!.body).toContain(`Soon ${RUN}`);
    expect(mine[0]!.body).not.toContain(`Later ${RUN}`);

    // The Team Leader at 9 am: the client-approved post is to be scheduled, a day late.
    await sendSocialReminders(ctx.prisma, istAt('2033-01-21', 9));
    const lead = await ctx.prisma.notification.findFirstOrThrow({ where: { userId: leaderId, kind: 'SOCIAL_DUE', dedupeKey: `social:${leaderId}:2033-01-21` } });
    expect(lead.body).toContain(`Approved ${RUN} - client approved, schedule it (late)`);
    // Off means off.
    await ctx.prisma.user.update({ where: { id: designerId }, data: { socialRemindHour: null } });
    await sendSocialReminders(ctx.prisma, istAt('2033-01-21', 11));
    expect(await ctx.prisma.notification.count({ where: { userId: designerId, kind: 'SOCIAL_DUE' } })).toBe(1);
  });
});
