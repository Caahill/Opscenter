// New run (PRD 6.4, like SERP Console's): upload the keyword Excel, see the line, take a run out
// before it starts, and Start all for a run slot. The DataForSEO checks are the worker's job
// (apps/worker/test/ranking-runs.test.ts); nothing here calls DataForSEO.
import type { RankingQueueDetailView, RankingQueueRunView, RankingRunCreatedView, RankingSlotStartView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildReportXlsx, ReportSheet } from '../src/worklog/report-xlsx';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let demoId: string;
let otherClientId: string;
const ADV = `adv.run.${RUN}@dev.local`;
const WEB = `web.run.${RUN}@dev.local`;
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const del = async (who: string, url: string) => ctx.http().delete(url).set('Cookie', await cookie(who));
const HEAD = ['Keywords', 'Full URL', 'URL', 'Concatenate', 'Location', 'Domain', 'Language', 'Status', 'Ranks', 'Ranking URL'];
const kw = (k: string, location = 'India') => [k, 'demo.example.com', '*demo.*', '', location, 'google.co.in', 'English', 'Pending', '', ''];

function xlsx(rows: Array<Array<string>>): Buffer {
  const sheet = new ReportSheet('Keywords');
  for (const cells of rows) sheet.rows.push({ cells, style: 'body' });
  return Buffer.from(buildReportXlsx([sheet]));
}
const upload = async (who: string, fields: Record<string, string>, file: Buffer | null, name = 'Demo keywords.xlsx') => {
  let req = ctx.http().post('/api/v1/rankings/queue').set('Cookie', await cookie(who));
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  return file ? req.attach('file', file, name) : req;
};

beforeAll(async () => {
  ctx = await startApp();
  const advTeam = await ctx.prisma.team.findFirstOrThrow({ where: { department: 'ADVANCED_SEO' } });
  const webTeam = await ctx.prisma.team.findFirstOrThrow({ where: { department: 'WEB_DEV' } });
  await ctx.prisma.user.create({ data: { email: ADV, name: 'Adv Run', roles: ['TEAM_MEMBER'], teamId: advTeam.id } });
  await ctx.prisma.user.create({ data: { email: WEB, name: 'Web Run', roles: ['TEAM_MEMBER'], teamId: webTeam.id } });
  demoId = (await ctx.prisma.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } })).id;
  // A client with no SEO project: not an SEO client.
  const pm = await ctx.prisma.user.findFirstOrThrow({ where: { email: AS.PM_OWN } });
  otherClientId = (await ctx.prisma.client.create({ data: { companyName: `No SEO Co ${RUN}`, market: 'IN', pmId: pm.id } })).id;
});

afterAll(async () => ctx?.close());

