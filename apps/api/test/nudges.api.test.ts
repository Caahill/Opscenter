// Reminders (PRD 1.5 reminders, same as SySpree's Loop app): what the Good morning card and the
// 10 am / 2 pm / 6 pm reminders show. Own data only.
import { addDays, dayDate, isWorkingDay, mondayOf, todayIn, ymd } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isContentRequestDay } from '../src/worklog/nudge.service';
import { AS, RUN, startApp, type TestContext } from './helpers';

let ctx: TestContext;
const as = (email: string) => ctx.cookieFor(email);
const email = (who: string) => `${who}.nudge.${RUN}@dev.local`;
const crew = { ana: email('ana'), ben: email('ben'), anaId: '', benId: '', teamId: '' };
const today = todayIn('Asia/Kolkata');
const shift = (n: number) => ymd(addDays(dayDate(today), n));

type Nudges = {
  today: string;
  workingDay: boolean;
  onLeave: boolean;
  todayMinutes: number;
  todayGoal: number;
  prevDay: string;
  prevMinutes: number;
  prevGoal: number;
  hasPlan: boolean;
  tasks: Array<{ id: string; title: string; clientName: string | null; when: string }>;
  openCount: number;
  stuck: Array<{ title: string; assigneeName: string; daysLate: number }>;
  staleQueues: Array<{ teamName: string; count: number; mine: boolean }>;
  contentDay: { role: string; requests: number } | null;
};

describe('content request day (5th and 25th, Loop parity)', () => {
  const weekend = (d: string) => !isWorkingDay(d);
  it('is the 5th and the 25th on working days', () => {
    expect(isContentRequestDay('2026-11-05', weekend)).toBe(true); // Thursday
    expect(isContentRequestDay('2026-11-25', weekend)).toBe(true); // Wednesday
    expect(isContentRequestDay('2026-11-06', weekend)).toBe(false);
    expect(isContentRequestDay('2026-11-24', weekend)).toBe(false);
  });
  it('moves to the next working day when the day falls on a weekend or holiday', () => {
    // 25 Oct 2026 is a Sunday: Monday 26 Oct takes its place.
    expect(isContentRequestDay('2026-10-25', weekend)).toBe(false);
    expect(isContentRequestDay('2026-10-26', weekend)).toBe(true);
    expect(isContentRequestDay('2026-10-27', weekend)).toBe(false);
    // 25 Dec 2026 is a Friday holiday: Monday 28 Dec takes its place.
    const xmas = (d: string) => weekend(d) || d === '2026-12-25';
    expect(isContentRequestDay('2026-12-25', xmas)).toBe(false);
    expect(isContentRequestDay('2026-12-28', xmas)).toBe(true);
  });
});
const nudges = async (who: string) => {
  const res = await ctx.http().get('/api/v1/me/nudges').set('Cookie', await as(who));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as Nudges;
};

beforeAll(async () => {
  ctx = await startApp();
  const p = ctx.prisma;
  const team = await p.team.create({ data: { name: `Nudge SEO ${RUN}`, department: 'SEO' } });
  const ana = await p.user.create({ data: { email: crew.ana, name: `Ana Nudge ${RUN}`, roles: ['TEAM_MEMBER'], teamId: team.id } });
  const ben = await p.user.create({ data: { email: crew.ben, name: `Ben Nudge ${RUN}`, roles: ['TEAM_MEMBER'], teamId: team.id } });
  Object.assign(crew, { anaId: ana.id, benId: ben.id, teamId: team.id });
  const project = await p.project.findFirstOrThrow({ where: { department: 'SEO', client: { companyName: 'Demo Co' } } });
  const task = (data: object) => p.task.create({ data: { projectId: project.id, type: 'DELIVERABLE', ...data } as never });
  await task({ title: `Late ${RUN}`, assigneeId: ana.id, dueDate: dayDate(shift(-1)) });
  await task({ title: `Today ${RUN}`, assigneeId: ana.id, dueDate: dayDate(today) });
  await task({ title: `Tomorrow ${RUN}`, assigneeId: ana.id, dueDate: dayDate(shift(1)) });
  await task({ title: `Someday ${RUN}`, assigneeId: ana.id });
  await task({ title: `Closed ${RUN}`, assigneeId: ana.id, statusType: 'DONE', dueDate: dayDate(shift(-5)) });
  // Ana gave Ben a task that is 4 days overdue, and one only 1 day overdue.
  await task({ title: `Stuck with Ben ${RUN}`, assigneeId: ben.id, createdById: ana.id, dueDate: dayDate(shift(-4)) });
  await task({ title: `Just late ${RUN}`, assigneeId: ben.id, createdById: ana.id, dueDate: dayDate(shift(-1)) });
  // The team queue: one task waiting two days, one just added.
  await task({ title: `Old in queue ${RUN}`, teamId: team.id, queuedAt: new Date(Date.now() - 2 * 86_400_000) });
  await task({ title: `New in queue ${RUN}`, teamId: team.id, queuedAt: new Date() });
  await p.workLog.create({ data: { userId: ana.id, date: dayDate(today), title: `Work ${RUN}`, minutes: 120 } });
});
afterAll(() => ctx.close());

