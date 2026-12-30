// Pods (PRD 9): office spaces and their bookings. Everyone sees the space, time, kind and who booked;
// only HR and Admin see the candidate. Two bookings never overlap, enforced by the database.
// Invented people only. Each run books a different far-future week, on its own spaces.
import type { PodBookingView, PodDayView, PodFreeView, PodNowView, PodSpaceView, RecruitCandidateView, RecruitSettingsView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { releasePodWatches } from '@opshub/db';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
const ROLES = Object.keys(AS) as Who[];
let ctx: TestContext;
const get = async (who: Who, url: string) => ctx.http().get(`/api/v1/${url}`).set('Cookie', await ctx.cookieFor(AS[who]));
const post = async (who: Who, url: string, body: object = {}) => ctx.http().post(`/api/v1/${url}`).set('Cookie', await ctx.cookieFor(AS[who])).send(body);
const patch = async (who: Who, url: string, body: object) => ctx.http().patch(`/api/v1/${url}`).set('Cookie', await ctx.cookieFor(AS[who])).send(body);
const del = async (who: Who, url: string) => ctx.http().delete(`/api/v1/${url}`).set('Cookie', await ctx.cookieFor(AS[who]));

// A Monday far ahead, a different week per run: 3 Jan 2028 is a Monday.
const week = parseInt(RUN.slice(-5), 16) % 1500;
const dayOf = (offset: number) => new Date(Date.UTC(2028, 0, 3) + (week * 7 + offset) * 86_400_000).toISOString().slice(0, 10);
const MON = dayOf(0);
const TUE = dayOf(1);
const WED = dayOf(2); // an office holiday in this test
const SAT = dayOf(5);
const t = (day: string, hhmm: string) => `${day}T${hhmm}:00+05:30`;
const iso = (day: string, hhmm: string) => new Date(t(day, hhmm)).toISOString();

let A: PodSpaceView;
let B: PodSpaceView;
const CANDIDATE = `Asha Pods ${RUN}`;

const book = (who: Who, space: PodSpaceView, day: string, from: string, to: string, kind = 'MEETING') =>
  post(who, 'pods/bookings', { spaceId: space.id, kind, startsAt: t(day, from), endsAt: t(day, to) });
const dayView = async (who: Who, day: string) => (await get(who, `pods/day?date=${day}`)).body as PodDayView;
const mine = (d: PodDayView, space: PodSpaceView) => d.bookings.filter((x) => x.spaceId === space.id);

beforeAll(async () => {
  ctx = await startApp();
  A = (await post('ADMIN', 'pods/spaces', { name: `Pod A ${RUN}` })).body as PodSpaceView;
  B = (await post('ADMIN', 'pods/spaces', { name: `Pod B ${RUN}` })).body as PodSpaceView;
  await ctx.prisma.holiday.upsert({
    where: { date_location: { date: new Date(`${WED}T00:00:00Z`), location: 'IN' } },
    create: { date: new Date(`${WED}T00:00:00Z`), location: 'IN', name: `Office day ${RUN}` },
    update: {},
  });
});
afterAll(async () => ctx?.close());

describe('spaces', () => {
  it('starts with the three office spaces', async () => {
    const names = ((await get('TEAM_MEMBER', 'pods/spaces')).body as PodSpaceView[]).map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining([expect.any(String)]));
    const seeded = await ctx.prisma.podSpace.findMany({ where: { id: { in: ['pod_conference', 'pod_1', 'pod_2'] } } });
    expect(seeded).toHaveLength(3);
  });

  it('only Admin adds, renames or switches off a space, and it is audit logged', async () => {
    for (const who of ROLES.filter((r) => r !== 'ADMIN')) {
      expect((await post(who, 'pods/spaces', { name: `Nope ${RUN}` })).status, who).toBe(403);
      expect((await patch(who, `pods/spaces/${A.id}`, { name: 'Nope' })).status, who).toBe(403);
    }
    const tmp = (await post('ADMIN', 'pods/spaces', { name: `Pod C ${RUN}` })).body as PodSpaceView;
    expect((await post('ADMIN', 'pods/spaces', { name: `pod c ${RUN}` })).status).toBe(409);
    const renamed = await patch('ADMIN', `pods/spaces/${tmp.id}`, { name: `Pod Z ${RUN}`, active: false });
    expect(renamed.body).toMatchObject({ name: `Pod Z ${RUN}`, active: false });
    const audit = await ctx.prisma.auditLog.findMany({ where: { entity: 'PodSpace', entityId: tmp.id } });
    expect(audit.map((x) => x.action)).toEqual(['POD_SPACE_CHANGED', 'POD_SPACE_CHANGED']);
    // A switched-off space takes no new bookings and is left out of Find a free pod.
    expect((await book('TEAM_MEMBER', tmp, MON, '10:00', '11:00')).status).toBe(400);
    const free = (await get('TEAM_MEMBER', `pods/free?date=${MON}&start=10:00&minutes=60`)).body as PodFreeView;
    expect(free.spaces.map((s) => s.id)).not.toContain(tmp.id);
  });
});

