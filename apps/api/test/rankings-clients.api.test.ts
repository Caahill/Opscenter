// Client management (PRD 6.4): each SEO and Advanced SEO client's ranking settings. Pausing takes the
// client out of "all active clients" for run slots; the template and contacts fill new report drafts.
import { importRankingRuns } from '@opshub/db';
import type { RankingBaselineUploadedView, RankingClientView, RankingReportView, RankingSlotOptionsView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildReportXlsx, ReportSheet } from '../src/worklog/report-xlsx';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let clientId = '';
let contactId = '';
const WEB = `web.manage.${RUN}@dev.local`;
const ADV = `adv.manage.${RUN}@dev.local`;
const clientName = `Manage Co ${RUN}`;
const domain = `manage-${RUN}.example.com`;
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const put = async (who: string, url: string, body: object) => ctx.http().put(url).set('Cookie', await cookie(who)).send(body);
const row = async (who: string) => ((await get(who, '/api/v1/rankings/manage')).body as RankingClientView[]).find((r) => r.clientId === clientId);

beforeAll(async () => {
  ctx = await startApp();
  const p = ctx.prisma;
  const pm = await p.user.findUniqueOrThrow({ where: { email: AS.PM_OWN } });
  const webTeam = await p.team.findFirstOrThrow({ where: { department: 'WEB_DEV' } });
  const advTeam = await p.team.findFirstOrThrow({ where: { department: 'ADVANCED_SEO' } });
  await p.user.create({ data: { email: WEB, name: 'Web Manage', roles: ['TEAM_MEMBER'], teamId: webTeam.id } });
  await p.user.create({ data: { email: ADV, name: 'Adv Manage', roles: ['TEAM_MEMBER'], teamId: advTeam.id } });
  clientId = (await p.client.create({ data: { companyName: clientName, website: `https://${domain}/`, market: 'IN', pmId: pm.id } })).id;
  const pipeline = await p.pipeline.findFirstOrThrow({ where: { department: 'SEO', active: true }, include: { stages: { orderBy: { order: 'asc' } } } });
  await p.project.create({ data: { clientId, department: 'SEO', pipelineId: pipeline.id, stageId: pipeline.stages[0]!.id, type: 'RETAINER', pmId: pm.id } });
  const contact = await post('PM_OWN', `/api/v1/clients/${clientId}/contacts`, { role: 'MARKETING', name: 'Manage Owner', email: `owner.${RUN}@${domain}` });
  expect(contact.status, JSON.stringify(contact.body)).toBe(201);
  contactId = contact.body.id;
  await importRankingRuns(p, [
    { runId: `manage-${RUN}`, domain, department: 'SEO', checkedOn: '2026-12-12', baselineOn: null, reportSentAt: null, keywords: [{ keyword: `manage kw ${RUN}`, position: 5, previousPosition: 8, baselinePosition: null, rankingUrl: null }] },
  ]);
});

afterAll(async () => ctx?.close());

describe('client management', () => {
  it('lists the SEO team its clients with no settings yet', async () => {
    expect(await row('TEAM_MEMBER')).toMatchObject({ clientName, department: 'SEO', active: true, variant: 'REGULAR', contactIds: [], notes: null, runs: 1, lastRunOn: '2026-12-12' });
    expect((await row('TEAM_MEMBER'))!.recipients).toEqual([{ contactId, label: expect.any(String), hasEmail: true }]);
    expect(JSON.stringify(await row('TEAM_MEMBER'))).not.toContain(`owner.${RUN}`);
    // Another SEO team does not see it; Admin and PMs do.
    expect(await row(ADV)).toBeUndefined();
    for (const who of ['ADMIN', 'PM_OTHER']) expect(await row(who), who).toBeTruthy();
  });

  it('Accounts, HR and other teams are refused', async () => {
    for (const who of ['ACCOUNTS', 'HR', WEB]) {
      expect((await get(who, '/api/v1/rankings/manage')).status, who).toBe(403);
      expect((await put(who, `/api/v1/rankings/manage/${clientId}`, { department: 'SEO', active: false, variant: 'REGULAR' })).status, who).toBe(403);
    }
    // The other SEO team cannot change it.
    expect((await put(ADV, `/api/v1/rankings/manage/${clientId}`, { department: 'SEO', active: false, variant: 'REGULAR' })).status).toBe(404);
    expect((await put(ADV, `/api/v1/rankings/manage/${clientId}`, { department: 'ADVANCED_SEO', active: false, variant: 'REGULAR' })).status).toBe(404);
  });

  it('saves the defaults, and a new report draft starts from them', async () => {
    const res = await put('TEAM_MEMBER', `/api/v1/rankings/manage/${clientId}`, { department: 'SEO', active: true, variant: 'GA', contactIds: [contactId], notes: `Send by the 5th ${RUN}` });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ variant: 'GA', contactIds: [contactId], notes: `Send by the 5th ${RUN}` });
    expect((await put('TEAM_MEMBER', `/api/v1/rankings/manage/${clientId}`, { department: 'SEO', active: true, variant: 'GA', contactIds: ['not-theirs'] })).status).toBe(400);
    const check = await ctx.prisma.rankingCheck.findUniqueOrThrow({ where: { externalId: `manage-${RUN}` } });
    const draft = (await post('TEAM_MEMBER', `/api/v1/rankings/runs/${check.id}/report`)).body as RankingReportView;
    expect(draft).toMatchObject({ variant: 'GA', contactIds: [contactId] });
    expect(draft.body).toContain('Google Analytics reports');
  });

  it('pausing takes the client out of run slot clients', async () => {
    const names = async () => ((await get('TEAM_MEMBER', '/api/v1/rankings/slots/options')).body as RankingSlotOptionsView).teams[0]!.clients.map((c) => c.name);
    expect(await names()).toContain(clientName);
    await put('TEAM_MEMBER', `/api/v1/rankings/manage/${clientId}`, { department: 'SEO', active: false, variant: 'GA', contactIds: [contactId] }).then((r) => expect(r.status).toBe(200));
    expect(await names()).not.toContain(clientName);
    expect(await row('TEAM_MEMBER')).toMatchObject({ active: false });
    await put('TEAM_MEMBER', `/api/v1/rankings/manage/${clientId}`, { department: 'SEO', active: true, variant: 'GA', contactIds: [contactId] }).then((r) => expect(r.status).toBe(200));
    expect(await names()).toContain(clientName);
  });
});

