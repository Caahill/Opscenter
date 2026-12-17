// Run slots (PRD 6.4, like SERP Console's): a team books time for its ranking runs. Every SEO team sees
// every slot's time; client names and notes only for the own team. The reminder and repeats run in
// the worker (tickRankingSlots).
import { nextOccurrence, tickRankingSlots } from '@opshub/db';
import type { RankingSlotCreatedView, RankingSlotOptionsView, RankingSlotView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
const ADV = `adv.slot.${RUN}@dev.local`;
const WEB = `web.slot.${RUN}@dev.local`;
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const del = async (who: string, url: string) => ctx.http().delete(url).set('Cookie', await cookie(who));
// Far in the future and a different day per run, so slots of other runs never overlap.
const day = 400 + (parseInt(RUN.slice(-4), 16) % 2000);
const at = (hour: number) => new Date(Date.UTC(2027, 0, 1) + day * 86_400_000 + hour * 3_600_000).toISOString();

beforeAll(async () => {
  ctx = await startApp();
  const advTeam = await ctx.prisma.team.findFirstOrThrow({ where: { department: 'ADVANCED_SEO' } });
  const webTeam = await ctx.prisma.team.findFirstOrThrow({ where: { department: 'WEB_DEV' } });
  await ctx.prisma.user.create({ data: { email: ADV, name: 'Adv Slot', roles: ['TEAM_MEMBER'], teamId: advTeam.id } });
  await ctx.prisma.user.create({ data: { email: WEB, name: 'Web Slot', roles: ['TEAM_MEMBER'], teamId: webTeam.id } });
});

afterAll(async () => ctx?.close());

describe('run slots', () => {
  let seoSlot: RankingSlotView;

  it('the SEO team books for its own team, with its active clients', async () => {
    const opts = (await get('TEAM_MEMBER', '/api/v1/rankings/slots/options')).body as RankingSlotOptionsView;
    expect(opts.teams.map((t) => t.department)).toEqual(['SEO']);
    const demo = opts.teams[0]!.clients.find((c) => c.name === 'Demo Co');
    expect(demo).toBeTruthy();
    const res = await post('TEAM_MEMBER', '/api/v1/rankings/slots', { department: 'SEO', startsAt: at(9), durationMinutes: 180, repeatDays: 7, clientIds: [demo!.id], note: `Monthly ${RUN}` });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const created = res.body as RankingSlotCreatedView;
    seoSlot = created.slot;
    expect(seoSlot).toMatchObject({ department: 'SEO', own: true, state: 'upcoming', repeatDays: 7, allClients: false, clientCount: 1, note: `Monthly ${RUN}`, createdByName: 'Manoj Member' });
    expect(seoSlot.clients).toEqual([{ id: demo!.id, name: 'Demo Co' }]);
    expect(created.clashes).toEqual([]);
    // Not for another team, not in the past, not with a length SERP Console does not offer.
    expect((await post('TEAM_MEMBER', '/api/v1/rankings/slots', { department: 'ADVANCED_SEO', startsAt: at(9), durationMinutes: 180 })).status).toBe(403);
    expect((await post('TEAM_MEMBER', '/api/v1/rankings/slots', { department: 'SEO', startsAt: '2020-01-01T09:00:00Z', durationMinutes: 180 })).status).toBe(400);
    expect((await post('TEAM_MEMBER', '/api/v1/rankings/slots', { department: 'SEO', startsAt: at(9), durationMinutes: 45 })).status).toBe(400);
    expect((await post('TEAM_MEMBER', '/api/v1/rankings/slots', { department: 'SEO', startsAt: at(9), durationMinutes: 60, clientIds: ['not-a-client'] })).status).toBe(400);
  });

  it('the other team sees the time only, and a booking over it shows the clash', async () => {
    const clash = await get(ADV, `/api/v1/rankings/slots/clashes?department=ADVANCED_SEO&startsAt=${encodeURIComponent(at(10))}&durationMinutes=60`);
    expect(clash.status).toBe(200);
    expect(clash.body).toEqual([{ slotId: seoSlot.id, department: 'SEO', startsAt: seoSlot.startsAt, durationMinutes: 180 }]);
    const res = await post(ADV, '/api/v1/rankings/slots', { department: 'ADVANCED_SEO', startsAt: at(10), durationMinutes: 60 });
    expect(res.status).toBe(201);
    expect((res.body as RankingSlotCreatedView).clashes.map((c) => c.slotId)).toEqual([seoSlot.id]);
    const theirs = ((await get(ADV, '/api/v1/rankings/slots')).body as RankingSlotView[]).find((s) => s.id === seoSlot.id);
    expect(theirs).toMatchObject({ own: false, clients: null, note: null, createdByName: null, clientCount: 1 });
    expect(JSON.stringify(theirs)).not.toContain('Demo Co');
    // Admin and PMs see both teams' details.
    for (const who of ['ADMIN', 'PM_OTHER']) {
      const s = ((await get(who, '/api/v1/rankings/slots')).body as RankingSlotView[]).find((x) => x.id === seoSlot.id);
      expect(s, who).toMatchObject({ own: true, note: `Monthly ${RUN}` });
    }
    // Another team's slot cannot be removed.
    expect((await del(ADV, `/api/v1/rankings/slots/${seoSlot.id}`)).status).toBe(404);
  });

  it('Accounts, HR and other teams are refused', async () => {
    for (const who of ['ACCOUNTS', 'HR', WEB]) {
      expect((await get(who, '/api/v1/rankings/slots')).status, who).toBe(403);
      expect((await post(who, '/api/v1/rankings/slots', { department: 'SEO', startsAt: at(9), durationMinutes: 60 })).status, who).toBe(403);
      expect((await del(who, `/api/v1/rankings/slots/${seoSlot.id}`)).status, who).toBe(403);
    }
  });

  it('reminds the team once when the slot opens, then moves a weekly slot on a week', async () => {
    const start = new Date(seoSlot.startsAt);
    const during = new Date(start.getTime() + 30 * 60_000);
    await tickRankingSlots(ctx.prisma, during);
    await tickRankingSlots(ctx.prisma, during);
    const member = await ctx.prisma.user.findUniqueOrThrow({ where: { email: AS.TEAM_MEMBER } });
    const notes = await ctx.prisma.notification.findMany({ where: { userId: member.id, dedupeKey: { startsWith: `ranking-slot:${seoSlot.id}:` } } });
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ title: 'Your run slot has started: 1 client ready', link: '/rankings/slots' });
    const adv = await ctx.prisma.user.findUniqueOrThrow({ where: { email: ADV } });
    expect(await ctx.prisma.notification.count({ where: { userId: adv.id, dedupeKey: { startsWith: `ranking-slot:${seoSlot.id}:` } } })).toBe(0);
    // After the window the weekly slot moves on seven days.
    await tickRankingSlots(ctx.prisma, new Date(start.getTime() + 4 * 3_600_000));
    const moved = await ctx.prisma.rankingSlot.findUniqueOrThrow({ where: { id: seoSlot.id } });
    expect(moved.startsAt.getTime()).toBe(start.getTime() + 7 * 86_400_000);
    expect(moved.notifiedAt).toBeNull();
  });

  it('works out the next date of a repeating slot', () => {
    const s = new Date('2027-01-01T09:00:00Z');
    expect(nextOccurrence(s, 15, new Date('2027-01-01T08:00:00Z')).toISOString()).toBe('2027-01-01T09:00:00.000Z');
    expect(nextOccurrence(s, 15, new Date('2027-01-01T09:00:00Z')).toISOString()).toBe('2027-01-16T09:00:00.000Z');
    expect(nextOccurrence(s, 7, new Date('2027-01-20T00:00:00Z')).toISOString()).toBe('2027-01-22T09:00:00.000Z');
  });

  it('removes its own slot', async () => {
    expect((await del('TEAM_LEADER', `/api/v1/rankings/slots/${seoSlot.id}`)).status).toBe(200);
    expect(((await get('TEAM_LEADER', '/api/v1/rankings/slots')).body as RankingSlotView[]).some((s) => s.id === seoSlot.id)).toBe(false);
  });
});
