// Leave requests (22 Dec 2026, decided by Vedika): anyone asks for leave; the Team Leader approves
// first, then HR. A Team Leader's, PM's, HR's or Admin's own request, or a person with no Team
// Leader, goes straight to HR. Only approved leave counts. Runs on its own team and far-future
// dates, so reruns and other files cannot interfere.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, uniqueEmail, type TestContext } from './helpers';

let ctx: TestContext;
const WEEK = '2032-W20'; // Mon 10 May to Sun 16 May 2032
const day = (n: number) => `2032-05-${String(10 + n).padStart(2, '0')}`; // 0 = Monday

const emails = {
  lead: uniqueEmail('lr.lead'),
  ana: uniqueEmail('lr.ana'),
  ben: uniqueEmail('lr.ben'),
  pm: uniqueEmail('lr.pm'),
  solo: uniqueEmail('lr.solo'),
  otherLead: uniqueEmail('lr.otherlead'),
  accounts: uniqueEmail('lr.accounts'),
};
const ids: Record<keyof typeof emails, string> = { lead: '', ana: '', ben: '', pm: '', solo: '', otherLead: '', accounts: '' };

const req = async (method: 'get' | 'post' | 'patch' | 'delete', email: string, url: string, body?: object) =>
  ctx.http()[method](url).set('Cookie', await ctx.cookieFor(email)).send(body);
const ask = (email: string, body: object) => req('post', email, '/api/v1/leave/requests', { kind: 'PLANNED', ...body });
type Row = { id: string; userId: string; status: string; canDecide: boolean; canCancel: boolean; decisionNote: string | null; coverUserName: string | null; reason?: string | null; kind?: string };
const rowOf = async (email: string, id: string): Promise<Row | undefined> =>
  ((await req('get', email, `/api/v1/leave?from=${day(0)}`)).body as Row[]).find((r) => r.id === id);

beforeAll(async () => {
  ctx = await startApp();
  const p = ctx.prisma;
  const mk = (key: keyof typeof emails, name: string, roles: Array<'TEAM_LEADER' | 'TEAM_MEMBER' | 'PM' | 'ACCOUNTS'>, teamId: string | null = null) =>
    p.user.create({ data: { email: emails[key], name: `${name} ${RUN}`, roles, teamId, weeklyCapacityH: 40 } });
  const lead = await mk('lead', 'Lara Lead', ['TEAM_LEADER']);
  const team = await p.team.create({ data: { name: `Leave requests ${RUN}`, department: 'SEO', leaderId: lead.id } });
  await p.user.update({ where: { id: lead.id }, data: { teamId: team.id } });
  ids.lead = lead.id;
  ids.ana = (await mk('ana', 'Ana', ['TEAM_MEMBER'], team.id)).id;
  ids.ben = (await mk('ben', 'Ben', ['TEAM_MEMBER'], team.id)).id;
  ids.pm = (await mk('pm', 'Pia PM', ['PM'], team.id)).id;
  ids.solo = (await mk('solo', 'Sol', ['TEAM_MEMBER'])).id;
  const other = await mk('otherLead', 'Omar Lead', ['TEAM_LEADER']);
  const otherTeam = await p.team.create({ data: { name: `Other leave team ${RUN}`, department: 'SEO', leaderId: other.id } });
  await p.user.update({ where: { id: other.id }, data: { teamId: otherTeam.id } });
  ids.otherLead = other.id;
  ids.accounts = (await mk('accounts', 'Avi Accounts', ['ACCOUNTS'])).id;
});
afterAll(async () => {
  await ctx.close();
});

