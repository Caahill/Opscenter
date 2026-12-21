// Client timeline (PRD 1.1, 18 Dec 2026): the PM sets how long a project should take; the API
// returns the stages spread week by week. Invented data only.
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
  const client = await post('PM_OWN', '/api/v1/clients', { companyName: `Timeline Co ${n} ${RUN}`, market: 'IN' });
  const team = await ctx.prisma.team.findFirstOrThrow({ where: { leader: { email: AS.TEAM_LEADER } } });
  const res = await post('PM_OWN', '/api/v1/projects', { clientId: client.body.id, department: 'WEB_DEV', teamId: team.id, startDate: '2031-03-03' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as ProjectDetailView;
}

describe('client timeline', () => {
  it('starts empty; the PM picks a length and the stages are spread week by week', async () => {
    const p = await project();
    expect(p.timeline).toBeNull();
    const res = await patch('PM_OWN', `/api/v1/projects/${p.id}`, { timelineDays: 30 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const t = (res.body as ProjectDetailView).timeline!;
    expect(t).toMatchObject({ days: 30, start: '2031-03-03', end: '2031-04-01', custom: false });
    expect(t.stages.reduce((s, x) => s + x.days, 0)).toBe(30);
    expect(t.weeks).toHaveLength(5);
    expect(t.weeks[0]!.stages.length).toBeGreaterThan(0);
    expect(t.stages.find((s) => s.stageId === p.stageId)?.state).toBe('CURRENT');
  });

  it('the PM can set days per stage; a stage from another pipeline is refused', async () => {
    const p = await project();
    const work = p.timeline === null ? (p.stages ?? []).filter((s) => s.phase !== 'CYCLE' && !['DONE', 'STOPPED', 'ON_HOLD'].includes(s.statusType)) : [];
    const plan = work.map((s, i) => ({ stageId: s.id, days: i === 0 ? 7 : i === 1 ? 7 : 0 }));
    const res = await patch('PM_OWN', `/api/v1/projects/${p.id}`, { timelinePlan: plan });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body as ProjectDetailView;
    expect(body.timelineDays).toBe(14);
    expect(body.timeline).toMatchObject({ days: 14, custom: true });
    expect(body.timeline!.weeks.map((w) => w.stages)).toEqual([[work[0]!.name], [work[1]!.name]]);

    const bad = await patch('PM_OWN', `/api/v1/projects/${p.id}`, { timelinePlan: [{ stageId: 'not-a-stage', days: 3 }] });
    expect(bad.status).toBe(400);
    // Back to a length.
    expect(((await patch('PM_OWN', `/api/v1/projects/${p.id}`, { timelineDays: 10, timelinePlan: null })).body as ProjectDetailView).timeline).toMatchObject({ days: 10, custom: false });
  });

  it('the team sees the timeline but cannot change it; another PM cannot either', async () => {
    const p = await project();
    await patch('PM_OWN', `/api/v1/projects/${p.id}`, { timelineDays: 20 });
    const seen = await get('TEAM_LEADER', `/api/v1/projects/${p.id}`);
    expect(seen.status).toBe(200);
    expect((seen.body as ProjectDetailView).timeline).toMatchObject({ days: 20 });
    for (const who of ['TEAM_MEMBER', 'TEAM_LEADER', 'ACCOUNTS', 'HR', 'PM_OTHER'] as Who[]) {
      expect([403, 404], who).toContain((await patch(who, `/api/v1/projects/${p.id}`, { timelineDays: 60 })).status);
    }
    expect(((await get('ADMIN', `/api/v1/projects/${p.id}`)).body as ProjectDetailView).timelineDays).toBe(20);
  });
});
