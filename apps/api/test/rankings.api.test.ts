// Ranking dashboard (PRD 6.4): Admin and PMs see every SEO and Advanced SEO client; SEO and Advanced
// SEO team leaders and members see their own department's clients; everyone else is refused.
import { importRankingRuns } from '@opshub/db';
import { FakeSerpConsole } from '@opshub/integrations';
import { SerpConsoleFeed, SerpConsoleRun, type RankingDetailView, type RankingOverviewView, type RankingRunDetailView, type RankingRunView, type RankingSummaryView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

let ctx: TestContext;
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await ctx.cookieFor(who));
const email = (who: string) => `${who}.rank.${RUN}@dev.local`;
const ADV = email('adv');
const ADV_LEAD = email('advlead');
const WEB = email('web');
const advClient = `Rank Adv Co ${RUN}`;
const advDomain = `rank-${RUN}.example.com`;
let demoId = '';
let advId = '';

const list = async (who: string) => {
  const res = await get(who, '/api/v1/rankings');
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body as RankingSummaryView[]).map((r) => r.clientName);
};

beforeAll(async () => {
  ctx = await startApp();
  const p = ctx.prisma;
  demoId = (await p.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } })).id;
  const pm = await p.user.findUniqueOrThrow({ where: { email: AS.PM_OWN } });
  const advTeam = await p.team.findFirstOrThrow({ where: { department: 'ADVANCED_SEO' } });
  const webTeam = await p.team.findFirstOrThrow({ where: { department: 'WEB_DEV' } });
  await p.user.create({ data: { email: ADV, name: 'Adv Member', roles: ['TEAM_MEMBER'], teamId: advTeam.id } });
  await p.user.create({ data: { email: WEB, name: 'Web Member', roles: ['TEAM_MEMBER'], teamId: webTeam.id } });
  // A leader of the Advanced SEO team who is not a member of it.
  const lead = await p.user.create({ data: { email: ADV_LEAD, name: 'Adv Lead', roles: ['TEAM_LEADER'] } });
  const ownTeam = await p.team.create({ data: { name: `Adv SEO ${RUN}`, department: 'ADVANCED_SEO', leaderId: lead.id } });
  expect(ownTeam.id).toBeTruthy();
  advId = (await p.client.create({ data: { companyName: advClient, website: `https://www.${advDomain}/`, market: 'IN', pmId: pm.id } })).id;
  await importRankingRuns(p, [
    {
      runId: `adv-${RUN}`,
      domain: advDomain,
      department: 'ADVANCED_SEO',
      checkedOn: '2026-12-10',
      baselineOn: null,
      reportSentAt: null,
      keywords: [{ keyword: 'example advanced keyword', position: 4, previousPosition: null, baselinePosition: null, rankingUrl: null }],
    },
  ]);
});

afterAll(async () => ctx?.close());