describe('who a request goes to', () => {
  it('a Team Member with a Team Leader asks the Team Leader first, who is told', async () => {
    const res = await ask(emails.ana, { startDate: day(0), endDate: day(1), reason: `Wedding ${RUN}`, coverUserId: ids.ben });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ status: 'TL_PENDING', userId: ids.ana, coverUserName: `Ben ${RUN}`, canCancel: true, canDecide: false });
    const note = await ctx.prisma.notification.findFirst({ where: { userId: ids.lead, kind: 'LEAVE_REQUEST', dedupeKey: { startsWith: `leave-request:${res.body.id}` } } });
    expect(note?.title).toBe(`Ana ${RUN} asks for leave`);
    // Names and dates only: the reason never goes into the alert.
    expect(JSON.stringify(note)).not.toContain('Wedding');
    expect((await req('post', emails.ana, `/api/v1/leave/${res.body.id}/cancel`)).status).toBe(200);
  });

  it("a Team Leader's, PM's, HR's own request and one from someone with no Team Leader go to HR", async () => {
    for (const [email, n] of [
      [emails.lead, 2],
      [emails.pm, 3],
      [emails.solo, 4],
    ] as const) {
      const res = await ask(email, { startDate: day(n), endDate: day(n) });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect(res.body.status).toBe('HR_PENDING');
      expect(await ctx.prisma.notification.count({ where: { userId: await ctx.userId(AS.HR), kind: 'LEAVE_REQUEST', dedupeKey: `leave-request:${res.body.id}:HR_PENDING` } })).toBe(1);
      expect((await req('post', email, `/api/v1/leave/${res.body.id}/cancel`)).status).toBe(200);
    }
    const hr = await ask(AS.HR, { startDate: '2032-06-01', endDate: '2032-06-01' });
    expect(hr.body.status).toBe('HR_PENDING');
    // HR never approves their own request; an Admin can.
    expect((await req('post', AS.HR, `/api/v1/leave/${hr.body.id}/approve`)).status).toBe(403);
    expect((await req('post', AS.ADMIN, `/api/v1/leave/${hr.body.id}/approve`)).body.status).toBe('APPROVED');
    expect((await req('delete', AS.HR, `/api/v1/leave/${hr.body.id}`)).status).toBe(200);
  });

  it('refuses past dates, overlapping requests, covering yourself and bad input', async () => {
    expect((await ask(emails.ben, { startDate: '2020-01-06', endDate: '2020-01-06' })).status).toBe(400);
    expect((await ask(emails.ben, { startDate: day(1), endDate: day(1), coverUserId: ids.ben })).status).toBe(400);
    expect((await ask(emails.ben, { startDate: day(2), endDate: day(1) })).status).toBe(400);
    const first = await ask(emails.ben, { startDate: day(0), endDate: day(2) });
    expect(first.status).toBe(201);
    const clash = await ask(emails.ben, { startDate: day(2), endDate: day(3) });
    expect(clash.status).toBe(409);
    expect(clash.body.error.message).toContain('waiting for approval');
    // HR cannot record leave over a request either.
    expect((await req('post', AS.HR, '/api/v1/leave', { userId: ids.ben, startDate: day(1), endDate: day(1), kind: 'PLANNED' })).status).toBe(409);
    expect((await req('post', emails.ben, `/api/v1/leave/${first.body.id}/cancel`)).status).toBe(200);
  });
});