describe('booking', () => {
  let meeting: PodBookingView;

  it('anyone signed in books a free time; everyone sees who booked it', async () => {
    const res = await book('TEAM_MEMBER', A, MON, '10:00', '11:00');
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    meeting = res.body as PodBookingView;
    expect(meeting).toMatchObject({ spaceId: A.id, kind: 'MEETING', startsAt: iso(MON, '10:00'), endsAt: iso(MON, '11:00'), bookedByName: 'Manoj Member', canChange: true, fromInterview: false });
    for (const who of ROLES) {
      const d = await dayView(who, MON);
      expect(d.open, who).toBe(true);
      const seen = mine(d, A).find((x) => x.id === meeting.id)!;
      expect(seen, who).toMatchObject({ kind: 'MEETING', bookedByName: 'Manoj Member', canChange: who === 'ADMIN' || who === 'TEAM_MEMBER' });
    }
  });

  it('allows back-to-back bookings and refuses any overlap', async () => {
    expect((await book('ACCOUNTS', A, MON, '11:00', '12:00')).status).toBe(201);
    expect((await book('HR', A, MON, '09:30', '10:00')).status).toBe(201);
    const clash = await book('PM_OTHER', A, MON, '10:30', '11:30');
    expect(clash.status).toBe(409);
    expect(clash.body.error.message).toContain('is booked from 10:00 AM to 11:00 AM');
    expect((await book('PM_OTHER', A, MON, '09:45', '12:15')).status).toBe(409);
    expect(mine(await dayView('ADMIN', MON), A)).toHaveLength(3);
  });

  it('people booking the same time at once: exactly one gets it, the others hear it is booked', async () => {
    // Many rounds: writes that only meet at the overlap constraint deadlock now and then (a 500, seen in CI).
    for (let round = 1; round <= 5; round++) {
      if (round > 1) await ctx.prisma.podBooking.updateMany({ where: { spaceId: B.id, cancelledAt: null }, data: { cancelledAt: new Date() } });
      const tries = await Promise.all((['TEAM_MEMBER', 'TEAM_LEADER', 'PM_OWN', 'PM_OTHER', 'ACCOUNTS', 'HR'] as Who[]).map((who) => book(who, B, TUE, '14:00', '15:00')));
      expect(tries.map((r) => r.status).sort(), `round ${round}`).toEqual([201, 409, 409, 409, 409, 409]);
    }
    expect(mine(await dayView('ADMIN', TUE), B)).toHaveLength(1);
  });

  it('a booking waits for the one being made on the same space, then hears it is booked', async () => {
    const bookedById = await ctx.userId(AS.ADMIN);
    let second!: ReturnType<typeof book>;
    await ctx.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "PodSpace" WHERE "id" = ${B.id} FOR NO KEY UPDATE`;
      await tx.podBooking.create({ data: { spaceId: B.id, kind: 'MEETING', bookedById, startsAt: new Date(iso(TUE, '16:30')), endsAt: new Date(iso(TUE, '17:30')) } });
      second = book('HR', B, TUE, '17:00', '18:00');
      // Another space is not held up.
      expect((await book('ACCOUNTS', A, TUE, '17:00', '18:00')).status).toBe(201);
      await new Promise((done) => setTimeout(done, 300));
    });
    const late = await second;
    expect(late.status).toBe(409);
    // The clash itself, not the overlap constraint: the two never met in the database.
    expect(late.body.error.message).toContain('is booked from 4:30 PM to 5:30 PM');
  });

  it('the database itself refuses an overlap, even past the API', async () => {
    const row = { spaceId: B.id, kind: 'MEETING' as const, bookedById: await ctx.userId(AS.ADMIN) };
    await expect(ctx.prisma.podBooking.create({ data: { ...row, startsAt: new Date(iso(TUE, '14:30')), endsAt: new Date(iso(TUE, '15:30')) } })).rejects.toThrow(/PodBooking_no_overlap|23P01|exclusion/i);
    // Back to back is fine; a cancelled booking does not block the time.
    const next = await ctx.prisma.podBooking.create({ data: { ...row, startsAt: new Date(iso(TUE, '15:00')), endsAt: new Date(iso(TUE, '15:30')) } });
    await ctx.prisma.podBooking.update({ where: { id: next.id }, data: { cancelledAt: new Date() } });
    await ctx.prisma.podBooking.create({ data: { ...row, startsAt: new Date(iso(TUE, '15:00')), endsAt: new Date(iso(TUE, '16:00')) } });
  });

  it('closed on weekends, office holidays and outside 09:30 to 18:30', async () => {
    expect((await book('TEAM_MEMBER', A, SAT, '10:00', '11:00')).body.error.message).toMatch(/Monday to Friday/);
    const holiday = await book('TEAM_MEMBER', A, WED, '10:00', '11:00');
    expect(holiday.status).toBe(400);
    expect(holiday.body.error.message).toContain(`Office day ${RUN}`);
    expect((await book('TEAM_MEMBER', A, MON, '09:00', '10:00')).status).toBe(400);
    expect((await book('TEAM_MEMBER', A, MON, '18:00', '19:00')).status).toBe(400);
    expect((await book('TEAM_MEMBER', A, MON, '12:10', '13:00')).status).toBe(400);
    expect((await post('TEAM_MEMBER', 'pods/bookings', { spaceId: A.id, kind: 'MEETING', startsAt: '2021-01-04T10:00:00+05:30', endsAt: '2021-01-04T11:00:00+05:30' })).status).toBe(400);
    const d = await dayView('TEAM_MEMBER', WED);
    expect(d).toMatchObject({ open: false, holiday: `Office day ${RUN}` });
    const free = (await get('TEAM_MEMBER', `pods/free?date=${WED}&start=10:00&minutes=60`)).body as PodFreeView;
    expect(free.spaces).toEqual([]);
    expect(free.closedReason).toContain(`Office day ${RUN}`);
  });

  it('Find a free pod lists the spaces free for the whole length', async () => {
    const free = async (start: string, minutes: number) => ((await get('PM_OWN', `pods/free?date=${MON}&start=${start}&minutes=${minutes}`)).body as PodFreeView).spaces.map((s) => s.id);
    expect(await free('10:00', 60)).not.toContain(A.id);
    expect(await free('10:00', 60)).toContain(B.id);
    expect(await free('12:00', 60)).toContain(A.id); // right after the 11:00 to 12:00 booking
    expect(await free('11:45', 30)).not.toContain(A.id);
    expect((await get('PM_OWN', `pods/free?date=${MON}&start=10:00&minutes=50`)).status).toBe(400);
  });

  it('people change or cancel their own; Admin any, audit logged', async () => {
    expect((await patch('PM_OTHER', `pods/bookings/${meeting.id}`, { kind: 'INTERVIEW' })).status).toBe(403);
    expect((await del('HR', `pods/bookings/${meeting.id}`)).status).toBe(403);
    const moved = await patch('TEAM_MEMBER', `pods/bookings/${meeting.id}`, { spaceId: B.id, startsAt: t(MON, '13:00'), endsAt: t(MON, '14:00') });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect(moved.body).toMatchObject({ spaceId: B.id, startsAt: iso(MON, '13:00') });
    expect((await del('ADMIN', `pods/bookings/${meeting.id}`)).status).toBe(200);
    expect((await dayView('ADMIN', MON)).bookings.map((x) => x.id)).not.toContain(meeting.id);
    const audit = await ctx.prisma.auditLog.findMany({ where: { entity: 'PodBooking', entityId: meeting.id } });
    expect(audit.map((x) => x.action)).toEqual(['POD_BOOKING_CANCELLED']);
    expect((await del('TEAM_MEMBER', `pods/bookings/${meeting.id}`)).status).toBe(404);
  });

  it('shows each space now', async () => {
    const now = (await get('ACCOUNTS', 'pods/now')).body as PodNowView[];
    const a = now.find((n) => n.spaceId === A.id)!;
    expect(['FREE', 'BOOKED', 'CLOSED']).toContain(a.state);
    expect(now.map((n) => n.spaceId)).not.toContain(undefined);
  });
});

describe('Tell me when it is free', () => {
  it('every role may ask; a space that is free or closed now has nothing to wait for', async () => {
    for (const who of ROLES) {
      // A has no booking today, so it is free, or closed outside office hours.
      expect((await post(who, `pods/spaces/${A.id}/watch`)).status, who).toBe(422);
      expect((await del(who, `pods/spaces/${A.id}/watch`)).status, who).toBe(200);
    }
    expect((await post('TEAM_MEMBER', 'pods/spaces/nope/watch')).status).toBe(404);
  });

  it('tells each person once when the space is free, and drops watches when the day is over', async () => {
    const p = ctx.prisma;
    const day = dayOf(4);
    const [member, pm] = [await ctx.userId(AS.TEAM_MEMBER), await ctx.userId(AS.PM_OWN)];
    expect((await book('ADMIN', A, day, '10:00', '11:00')).status).toBe(201);
    const watch = (userId: string, hhmm: string) => p.podWatch.create({ data: { spaceId: A.id, userId, createdAt: new Date(t(day, hhmm)) } });
    await watch(member, '10:10');
    const alerts = () => p.notification.findMany({ where: { kind: 'POD_FREE', userId: { in: [member, pm] }, title: `${A.name} is free now` } });

    expect((await releasePodWatches(p, new Date(t(day, '10:30')))).told).toBe(0);
    expect(await alerts()).toEqual([]);
    // Two runners at the same minute send one alert.
    await Promise.all([releasePodWatches(p, new Date(t(day, '11:00'))), releasePodWatches(p, new Date(t(day, '11:00')))]);
    const got = await alerts();
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ userId: member, link: '/pods', body: 'Free until 6:30 PM. Book it before someone else does.' });
    expect(await p.podWatch.count({ where: { spaceId: A.id } })).toBe(0);

    await watch(pm, '10:20');
    await releasePodWatches(p, new Date(t(day, '18:30')));
    expect(await p.podWatch.count({ where: { spaceId: A.id } })).toBe(0);
    expect(await alerts()).toHaveLength(1);
  });
});

describe('HR Recruitment interviews', () => {
  let applicationId: string;
  let interviewId: string;

  const app = (res: { status: number; body: unknown }) => {
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    return (res.body as RecruitCandidateView).applications[0]!;
  };
  const interviewBooking = async (who: Who, day: string) => (await dayView(who, day)).bookings.filter((x) => x.fromInterview && x.spaceId === A.id);

  beforeAll(async () => {
    const s = (await post('HR', 'recruit/openings', { title: `Pods tester ${RUN}`, departmentId: 'rd_web' })).body as RecruitSettingsView;
    const openingId = s.openings.find((o) => o.title === `Pods tester ${RUN}`)!.id;
    const phone = String(6_000_000_000 + (parseInt(RUN, 16) % 900_000_000));
    const c = await post('HR', 'recruit/candidates', { name: CANDIDATE, phone, openingId, sourceId: 'rs_naukri' });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    const profile = (await get('HR', `recruit/candidates/${c.body.candidateId}`)).body as RecruitCandidateView;
    applicationId = profile.applications[0]!.id;
  });

  it('books only for in-office interviews, and a taken pod schedules nothing', async () => {
    expect((await post('HR', `recruit/applications/${applicationId}/interviews`, { round: 'HR', at: t(TUE, '10:00'), interviewer: 'Hema HR', mode: 'VIDEO', podSpaceId: A.id })).status).toBe(400);
    expect((await book('TEAM_MEMBER', A, TUE, '10:00', '11:00')).status).toBe(201);
    const before = await ctx.prisma.recruitInterview.count({ where: { applicationId } });
    const taken = await post('HR', `recruit/applications/${applicationId}/interviews`, { round: 'HR', at: t(TUE, '10:30'), durationMinutes: 60, interviewer: 'Hema HR', mode: 'IN_OFFICE', podSpaceId: A.id });
    expect(taken.status).toBe(409);
    expect(await ctx.prisma.recruitInterview.count({ where: { applicationId } })).toBe(before);
  });

  it('scheduling with a pod books it; only HR and Admin see the candidate', async () => {
    const a = app(await post('HR', `recruit/applications/${applicationId}/interviews`, { round: 'HR', at: t(TUE, '11:00'), durationMinutes: 45, interviewer: 'Hema HR', mode: 'IN_OFFICE', podSpaceId: A.id }));
    const iv = a.interviews[0]!;
    interviewId = iv.id;
    expect(iv).toMatchObject({ durationMinutes: 45, podSpaceId: A.id, podName: `Pod A ${RUN}` });
    for (const who of ROLES) {
      const [b] = await interviewBooking(who, TUE);
      expect(b, who).toMatchObject({ kind: 'INTERVIEW', startsAt: iso(TUE, '11:00'), endsAt: iso(TUE, '11:45'), bookedByName: expect.any(String) });
      const text = JSON.stringify(await dayView(who, TUE));
      if (who === 'HR' || who === 'ADMIN') {
        expect(b!.candidateName, who).toBe(CANDIDATE);
        expect(b!.interviewId, who).toBe(interviewId);
      } else {
        expect(b, who).not.toHaveProperty('candidateName');
        expect(b, who).not.toHaveProperty('interviewId');
        expect(text, who).not.toContain(CANDIDATE);
      }
    }
  });

  it('the pod moves only with the interview', async () => {
    const [b] = await interviewBooking('HR', TUE);
    expect((await patch('HR', `pods/bookings/${b!.id}`, { startsAt: t(TUE, '12:00'), endsAt: t(TUE, '12:45') })).status).toBe(422);
    expect((await patch('TEAM_MEMBER', `pods/bookings/${b!.id}`, { spaceId: B.id })).status).toBe(403);
    const a = app(await patch('HR', `recruit/interviews/${interviewId}`, { at: t(TUE, '12:00'), durationMinutes: 60 }));
    expect(a.interviews.find((x) => x.id === interviewId)).toMatchObject({ status: 'RESCHEDULED', podSpaceId: A.id, durationMinutes: 60 });
    const [moved] = await interviewBooking('HR', TUE);
    expect(moved).toMatchObject({ id: b!.id, startsAt: iso(TUE, '12:00'), endsAt: iso(TUE, '13:00') });
  });

  it('moving the interview onto a taken time is refused and nothing changes', async () => {
    expect((await book('PM_OWN', A, MON, '15:00', '16:00')).status).toBe(201);
    const res = await patch('HR', `recruit/interviews/${interviewId}`, { at: t(MON, '15:30') });
    expect(res.status).toBe(409);
    const iv = await ctx.prisma.recruitInterview.findUniqueOrThrow({ where: { id: interviewId } });
    expect(iv.at.toISOString()).toBe(iso(TUE, '12:00'));
    expect((await interviewBooking('HR', TUE))[0]).toMatchObject({ startsAt: iso(TUE, '12:00') });
    // Moving to a holiday is refused the same way.
    expect((await patch('HR', `recruit/interviews/${interviewId}`, { at: t(WED, '12:00') })).status).toBe(400);
  });

  it('a video interview gives the pod back; changing the pod moves the booking', async () => {
    let a = app(await patch('HR', `recruit/interviews/${interviewId}`, { podSpaceId: B.id }));
    expect(a.interviews.find((x) => x.id === interviewId)).toMatchObject({ podSpaceId: B.id });
    expect(await interviewBooking('HR', TUE)).toHaveLength(0);
    a = app(await patch('HR', `recruit/interviews/${interviewId}`, { mode: 'VIDEO' }));
    expect(a.interviews.find((x) => x.id === interviewId)).toMatchObject({ podSpaceId: null });
    a = app(await patch('HR', `recruit/interviews/${interviewId}`, { mode: 'IN_OFFICE', podSpaceId: A.id }));
    expect(a.interviews.find((x) => x.id === interviewId)).toMatchObject({ podSpaceId: A.id });
  });

  it('cancelling the interview cancels the pod booking', async () => {
    expect(await interviewBooking('ADMIN', TUE)).toHaveLength(1);
    const a = app(await patch('HR', `recruit/interviews/${interviewId}`, { status: 'CANCELLED' }));
    expect(a.interviews.find((x) => x.id === interviewId)).toMatchObject({ status: 'CANCELLED', podSpaceId: null });
    expect(await interviewBooking('ADMIN', TUE)).toHaveLength(0);
    // The time is free again.
    expect((await book('TEAM_LEADER', A, TUE, '12:00', '13:00')).status).toBe(201);
  });
});