describe('who sees the ranking dashboard', () => {
  it('Admin and both PMs see every SEO and Advanced SEO client', async () => {
    for (const who of [AS.ADMIN, AS.PM_OWN, AS.PM_OTHER]) {
      const names = await list(who);
      expect(names, who).toContain('Demo Co');
      expect(names, who).toContain(advClient);
    }
  });

  it('the SEO team sees SEO clients only', async () => {
    for (const who of [AS.TEAM_LEADER, AS.TEAM_MEMBER]) {
      const names = await list(who);
      expect(names, who).toContain('Demo Co');
      expect(names, who).not.toContain(advClient);
      expect((await get(who, `/api/v1/rankings/${advId}`)).status, who).toBe(404);
    }
  });

  it('the Advanced SEO team sees Advanced SEO clients only, also a leader outside the team', async () => {
    for (const who of [ADV, ADV_LEAD]) {
      const names = await list(who);
      expect(names, who).toContain(advClient);
      expect(names, who).not.toContain('Demo Co');
    }
  });

  it('Accounts, HR and other teams are refused, and their menu has no Rankings', async () => {
    for (const who of [AS.ACCOUNTS, AS.HR, WEB]) {
      expect((await get(who, '/api/v1/rankings')).status, who).toBe(403);
      expect((await get(who, `/api/v1/rankings/${demoId}`)).status, who).toBe(403);
      expect((await get(who, '/api/v1/me')).body.permissions, who).not.toContain('rankings.read');
    }
    for (const who of [AS.ADMIN, AS.PM_OTHER, AS.TEAM_MEMBER, ADV, ADV_LEAD]) {
      expect((await get(who, '/api/v1/me')).body.permissions, who).toContain('rankings.read');
    }
  });

  it('a department filter cannot widen a team member', async () => {
    const res = await get(AS.TEAM_MEMBER, '/api/v1/rankings?department=ADVANCED_SEO');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});

describe('ranking numbers', () => {
  it('summarises the latest check against the previous one', async () => {
    const res = await get(AS.TEAM_MEMBER, '/api/v1/rankings?search=demo co');
    const demo = (res.body as RankingSummaryView[]).find((r) => r.clientName === 'Demo Co')!;
    expect(demo).toMatchObject({ department: 'SEO', keywords: 8, top3: 3, top10: 5, notRanking: 1, improved: 4, declined: 2, averagePosition: 7.9, reportSentAt: null });
  });

  it('shows the keyword table, best first, and the history oldest first', async () => {
    const res = await get(AS.PM_OTHER, `/api/v1/rankings/${demoId}`);
    expect(res.status).toBe(200);
    const d = res.body as RankingDetailView;
    expect(d.keywordRows).toHaveLength(8);
    expect(d.keywordRows[0]).toMatchObject({ keyword: 'demo co reviews', position: 1 });
    expect(d.keywordRows.at(-1)).toMatchObject({ keyword: 'cheap demo widgets', position: null, previousPosition: 88 });
    expect(d.history).toHaveLength(2);
    expect(d.history[0]!.checkedOn < d.history[1]!.checkedOn).toBe(true);
    expect(d.history[0]!.top10).toBe(4);
  });
});

describe('Overview and Runs tabs (SERP Console parity)', () => {
  it('Overview totals the latest run per client and charts movement per run date', async () => {
    const res = await get(AS.TEAM_MEMBER, `/api/v1/rankings/overview?clientId=${demoId}`);
    expect(res.status).toBe(200);
    const o = res.body as RankingOverviewView;
    expect(o).toMatchObject({ clients: 1, runs: 2, keywords: 8, top3: 3, top10: 5, notRanking: 1, improved: 4, declined: 2, unchanged: 2, averagePosition: 7.9 });
    expect(o.daily).toHaveLength(2);
    expect(o.daily[1]).toMatchObject({ improved: 4, declined: 2, unchanged: 2 });
    // The first run has nothing before it, so nothing moved.
    expect(o.daily[0]).toMatchObject({ improved: 0, declined: 0, unchanged: 0 });
    expect(o.recentRuns[0]!.clientName).toBe('Demo Co');
  });

  it('Overview for an SEO member leaves out Advanced SEO clients', async () => {
    const o = (await get(AS.TEAM_MEMBER, '/api/v1/rankings/overview')).body as RankingOverviewView;
    expect(o.recentRuns.map((r) => r.clientName)).not.toContain(advClient);
    const all = (await get(AS.ADMIN, '/api/v1/rankings/overview')).body as RankingOverviewView;
    expect(all.recentRuns.map((r) => r.clientName)).toContain(advClient);
  });

  it('Runs lists a client newest first and opens one run', async () => {
    const runs = (await get(AS.PM_OWN, `/api/v1/rankings/runs?clientId=${demoId}`)).body as RankingRunView[];
    expect(runs).toHaveLength(2);
    expect(runs[0]!.checkedOn > runs[1]!.checkedOn).toBe(true);
    const old = (await get(AS.PM_OWN, `/api/v1/rankings/runs/${runs[1]!.checkId}`)).body as RankingRunDetailView;
    expect(old.run.checkId).toBe(runs[1]!.checkId);
    expect(old.keywordRows).toHaveLength(8);
    expect(old.run.reportSentAt).not.toBeNull();
  });

  it('a run outside your team is not found, and other roles are refused', async () => {
    const adv = (await get(AS.ADMIN, `/api/v1/rankings/runs?clientId=${advId}`)).body as RankingRunView[];
    expect((await get(AS.TEAM_MEMBER, `/api/v1/rankings/runs/${adv[0]!.checkId}`)).status).toBe(404);
    for (const who of [AS.ACCOUNTS, AS.HR, WEB]) {
      expect((await get(who, '/api/v1/rankings/overview')).status, who).toBe(403);
      expect((await get(who, '/api/v1/rankings/runs')).status, who).toBe(403);
      expect((await get(who, `/api/v1/rankings/runs/${adv[0]!.checkId}`)).status, who).toBe(403);
    }
  });
});

describe('rankings sync', () => {
  it('is idempotent by run id and skips domains with no client', async () => {
    const feed = SerpConsoleFeed.parse(await new FakeSerpConsole().finishedRuns(null));
    const stray = { ...SerpConsoleRun.parse(feed.runs[0]), runId: `stray-${RUN}`, domain: `nobody-${RUN}.example.com` };
    expect(await importRankingRuns(ctx.prisma, [...feed.runs.map((r) => SerpConsoleRun.parse(r)), stray])).toEqual({ imported: 2, unmatched: 1 });
    expect(await ctx.prisma.rankingCheck.count({ where: { clientId: demoId } })).toBe(2);
    expect(await ctx.prisma.rankingKeyword.count({ where: { check: { clientId: demoId } } })).toBe(16);
  });
});