describe('Team Leader, then HR', () => {
  it('the Team Leader sends it to HR, HR approves, and only then it counts as leave', async () => {
    const made = await ask(emails.ana, { startDate: day(0), endDate: day(1), coverUserId: ids.ben });
    const id = made.body.id as string;
    const capacity = async () => {
      const res = await req('get', emails.lead, `/api/v1/capacity?week=${WEEK}&userId=${ids.ana}`);
      return res.body.teams.flatMap((t: { members: Array<{ userId: string; availableH: number; days: Array<{ date: string; leave: string | null; requested?: boolean }> }> }) => t.members).find((m: { userId: string }) => m.userId === ids.ana);
    };
    // Waiting: hours still count; the days are marked as requested for the planner.
    let ana = await capacity();
    expect(ana.availableH).toBe(40);
    expect(ana.days.find((d: { date: string }) => d.date === day(0))).toMatchObject({ leave: null, requested: true });

    // Not the other team's lead, not a teammate, not the person, not a PM.
    expect((await req('post', emails.otherLead, `/api/v1/leave/${id}/approve`)).status).toBe(404);
    expect((await req('post', emails.ben, `/api/v1/leave/${id}/approve`)).status).toBe(403);
    expect((await req('post', emails.ana, `/api/v1/leave/${id}/approve`)).status).toBe(403);
    expect((await req('post', AS.PM_OWN, `/api/v1/leave/${id}/approve`)).status).toBe(403);

    expect((await rowOf(emails.lead, id))?.canDecide).toBe(true);
    const tl = await req('post', emails.lead, `/api/v1/leave/${id}/approve`);
    expect(tl.status, JSON.stringify(tl.body)).toBe(200);
    expect(tl.body.status).toBe('HR_PENDING');
    expect((await rowOf(emails.lead, id))?.canDecide).toBe(false); // HR's step now
    expect((await ctx.prisma.leave.findUniqueOrThrow({ where: { id } })).tlApprovedById).toBe(ids.lead);
    expect(await ctx.prisma.notification.count({ where: { userId: await ctx.userId(AS.HR), dedupeKey: `leave-request:${id}:HR_PENDING` } })).toBe(1);
    expect((await capacity()).availableH).toBe(40);

    const hr = await req('post', AS.HR, `/api/v1/leave/${id}/approve`);
    expect(hr.body.status).toBe('APPROVED');
    // A second decision on the same request is refused.
    expect((await req('post', AS.HR, `/api/v1/leave/${id}/approve`)).status).toBe(422);
    ana = await capacity();
    expect(ana.availableH).toBe(24);
    expect(ana.days.find((d: { date: string }) => d.date === day(0))).toMatchObject({ leave: 'FULL' });
    expect(ana.days.find((d: { date: string }) => d.date === day(0))).not.toHaveProperty('requested');
    expect(await ctx.prisma.notification.count({ where: { userId: ids.ana, kind: 'LEAVE_DECISION', title: 'Your leave is approved' } })).toBe(1);
    expect(await ctx.prisma.auditLog.count({ where: { entityId: id, action: { in: ['LEAVE_REQUESTED', 'LEAVE_TL_APPROVED', 'LEAVE_APPROVED'] } } })).toBe(3);

    // Approved and not started: Ana may still cancel, and her hours come back.
    expect((await rowOf(emails.ana, id))?.canCancel).toBe(true);
    expect((await req('post', emails.ana, `/api/v1/leave/${id}/cancel`)).status).toBe(200);
    expect((await capacity()).availableH).toBe(40);
    expect(await rowOf(emails.ana, id)).toBeUndefined();
  });

  it('HR may approve straight away without waiting for the Team Leader', async () => {
    const made = await ask(emails.ben, { startDate: day(3), endDate: day(3) });
    expect(made.body.status).toBe('TL_PENDING');
    const hr = await req('post', AS.HR, `/api/v1/leave/${made.body.id}/approve`);
    expect(hr.body.status).toBe('APPROVED');
    expect((await req('post', emails.ben, `/api/v1/leave/${made.body.id}/cancel`)).status).toBe(200);
  });

  it('a rejection carries the note to the person; the reason stays with HR and Admin', async () => {
    const made = await ask(emails.ana, { startDate: day(4), endDate: day(4), kind: 'SICK', reason: `Clinic visit ${RUN}` });
    const id = made.body.id as string;
    // While it waits: the Team Leader and Ana see no reason or kind; HR does.
    expect(await rowOf(emails.lead, id)).not.toHaveProperty('reason');
    expect(await rowOf(emails.ana, id)).not.toHaveProperty('kind');
    expect((await rowOf(AS.HR, id))?.reason).toBe(`Clinic visit ${RUN}`);
    const res = await req('post', emails.lead, `/api/v1/leave/${id}/reject`, { note: 'Release week, please pick the week after' });
    expect(res.body).toMatchObject({ status: 'REJECTED', decisionNote: 'Release week, please pick the week after' });
    expect((await req('post', emails.lead, `/api/v1/leave/${id}/reject`, {})).status).toBe(422);

    const own = await rowOf(emails.ana, id);
    expect(own).toMatchObject({ status: 'REJECTED', canCancel: false });
    expect(own).not.toHaveProperty('reason');
    expect(own).not.toHaveProperty('kind');
    // Someone else's rejected request drops out of the lists; the person still sees their own.
    expect(await rowOf(emails.lead, id)).toBeUndefined();
    const note = await ctx.prisma.notification.findFirstOrThrow({ where: { userId: ids.ana, dedupeKey: `leave-decision:${id}` } });
    expect(note.title).toBe('Your leave was not approved');
    expect(JSON.stringify(note)).not.toContain('Clinic');
    // The dates are free again.
    const again = await ask(emails.ana, { startDate: day(4), endDate: day(4) });
    expect(again.status).toBe(201);
    expect((await req('post', emails.ana, `/api/v1/leave/${again.body.id}/cancel`)).status).toBe(200);
  });

  it("only the person cancels, and nobody else's request can be cancelled", async () => {
    const made = await ask(emails.ana, { startDate: day(2), endDate: day(2) });
    expect((await req('post', emails.lead, `/api/v1/leave/${made.body.id}/cancel`)).status).toBe(403);
    expect((await req('post', emails.ben, `/api/v1/leave/${made.body.id}/cancel`)).status).toBe(404);
    expect((await req('post', emails.ana, `/api/v1/leave/${made.body.id}/cancel`)).status).toBe(200);
    expect((await req('post', emails.ana, `/api/v1/leave/${made.body.id}/cancel`)).status).toBe(422);
    expect((await req('post', emails.lead, `/api/v1/leave/${made.body.id}/approve`)).status).toBe(422);
  });
});