describe('PRD 1.5 reminders', () => {
  it('works for every role', async () => {
    for (const who of [AS.ADMIN, AS.PM_OWN, AS.TEAM_LEADER, AS.TEAM_MEMBER, AS.ACCOUNTS, AS.HR]) {
      expect((await ctx.http().get('/api/v1/me/nudges').set('Cookie', await as(who))).status, who).toBe(200);
    }
    expect((await ctx.http().get('/api/v1/me/nudges')).status).toBe(401);
  });

  it('lists your open tasks soonest first, with overdue, today and tomorrow', async () => {
    const n = await nudges(crew.ana);
    expect(n.today).toBe(today);
    expect(n.openCount).toBe(4);
    expect(n.tasks.map((t) => [t.title, t.when])).toEqual([
      [`Late ${RUN}`, 'overdue'],
      [`Today ${RUN}`, 'today'],
      [`Tomorrow ${RUN}`, 'tomorrow'],
      [`Someday ${RUN}`, 'later'],
    ]);
    expect(n.tasks[0]!.clientName).toBe('Demo Co');
  });

  it("gives today's MIS, the last working day's MIS and whether you have a plan", async () => {
    let n = await nudges(crew.ana);
    expect(n.todayMinutes).toBe(120);
    expect(n.workingDay).toBe(isWorkingDay(today));
    expect(n.todayGoal).toBe(isWorkingDay(today) ? 480 : 0);
    expect(n.prevDay < today).toBe(true);
    expect(isWorkingDay(n.prevDay)).toBe(true);
    expect(n.prevMinutes).toBe(0);
    expect(n.prevGoal).toBe(480);
    expect(n.hasPlan).toBe(false);
    await ctx.prisma.planItem.create({ data: { userId: crew.anaId, weekOf: dayDate(mondayOf(today)), title: `Plan ${RUN}` } });
    n = await nudges(crew.ana);
    expect(n.hasPlan).toBe(true);
  });

  it('flags tasks you gave that are 3 or more days overdue', async () => {
    const n = await nudges(crew.ana);
    expect(n.stuck).toEqual([expect.objectContaining({ title: `Stuck with Ben ${RUN}`, assigneeName: `Ben Nudge ${RUN}`, daysLate: 4 })]);
    expect((await nudges(crew.ben)).stuck).toEqual([]);
  });

  it('flags your team queue when a task waits over a day', async () => {
    const n = await nudges(crew.ben);
    expect(n.staleQueues).toEqual([{ teamName: `Nudge SEO ${RUN}`, count: 1, mine: true }]);
    const admin = await nudges(AS.ADMIN);
    expect(admin.staleQueues).toEqual(expect.arrayContaining([{ teamName: `Nudge SEO ${RUN}`, count: 1, mine: false }]));
  });

  it('says when you are on leave today', async () => {
    await ctx.prisma.leave.create({ data: { userId: crew.benId, kind: 'PLANNED', startDate: dayDate(today), endDate: dayDate(today), createdById: crew.benId } });
    const n = await nudges(crew.ben);
    expect(n.onLeave).toBe(true);
    expect(n.todayGoal).toBe(0);
  });

  it('asks the SEO team on content request day and only then; others never', async () => {
    const n = await nudges(crew.ana);
    if (isContentRequestDay(today, (d) => !isWorkingDay(d))) expect(n.contentDay).toEqual({ role: 'ask', requests: expect.any(Number) });
    else expect(n.contentDay).toBeNull();
    expect((await nudges(AS.ACCOUNTS)).contentDay).toBeNull();
  });
});