function xlsx(rows: string[][]): Buffer {
  const sheet = new ReportSheet('Report');
  for (const cells of rows) sheet.rows.push({ cells, style: 'body' });
  return Buffer.from(buildReportXlsx([sheet]));
}

describe('upload previous ranking', () => {
  const upload = async (who: string, file: Buffer | null, department = 'SEO', id = clientId) => {
    const req = ctx.http().post(`/api/v1/rankings/manage/${id}/baseline`).set('Cookie', await cookie(who)).field('department', department);
    return file ? req.attach('file', file, 'Manage Co old report.xlsx') : req;
  };
  const report = xlsx([
    [`${clientName} Keyword Ranking Report`, '', ''],
    ['Keyword', '1st October 2026', '30th November 2026'],
    [`manage kw ${RUN}`, '20', '14'],
    ['manage other kw', 'Not in 100', '61'],
  ]);

  it('starts with no previous ranking; the SEO team uploads one and the newest date is used', async () => {
    expect(await row('TEAM_MEMBER')).toMatchObject({ baseline: null });
    const res = await upload('TEAM_MEMBER', report);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const out = res.body as RankingBaselineUploadedView;
    expect(out).toMatchObject({ dateLabel: '30th November 2026', dates: ['2026-10-01', '2026-11-30'] });
    expect(out.client.baseline).toMatchObject({ baselineOn: '2026-11-30', sourceFilename: 'Manage Co old report.xlsx', keywords: 2, uploadedByName: 'Manoj Member' });
    const saved = await ctx.prisma.rankingBaselineRow.findMany({ where: { baselineId: out.client.baseline!.id }, orderBy: { position: 'asc' } });
    expect(saved.map((r) => [r.normalizedKeyword, r.position])).toEqual([[`manage kw ${RUN}`, 14], ['manage other kw', 61]]);
    expect((await row('PM_OWN'))?.baseline?.id).toBe(out.client.baseline!.id);
  });

  it('refuses a file it cannot read, another team, and roles without rankings.manage', async () => {
    expect((await upload('TEAM_MEMBER', null)).status).toBe(400);
    const bad = await upload('TEAM_MEMBER', xlsx([['Keyword', 'Rank'], ['x', '1']]));
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toContain('Keyword column with date columns');
    expect((await upload(ADV, report, 'ADVANCED_SEO')).status).toBe(404);
    expect((await upload(ADV, report, 'SEO')).status).toBe(404);
    for (const who of ['ACCOUNTS', 'HR', WEB]) expect((await upload(who, report)).status, who).toBe(403);
  });

  it('removes it again; another team cannot', async () => {
    const id = (await row('TEAM_MEMBER'))!.baseline!.id;
    const del = async (who: string) => ctx.http().delete(`/api/v1/rankings/manage/${clientId}/baseline/${id}`).set('Cookie', await cookie(who));
    expect((await del(ADV)).status).toBe(404);
    for (const who of ['ACCOUNTS', 'HR', WEB]) expect((await del(who)).status, who).toBe(403);
    expect((await del('TEAM_MEMBER')).status).toBe(200);
    expect(await row('TEAM_MEMBER')).toMatchObject({ baseline: null });
  });
});