describe('a request waiting is not leave', () => {
  it('is not in Out today, and HR alerts only run once it is approved', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const made = await ask(emails.ben, { startDate: today, endDate: today });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    try {
      const out = await req('get', emails.lead, '/api/v1/leave/out-today');
      expect(out.body.some((o: { userId: string }) => o.userId === ids.ben)).toBe(false);
      expect(await ctx.prisma.notification.count({ where: { dedupeKey: `leave:${made.body.id}` } })).toBe(0);
      const hrDash = await req('get', AS.HR, '/api/v1/dashboards/hr');
      expect(JSON.stringify(hrDash.body)).not.toContain(made.body.id);
    } finally {
      expect((await req('post', emails.ben, `/api/v1/leave/${made.body.id}/cancel`)).status).toBe(200);
    }
  });
});

describe('who may ask and see', () => {
  it('Accounts asks for leave and sees only their own', async () => {
    const made = await ask(emails.accounts, { startDate: day(1), endDate: day(1) });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(made.body.status).toBe('HR_PENDING');
    const list = await req('get', emails.accounts, `/api/v1/leave?from=${day(0)}`);
    expect(list.status).toBe(200);
    expect((list.body as Row[]).every((r) => r.userId === ids.accounts)).toBe(true);
    expect((await req('post', emails.accounts, `/api/v1/leave/${made.body.id}/cancel`)).status).toBe(200);
  });

  it('a Team Member, PM and Accounts cannot approve anything', async () => {
    const made = await ask(emails.solo, { startDate: day(0), endDate: day(0) });
    for (const who of [AS.TEAM_MEMBER, AS.PM_OWN, AS.ACCOUNTS]) {
      expect((await req('post', who, `/api/v1/leave/${made.body.id}/approve`)).status).toBe(403);
      expect((await req('post', who, `/api/v1/leave/${made.body.id}/reject`, {})).status).toBe(403);
    }
    expect((await req('post', emails.solo, `/api/v1/leave/${made.body.id}/cancel`)).status).toBe(200);
  });
});