describe('new run', () => {
  let run: RankingQueueRunView;

  it('the SEO team uploads a keyword file; rows it cannot check are listed, not run', async () => {
    const res = await upload('TEAM_MEMBER', { clientId: demoId, department: 'SEO' }, xlsx([HEAD, kw(`demo widgets ${RUN}`), kw('buy demo widgets'), kw('no location', '')]));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const created = res.body as RankingRunCreatedView;
    run = created.run;
    expect(run).toMatchObject({ clientId: demoId, clientName: 'Demo Co', department: 'SEO', sourceFilename: 'Demo keywords.xlsx', status: 'QUEUED', totalRows: 2, done: 0, failed: 0, fromSlot: false, createdByName: 'Manoj Member', checkId: null });
    expect(run.inLine).toBeGreaterThanOrEqual(0);
    expect(created.problems).toEqual([{ rowNumber: 4, reason: 'Missing Location' }]);
    const detail = (await get('TEAM_MEMBER', `/api/v1/rankings/queue/${run.id}`)).body as RankingQueueDetailView;
    expect(detail.rows.map((r) => [r.rowNumber, r.keyword, r.status])).toEqual([
      [2, `demo widgets ${RUN}`, 'PENDING'],
      [3, 'buy demo widgets', 'PENDING'],
    ]);
    expect(((await get('PM_OWN', '/api/v1/rankings/queue')).body as RankingQueueRunView[]).map((r) => r.id)).toContain(run.id);
  });

  it('refuses a bad file, a client that is not the team\'s, and another team', async () => {
    expect((await upload('TEAM_MEMBER', { clientId: demoId, department: 'SEO' }, null)).status).toBe(400);
    const wrongCols = await upload('TEAM_MEMBER', { clientId: demoId, department: 'SEO' }, xlsx([['Keyword', 'Rank'], ['demo', '1']]));
    expect(wrongCols.status).toBe(400);
    expect(JSON.stringify(wrongCols.body)).toContain('Keywords, URL, Location, Domain, Language');
    expect((await upload('TEAM_MEMBER', { clientId: demoId, department: 'SEO' }, Buffer.from('not excel'), 'x.xlsx')).status).toBe(400);
    expect((await upload('TEAM_MEMBER', { clientId: demoId, department: 'SEO' }, xlsx([HEAD, kw('no location', '')]))).status).toBe(400);
    expect((await upload('TEAM_MEMBER', { clientId: otherClientId, department: 'SEO' }, xlsx([HEAD, kw('demo')]))).status).toBe(400);
    expect((await upload('TEAM_MEMBER', { clientId: demoId, department: 'ADVANCED_SEO' }, xlsx([HEAD, kw('demo')]))).status).toBe(403);
    // The Advanced SEO team does not see the SEO team's run.
    expect((await get(ADV, `/api/v1/rankings/queue/${run.id}`)).status).toBe(404);
    expect(((await get(ADV, '/api/v1/rankings/queue')).body as RankingQueueRunView[]).map((r) => r.id)).not.toContain(run.id);
    expect((await del(ADV, `/api/v1/rankings/queue/${run.id}`)).status).toBe(404);
  });

  it('Accounts, HR and other teams are refused', async () => {
    for (const who of ['ACCOUNTS', 'HR', WEB]) {
      expect((await get(who, '/api/v1/rankings/queue')).status, who).toBe(403);
      expect((await get(who, `/api/v1/rankings/queue/${run.id}`)).status, who).toBe(403);
      expect((await upload(who, { clientId: demoId, department: 'SEO' }, xlsx([HEAD, kw('demo')]))).status, who).toBe(403);
      expect((await del(who, `/api/v1/rankings/queue/${run.id}`)).status, who).toBe(403);
    }
  });

  it('Start all queues the slot clients with their last keyword list, once', async () => {
    const slot = await ctx.prisma.rankingSlot.create({ data: { department: 'SEO', startsAt: new Date(), durationMinutes: 60, clientIds: [demoId], createdById: (await ctx.prisma.user.findFirstOrThrow({ where: { email: AS.TEAM_MEMBER } })).id } });
    const start = async (who: string) => ctx.http().post(`/api/v1/rankings/slots/${slot.id}/start`).set('Cookie', await cookie(who));
    // Demo Co is still in line with the upload above.
    let res = await start('TEAM_MEMBER');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body as RankingSlotStartView).toEqual({ started: [], skipped: [{ clientId: demoId, clientName: 'Demo Co', reason: 'Already in line' }] });
    // Started runs cannot be taken out of line.
    await ctx.prisma.rankingRun.update({ where: { id: run.id }, data: { status: 'RUNNING' } });
    expect((await del('TEAM_MEMBER', `/api/v1/rankings/queue/${run.id}`)).status).toBe(409);
    await ctx.prisma.rankingRun.update({ where: { id: run.id }, data: { status: 'DONE' } });

    res = await start('TEAM_MEMBER');
    const out = res.body as RankingSlotStartView;
    expect(out.skipped).toEqual([]);
    expect(out.started).toMatchObject([{ clientId: demoId, clientName: 'Demo Co', keywords: 2 }]);
    const again = (await get('TEAM_MEMBER', `/api/v1/rankings/queue/${out.started[0]!.runId}`)).body as RankingQueueDetailView;
    expect(again.run).toMatchObject({ status: 'QUEUED', fromSlot: true, totalRows: 2 });
    expect(again.rows.map((r) => r.keyword)).toEqual([`demo widgets ${RUN}`, 'buy demo widgets']);
    // Pressing it twice does not queue the client twice.
    expect(((await start('TEAM_MEMBER')).body as RankingSlotStartView).started).toEqual([]);
    // Another team's slot, and roles without rankings.run.
    expect((await start(ADV)).status).toBe(404);
    for (const who of ['ACCOUNTS', 'HR', WEB]) expect((await start(who)).status, who).toBe(403);

    // A queued run can be taken out of line.
    expect((await del('TEAM_MEMBER', `/api/v1/rankings/queue/${out.started[0]!.runId}`)).status).toBe(200);
    expect((await get('TEAM_MEMBER', `/api/v1/rankings/queue/${out.started[0]!.runId}`)).status).toBe(404);
    await ctx.prisma.rankingSlot.delete({ where: { id: slot.id } });
  });

  it('Admin and PMs see every team, and the Advanced SEO team runs its own clients', async () => {
    for (const who of ['ADMIN', 'PM_OTHER']) {
      expect(((await get(who, '/api/v1/rankings/queue')).body as RankingQueueRunView[]).map((r) => r.id), who).toContain(run.id);
      expect((await get(who, `/api/v1/rankings/queue/${run.id}`)).status, who).toBe(200);
    }
  });
});
