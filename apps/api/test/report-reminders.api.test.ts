// Client report reminders (18 Dec 2026): the PM sets a weekly or monthly report; the PM and the
// project's team are reminded the day before, on the day, and the day after if not marked sent.
import { sendReportReminders } from '@opshub/db';
import type { ProjectDetailView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
const as = (who: Who) => ctx.cookieFor(AS[who]);
const get = async (who: Who, url: string) => ctx.http().get(url).set('Cookie', await as(who));
const post = async (who: Who, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await as(who)).send(body);
const patch = async (who: Who, url: string, body: object) => ctx.http().patch(url).set('Cookie', await as(who)).send(body);

beforeAll(async () => {
  ctx = await startApp();
});
afterAll(() => ctx.close());

let n = 0;
async function project() {
  n++;
  const client = await post('PM_OWN', '/api/v1/clients', { companyName: `Report Co ${n} ${RUN}`, market: 'IN' });
  const team = await ctx.prisma.team.findFirstOrThrow({ where: { leader: { email: AS.TEAM_LEADER } } });
  const res = await post('PM_OWN', '/api/v1/projects', { clientId: client.body.id, department: 'SEO', teamId: team.id, startDate: '2031-03-01' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return { p: res.body as ProjectDetailView, team };
}
const alerts = async (email: string, projectId: string) =>
  ctx.prisma.notification.findMany({ where: { user: { email }, kind: 'REPORT_DUE', data: { path: ['projectId'], equals: projectId } }, orderBy: { createdAt: 'asc' } });

describe('client report reminders', () => {
  it('the PM sets a weekly or monthly report; a wrong day is refused; others cannot set it', async () => {
    const { p } = await project();
    expect((await patch('PM_OWN', `/api/v1/projects/${p.id}`, { reportFrequency: 'WEEKLY', reportDay: 9 })).status).toBe(400);
    expect((await patch('PM_OWN', `/api/v1/projects/${p.id}`, { reportFrequency: 'MONTHLY' })).status).toBe(400);
    const ok = await patch('PM_OWN', `/api/v1/projects/${p.id}`, { reportFrequency: 'MONTHLY', reportDay: 5 });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const body = ok.body as ProjectDetailView;
    expect(body).toMatchObject({ reportFrequency: 'MONTHLY', reportDay: 5 });
    expect(body.report?.due).toMatch(/^\d{4}-\d{2}-05$/);
    for (const who of ['TEAM_MEMBER', 'TEAM_LEADER', 'ACCOUNTS', 'HR', 'PM_OTHER'] as Who[]) {
      expect([403, 404], who).toContain((await patch(who, `/api/v1/projects/${p.id}`, { reportFrequency: null })).status);
    }
  });

  it('reminds the PM and the project team the day before and on the day, once; not after it is marked sent', async () => {
    const { p, team } = await project();
    await patch('PM_OWN', `/api/v1/projects/${p.id}`, { reportFrequency: 'WEEKLY', reportDay: 3 }); // Wednesday
    // 11 Mar 2031 is a Tuesday: due tomorrow.
    await sendReportReminders(ctx.prisma, '2031-03-11');
    await sendReportReminders(ctx.prisma, '2031-03-11');
    const pm = await alerts(AS.PM_OWN, p.id);
    expect(pm.map((a) => a.title)).toEqual([expect.stringContaining('due tomorrow')]);
    expect(pm[0]!.link).toBe(`/projects/${p.id}#reports`);
    expect(await alerts(AS.TEAM_LEADER, p.id)).toHaveLength(1);
    const member = await ctx.prisma.user.findFirst({ where: { teamId: team.id, active: true, roles: { has: 'TEAM_MEMBER' } } });
    if (member) expect(await alerts(member.email, p.id)).toHaveLength(1);
    // Someone outside the project hears nothing.
    expect(await alerts(AS.PM_OTHER, p.id)).toHaveLength(0);
    expect(await alerts(AS.ACCOUNTS, p.id)).toHaveLength(0);

    // Marked sent: no reminder on the day; the team can mark it.
    const sent = await post('TEAM_LEADER', `/api/v1/projects/${p.id}/report-sent`, { due: '2031-03-12' });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    await sendReportReminders(ctx.prisma, '2031-03-12');
    await sendReportReminders(ctx.prisma, '2031-03-13');
    expect(await alerts(AS.PM_OWN, p.id)).toHaveLength(1);
  });

  it('tells them the day after a report that was never marked sent', async () => {
    const { p } = await project();
    await patch('PM_OWN', `/api/v1/projects/${p.id}`, { reportFrequency: 'WEEKLY', reportDay: 3 });
    await sendReportReminders(ctx.prisma, '2031-03-12');
    await sendReportReminders(ctx.prisma, '2031-03-13');
    expect((await alerts(AS.PM_OWN, p.id)).map((a) => a.title)).toEqual([expect.stringContaining('due today'), expect.stringContaining('not marked sent')]);
    // HR and Accounts cannot mark it (PMs may update any project's work, as for tasks).
    for (const who of ['HR', 'ACCOUNTS'] as Who[]) {
      expect([403, 404], who).toContain((await post(who, `/api/v1/projects/${p.id}/report-sent`, { due: '2031-03-12' })).status);
    }
    expect((await get('ADMIN', `/api/v1/projects/${p.id}`)).status).toBe(200);
  });
});
