// Ranking reports (PRD 6.4 Reports): the client email for a run, drafted from SERP Console's template,
// edited, then sent through the Ops Hub inbox with the keyword table attached. Recipients are contact
// ids; who may send follows the inbox send rules. Against the fake Gmail (AGENTS.md).
import { importRankingRuns } from '@opshub/db';
import { FakeGmailClient, mimeToGmailPayload, parseGmailMessage } from '@opshub/integrations';
import type { RankingReportRowView, RankingReportView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GMAIL } from '../src/inbox/providers';
import { reportEmail, ordinalDate } from '../src/rankings/report-template';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let gmail: FakeGmailClient;
let demoId = '';
let contactId = '';
let checkId = '';
const clientName = `Report Co ${RUN}`;
const domain = `report-${RUN}.example.com`;
const address = `owner.${RUN}@${domain}`;
const runId = `report-${RUN}`;
const WEB = `web.report.${RUN}@dev.local`;
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(url).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await cookie(who)).send(body);
const patch = async (who: string, url: string, body: object) => ctx.http().patch(url).set('Cookie', await cookie(who)).send(body);

beforeAll(async () => {
  ctx = await startApp();
  gmail = ctx.app.get(GMAIL);
  const p = ctx.prisma;
  // A client of this run's own, so the demo numbers other tests check do not move.
  const pm = await p.user.findUniqueOrThrow({ where: { email: AS.PM_OWN } });
  demoId = (await p.client.create({ data: { companyName: clientName, website: `https://${domain}/`, market: 'IN', pmId: pm.id } })).id;
  const contact = await post('PM_OWN', `/api/v1/clients/${demoId}/contacts`, { role: 'MARKETING', name: 'Report Owner', email: address });
  expect(contact.status, JSON.stringify(contact.body)).toBe(201);
  contactId = contact.body.id;
  const webTeam = await p.team.findFirstOrThrow({ where: { department: 'WEB_DEV' } });
  await p.user.create({ data: { email: WEB, name: 'Web Reports', roles: ['TEAM_MEMBER'], teamId: webTeam.id } });
  await importRankingRuns(p, [
    {
      runId,
      domain,
      department: 'SEO',
      checkedOn: '2026-12-14',
      baselineOn: null,
      reportSentAt: null,
      keywords: [
        { keyword: `report keyword ${RUN}`, position: 3, previousPosition: 6, baselinePosition: 20, rankingUrl: 'https://demo.example.com/' },
        { keyword: `lost keyword ${RUN}`, position: null, previousPosition: 40, baselinePosition: null, rankingUrl: null },
      ],
    },
  ]);
  checkId = (await p.rankingCheck.findUniqueOrThrow({ where: { externalId: runId } })).id;
});

afterAll(async () => ctx?.close());

describe('ranking report template', () => {
  it('writes dates the way clients already get them', () => {
    expect(ordinalDate(new Date('2026-12-01T00:00:00Z'))).toBe('1st December 2026');
    expect(ordinalDate(new Date('2026-12-02T00:00:00Z'))).toBe('2nd December 2026');
    expect(ordinalDate(new Date('2026-12-13T00:00:00Z'))).toBe('13th December 2026');
    expect(ordinalDate(new Date('2026-12-23T00:00:00Z'))).toBe('23rd December 2026');
    const ga = reportEmail('GA', 'Demo Co', new Date('2026-12-01T00:00:00Z'), new Date('2026-12-15T00:00:00Z'));
    expect(ga.subject).toBe('Demo Co Keyword Ranking Report 1st December 2026 - 15th December 2026');
    expect(ga.body).toContain('Google Analytics reports');
  });
});

describe('who may work on reports', () => {
  it('Accounts, HR and other teams are refused', async () => {
    for (const who of ['ACCOUNTS', 'HR', WEB]) {
      expect((await get(who, '/api/v1/rankings/reports')).status, who).toBe(403);
      expect((await post(who, `/api/v1/rankings/runs/${checkId}/report`)).status, who).toBe(403);
    }
  });

  it('Admin, PMs and the SEO team see the run on the Reports tab', async () => {
    for (const who of ['ADMIN', 'PM_OWN', 'PM_OTHER', 'TEAM_LEADER', 'TEAM_MEMBER']) {
      const res = await get(who, `/api/v1/rankings/reports?clientId=${demoId}`);
      expect(res.status, who).toBe(200);
      const row = (res.body as RankingReportRowView[]).find((r) => r.checkId === checkId);
      expect(row, who).toMatchObject({ clientName, status: 'NO_DRAFT' });
    }
    expect((await get('ADMIN', '/api/v1/me')).body.permissions).toContain('rankings.report');
    expect((await get('ACCOUNTS', '/api/v1/me')).body.permissions).not.toContain('rankings.report');
  });

  it('a run already sent from SERP Console gets no new draft', async () => {
    const sent = await ctx.prisma.rankingCheck.findUniqueOrThrow({ where: { externalId: 'fake-demo-1' } });
    expect((await post('TEAM_MEMBER', `/api/v1/rankings/runs/${sent.id}/report`)).status).toBe(422);
  });
});

describe('draft, edit and send', () => {
  let report: RankingReportView;

  it('drafts from the template, once, with contacts by label only', async () => {
    const res = await post('TEAM_MEMBER', `/api/v1/rankings/runs/${checkId}/report`);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    report = res.body;
    expect(report).toMatchObject({ status: 'DRAFT', variant: 'REGULAR', checkedOn: '2026-12-14', periodEnd: '2026-12-14' });
    expect(report.subject).toBe(`${clientName} Keyword Ranking Report 14th December 2026 - 14th December 2026`);
    expect(report.body).toContain('Pleased to attach your website ranking report');
    expect(report.attachmentName).toBe(`${clientName} - Keyword Ranking Report - 14th December 2026 - 14th December 2026.xlsx`);
    expect(report.recipients.length).toBeGreaterThan(0);
    expect(report.recipients).toEqual([{ contactId, label: expect.any(String), hasEmail: true }]);
    expect(JSON.stringify(res.body)).not.toContain(address);
    // Opening it again returns the same draft.
    expect((await post('PM_OWN', `/api/v1/rankings/runs/${checkId}/report`)).body.id).toBe(report.id);
  });

  it('switching to the Google Analytics template rewrites the body; edits and recipients stick', async () => {
    let res = await patch('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}`, { variant: 'GA' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.body).toContain('Google Analytics reports');
    res = await patch('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}`, { body: `Dear Client,\n\nReport attached ${RUN}.`, contactIds: [contactId] });
    expect(res.body).toMatchObject({ variant: 'GA', contactIds: [contactId] });
    expect(res.body.body).toContain(`Report attached ${RUN}`);
    expect((await patch('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}`, { contactIds: ['not-their-contact'] })).status).toBe(400);
    expect((await patch('HR', `/api/v1/rankings/reports/${report.id}`, { subject: 'x' })).status).toBe(403);
  });

  it('downloads the keyword table that goes with it', async () => {
    const res = await get('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}/attachment`).then((r) => r);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toContain('Keyword Ranking Report');
  });

  it('a Team Member cannot send until the PM turns on client email; the draft stays a draft', async () => {
    const res = await post('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}/send`);
    expect(res.status).toBe(403);
    expect((await get('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}`)).body.status).toBe('DRAFT');
  });

  it('the PM sends it through the inbox with the Excel attached, once', async () => {
    const before = gmail.sent.length;
    const res = await post('PM_OWN', `/api/v1/rankings/reports/${report.id}/send`);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({ status: 'SENT', sentByName: expect.any(String) });
    expect(res.body.communicationId).toBeTruthy();
    expect(gmail.sent.length).toBe(before + 1);
    const sent = gmail.sent.at(-1)!;
    const parsed = parseGmailMessage({ id: sent.id, threadId: sent.threadId, payload: mimeToGmailPayload(sent.raw) });
    expect(parsed.to).toEqual([{ name: null, address }]);
    expect(parsed.subject).toBe(report.subject);
    expect(parsed.text).toContain(`Report attached ${RUN}`);
    expect(sent.raw).toContain('Keyword Ranking Report');
    // The run shows as sent; a second send is refused.
    expect((await ctx.prisma.rankingCheck.findUniqueOrThrow({ where: { id: checkId } })).reportSentAt).not.toBeNull();
    expect((await post('PM_OWN', `/api/v1/rankings/reports/${report.id}/send`)).status).toBe(422);
    expect((await patch('PM_OWN', `/api/v1/rankings/reports/${report.id}`, { subject: 'Changed' })).status).toBe(422);
    const rows = (await get('TEAM_MEMBER', `/api/v1/rankings/reports?clientId=${demoId}`)).body as RankingReportRowView[];
    expect(rows.find((r) => r.checkId === checkId)).toMatchObject({ status: 'SENT', reportId: report.id });
  });
});
