// Rankings buttons (PRD 6.4, as SERP Console): Download Excel, Upload verified Excel, Start, Make urgent,
// Cancel, Rerun failed and Delete run, the run queue, and the report's Compare against, Regenerate,
// Reject and Mark as sent manually. Invented companies only; mail goes to the fake Gmail.
import { importRankingRuns, processRankingRuns, type RankCheckResult } from '@opshub/db';
import { readFirstSheet } from '@opshub/integrations';
import type { RankingClientView, RankingFileCheckView, RankingLineView, RankingQueueDetailView, RankingReportRowView, RankingReportView, RankingRunCreatedView, RankingRunDetailView, RankingRunView } from '@opshub/shared';
import type { Response as SuperRes } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { changeLabel } from '../src/rankings/ranking-checks.service';
import { buildReportXlsx, ReportSheet, type Cell } from '../src/worklog/report-xlsx';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let clientId = '';
const clientName = `Button Co ${RUN}`;
const domain = `button-${RUN}.example.com`;
const ADV = `adv.btn.${RUN}@dev.local`;
const WEB = `web.btn.${RUN}@dev.local`;
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) => ctx.http().get(`/api/v1/rankings${url}`).set('Cookie', await cookie(who));
const del = async (who: string, url: string) => ctx.http().delete(`/api/v1/rankings${url}`).set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) => ctx.http().post(`/api/v1/rankings${url}`).set('Cookie', await cookie(who)).send(body);
const patch = async (who: string, url: string, body: object) => ctx.http().patch(`/api/v1/rankings${url}`).set('Cookie', await cookie(who)).send(body);
const put = async (who: string, url: string, file: Buffer | null, fields: Record<string, string> = {}, name = 'keywords.xlsx') => {
  let req = ctx.http().post(`/api/v1/rankings${url}`).set('Cookie', await cookie(who));
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  return file ? req.attach('file', file, name) : req;
};
const excel = async (who: string, checkId: string) => {
  const res = await ctx.http().get(`/api/v1/rankings/runs/${checkId}/excel`).set('Cookie', await cookie(who)).buffer(true).parse((r: SuperRes, done: (e: Error | null, b: Buffer) => void) => {
    const parts: Buffer[] = [];
    const s = r as unknown as NodeJS.ReadableStream;
    s.on('data', (c: Buffer) => parts.push(c));
    s.on('end', () => done(null, Buffer.concat(parts)));
  });
  return { status: res.status, name: String(res.headers['content-disposition']), rows: res.status === 200 ? table(res.body as Buffer) : [] };
};
const table = (bytes: Buffer) => [...readFirstSheet(new Uint8Array(bytes)).values()].map((r) => Array.from({ length: Math.max(...r.keys()) }, (_, i) => r.get(i + 1) ?? ''));
function xlsx(rows: Cell[][]): Buffer {
  const sheet = new ReportSheet('Keywords');
  for (const cells of rows) sheet.rows.push({ cells, style: 'body' });
  return Buffer.from(buildReportXlsx([sheet]));
}
const HEAD = ['Keywords', 'Full URL', 'URL', 'Concatenate', 'Location', 'Domain', 'Language', 'Status', 'Ranks', 'Ranking URL'];
const kw = (k: string, location = 'India') => [k, 'demo.example.com', '*demo.*', '', location, 'google.co.in', 'English', 'Pending', '', ''];
const create = async (rows = [kw('red widgets'), kw('blue widgets'), kw('red widgets', 'Dubai')], name = 'Button keywords.xlsx') =>
  ((await put('TEAM_MEMBER', '/queue', xlsx([HEAD, ...rows]), { clientId, department: 'SEO' }, name)).body as RankingRunCreatedView).run;

/** The worker, with ranks picked by the test: "keyword|location" to a position, null for not in 100, or 'fail'. */
const work = async (ranks: Record<string, number | null | 'fail'>) => {
  const check = async (r: { keyword: string; locationName: string }): Promise<RankCheckResult> => {
    const p = ranks[`${r.keyword}|${r.locationName}`];
    if (p === 'fail' || p === undefined) return { ok: false, retryable: false, error: 'Internal Error.' };
    return { ok: true, position: p, display: p === null ? 'Not in 100' : String(p), rankingUrl: p === null ? null : 'https://demo.example.com/page' };
  };
  await processRankingRuns(ctx.prisma as never, check, { parallel: 3, recheckDelayMs: 1 });
};
const seo = async (externalId: string, checkedOn: string, keywords: Array<[string, number | null, number | null]>, reportSentAt: string | null = null, more: { comparedOn?: string; clientReportOn?: string } = {}) => {
  await importRankingRuns(ctx.prisma as never, [
    { runId: externalId, domain, department: 'SEO', checkedOn, baselineOn: null, reportSentAt, ...more, keywords: keywords.map(([keyword, position, previousPosition]) => ({ keyword, position, previousPosition, baselinePosition: null, rankingUrl: null })) },
  ]);
  return ctx.prisma.rankingCheck.findUnique({ where: { externalId } });
};

beforeAll(async () => {
  ctx = await startApp();
  const p = ctx.prisma;
  for (const [email, department] of [[ADV, 'ADVANCED_SEO'], [WEB, 'WEB_DEV']] as const) {
    const team = await p.team.findFirstOrThrow({ where: { department } });
    await p.user.create({ data: { email, name: `Buttons ${department}`, roles: ['TEAM_MEMBER'], teamId: team.id } });
  }
  const demo = await p.project.findFirstOrThrow({ where: { department: 'SEO', client: { companyName: 'Demo Co' } }, select: { department: true, pipelineId: true, stageId: true, packageId: true, type: true, pmId: true, teamId: true } });
  const pm = await p.user.findUniqueOrThrow({ where: { email: AS.PM_OWN } });
  clientId = (await p.client.create({ data: { companyName: clientName, website: `https://${domain}/`, market: 'IN', pmId: pm.id } })).id;
  await p.project.create({ data: { ...demo, clientId } });
});
beforeEach(async () => {
  // One shared line: other suites' runs must not be picked up by these.
  await ctx.prisma.rankingRun.updateMany({ where: { status: { in: ['QUEUED', 'RUNNING'] } }, data: { status: 'CANCELLED' } });
  await ctx.prisma.rankingRun.deleteMany({ where: { clientId } });
  await ctx.prisma.rankingCheck.deleteMany({ where: { clientId } });
});
afterAll(async () => ctx?.close());

describe('who may press what', () => {
  it('Accounts, HR and other teams are refused everywhere; the other SEO team does not find the run', async () => {
    const check = (await seo(`btn-who-${RUN}`, '2026-12-01', [['red widgets', 4, null]]))!;
    const run = await create();
    const file = xlsx([['Keywords', 'Ranks'], ['red widgets', 3]]);
    const calls = (who: string) => [
      () => excel(who, check.id),
      () => put(who, `/runs/${check.id}/verified`, file),
      () => del(who, `/runs/${check.id}`),
      () => get(who, `/queue/${run.id}`),
      () => post(who, `/queue/${run.id}/start`),
      () => post(who, `/queue/${run.id}/urgent`, { reason: 'due today' }),
      () => post(who, `/queue/${run.id}/cancel`),
      () => post(who, `/queue/${run.id}/rerun-failed`),
      () => del(who, `/queue/${run.id}`),
      () => post(who, '/manage/bulk', { clients: [{ clientId, department: 'SEO' }], set: { active: false } }),
    ];
    for (const who of ['ACCOUNTS', 'HR', WEB]) for (const [i, call] of calls(who).entries()) expect((await call()).status, `${who} ${i}`).toBe(403);
    for (const who of ['ACCOUNTS', 'HR', WEB]) {
      expect((await get(who, '/queue/line')).status, who).toBe(403);
      expect((await put(who, '/queue/check', file)).status, who).toBe(403);
    }
    for (const [i, call] of calls(ADV).entries()) expect((await call()).status, `ADV ${i}`).toBe(404);
    for (const who of ['ADMIN', 'PM_OWN', 'PM_OTHER', 'TEAM_LEADER', 'TEAM_MEMBER']) expect((await excel(who, check.id)).status, who).toBe(200);
    expect((await ctx.prisma.rankingCheck.count({ where: { id: check.id } })) + (await ctx.prisma.rankingRun.count({ where: { id: run.id, status: 'UPLOADED' } }))).toBe(2);
  });
});

describe('from the file to the results', () => {
  it('reads the file first and saves nothing', async () => {
    const before = await ctx.prisma.rankingRun.count();
    const res = await put('TEAM_MEMBER', '/queue/check', xlsx([HEAD, kw('red widgets'), kw('no location', '')]));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const found = res.body as RankingFileCheckView;
    expect(found).toMatchObject({ rows: 1, problemCount: 1, problems: [{ rowNumber: 3, reason: 'Missing Location' }] });
    expect(found.columns).toContain('Location');
    expect((await put('TEAM_MEMBER', '/queue/check', Buffer.from('nope'))).status).toBe(400);
    expect(await ctx.prisma.rankingRun.count()).toBe(before);
  });

  it('waits for Start run; an urgent run goes first and the other team sees only the team and the reason', async () => {
    const first = await create();
    expect(first.status).toBe('UPLOADED');
    // A double click makes one run.
    expect((await create()).id).toBe(first.id);
    await work({ 'red widgets|India': 1 });
    expect((await ctx.prisma.rankingRun.findUniqueOrThrow({ where: { id: first.id } })).status).toBe('UPLOADED');

    expect((await post('TEAM_MEMBER', `/queue/${first.id}/start`, { urgent: true })).status).toBe(400);
    expect((await post('TEAM_MEMBER', `/queue/${first.id}/start`)).status).toBe(200);
    expect((await post('TEAM_MEMBER', `/queue/${first.id}/start`)).status).toBe(409);
    const second = await create([kw('green widgets')], 'second.xlsx');
    expect((await post('TEAM_MEMBER', `/queue/${second.id}/urgent`, { reason: 'due today' })).status).toBe(409);
    await post('TEAM_MEMBER', `/queue/${second.id}/start`);
    expect((await post('TEAM_MEMBER', `/queue/${second.id}/urgent`, { reason: 'x' })).status).toBe(400);
    const moved = await post('TEAM_MEMBER', `/queue/${second.id}/urgent`, { reason: 'due today' });
    expect((moved.body as RankingQueueDetailView).run).toMatchObject({ urgent: true, urgentReason: 'due today', inLine: 0 });

    const mine = (await get('TEAM_MEMBER', '/queue/line')).body as RankingLineView[];
    expect(mine.map((r) => [r.position, r.runId, r.urgent])).toEqual([[1, second.id, true], [2, first.id, false]]);
    const other = await get(ADV, '/queue/line');
    expect(other.body[0]).toMatchObject({ own: false, department: 'SEO', runId: null, clientName: null, urgentReason: 'due today' });
    expect(JSON.stringify(other.body)).not.toContain(clientName);
    await work({ 'green widgets|India': 5 });
    expect((await ctx.prisma.rankingRun.findUniqueOrThrow({ where: { id: second.id } })).status).toBe('DONE');
  });

  it('Cancel run stops it with no results, and a cancelled run can be deleted', async () => {
    const run = await create();
    await post('TEAM_MEMBER', `/queue/${run.id}/start`);
    await ctx.prisma.rankingRun.update({ where: { id: run.id }, data: { status: 'RUNNING' } });
    expect((await del('TEAM_MEMBER', `/queue/${run.id}`)).status).toBe(409);
    expect(((await post('TEAM_MEMBER', `/queue/${run.id}/cancel`)).body as RankingQueueDetailView).run.status).toBe('CANCELLED');
    await work({ 'red widgets|India': 1 });
    expect(await ctx.prisma.rankingCheck.count({ where: { clientId } })).toBe(0);
    expect((await post('TEAM_MEMBER', `/queue/${run.id}/cancel`)).status).toBe(409);
    expect((await del('TEAM_MEMBER', `/queue/${run.id}`)).status).toBe(200);
  });

  it('Rerun failed checks only the failed keywords and fills in the same results', async () => {
    await seo(`btn-old-${RUN}`, '2026-12-01', [['red widgets', 9, null], ['blue widgets', 20, null]], null, { clientReportOn: '2026-12-01' });
    const run = await create();
    await post('TEAM_MEMBER', `/queue/${run.id}/start`);
    await work({ 'red widgets|India': 4, 'blue widgets|India': 'fail', 'red widgets|Dubai': null });
    const checkId = (await ctx.prisma.rankingRun.findUniqueOrThrow({ where: { id: run.id } })).checkId!;
    let detail = (await get('TEAM_MEMBER', `/runs/${checkId}`)).body as RankingRunDetailView;
    expect(detail).toMatchObject({ source: 'OPS_HUB', queueRunId: run.id, busy: false, reportId: null, failedRows: [{ keyword: 'blue widgets', locationName: 'India', error: 'Internal Error.' }] });
    expect(detail.keywordRows.map((k) => [k.keyword, k.position, k.previousPosition, k.locationName])).toEqual([
      ['red widgets', 4, 9, 'India'],
      ['red widgets (Dubai)', null, null, 'Dubai'],
    ]);

    expect((await post('TEAM_MEMBER', `/queue/${run.id}/rerun-failed`)).status).toBe(200);
    expect((await del('TEAM_MEMBER', `/runs/${checkId}`)).status).toBe(409);
    expect((await get('TEAM_MEMBER', `/runs/${checkId}`)).body.busy).toBe(true);
    // Only blue is asked again: red would fail here if it were.
    await work({ 'blue widgets|India': 7 });
    detail = (await get('TEAM_MEMBER', `/runs/${checkId}`)).body as RankingRunDetailView;
    expect(detail.failedRows).toEqual([]);
    expect(detail.keywordRows.map((k) => [k.keyword, k.position, k.previousPosition])).toEqual([
      ['red widgets', 4, 9],
      ['blue widgets', 7, 20],
      ['red widgets (Dubai)', null, null],
    ]);
    expect((await post('TEAM_MEMBER', `/queue/${run.id}/rerun-failed`)).status).toBe(422);
    // Refused once a report exists.
    await ctx.prisma.rankingRunRow.updateMany({ where: { runId: run.id, keyword: 'blue widgets' }, data: { status: 'FAILED' } });
    await post('TEAM_MEMBER', `/runs/${checkId}/report`);
    expect((await post('TEAM_MEMBER', `/queue/${run.id}/rerun-failed`)).status).toBe(409);
  });
});

describe('Download Excel and Upload verified Excel', () => {
  it("uses SERP Console's change words", () => {
    expect([changeLabel(3, 7), changeLabel(7, 3), changeLabel(5, 5), changeLabel(5, null), changeLabel(null, 5), changeLabel(null, null)]).toEqual(['↑ +4', '↓ -4', '→ 0', '↑ New', '↓ Lost', '-']);
  });

  it('gives the template back with the ranks, takes the corrected file, all rows or none', async () => {
    await seo(`btn-old-${RUN}`, '2026-12-01', [['red widgets', 9, null], ['blue widgets', 20, null]], null, { clientReportOn: '2026-12-01' });
    const run = await create();
    await post('TEAM_MEMBER', `/queue/${run.id}/start`);
    await work({ 'red widgets|India': 4, 'blue widgets|India': 'fail', 'red widgets|Dubai': null });
    const checkId = (await ctx.prisma.rankingRun.findUniqueOrThrow({ where: { id: run.id } })).checkId!;
    const file = await excel('TEAM_MEMBER', checkId);
    expect(file.name).toContain('Button keywords.xlsx');
    expect(file.rows[0]).toEqual(['Keywords', 'Full URL', 'URL', 'Concatenate', 'Location', 'Domain', 'Language', 'Status', 'Previous (1st December 2026)', 'Ranks', 'Change', 'Ranking URL']);
    const by = file.rows.slice(1).map((r) => [r[0], r[4], r[7], r[8], r[9], r[10]]);
    expect(by).toEqual([
      ['red widgets', 'India', 'Completed', '9', '4', '↑ +5'],
      ['blue widgets', 'India', 'Failed', '', '', '-'],
      ['red widgets', 'Dubai', 'Completed', '-', 'Not in 100', '-'],
    ]);

    const rank = (i: number, value: string) => file.rows.map((r, n) => (n === i ? r.map((c, x) => (x === 9 ? value : c)) : r));
    const bad = await put('TEAM_MEMBER', `/runs/${checkId}/verified`, xlsx(rank(1, '140')));
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).toContain('Row 2');
    const wrong = await put('TEAM_MEMBER', `/runs/${checkId}/verified`, xlsx([['Keywords', 'Ranks'], ['another keyword', 2]]));
    expect(wrong.status).toBe(400);
    expect(JSON.stringify(wrong.body)).toContain('does not match the run');
    expect((await put('TEAM_MEMBER', `/runs/${checkId}/verified`, xlsx(file.rows.slice(0, 3)))).status).toBe(400);
    expect((await put('TEAM_MEMBER', `/runs/${checkId}/verified`, null)).status).toBe(400);
    expect((await get('TEAM_MEMBER', `/runs/${checkId}`)).body.keywordRows[0].position).toBe(4);

    // Sorted another way in Excel, with the Dubai row corrected and the failed one filled in.
    const fixed = [file.rows[0]!, rank(3, '12')[3]!, rank(2, '6')[2]!, file.rows[1]!];
    const ok = await put('TEAM_MEMBER', `/runs/${checkId}/verified`, xlsx(fixed), {}, 'checked by hand.xlsx');
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body as RankingReportView).toMatchObject({ checkId, status: 'DRAFT', sendCount: 0 });
    const detail = (await get('TEAM_MEMBER', `/runs/${checkId}`)).body as RankingRunDetailView;
    expect(detail).toMatchObject({ verifiedFilename: 'checked by hand.xlsx', failedRows: [], reportStatus: 'DRAFT' });
    expect(detail.keywordRows.map((k) => [k.keyword, k.position, k.previousPosition])).toEqual([
      ['red widgets', 4, 9],
      ['blue widgets', 6, 20],
      ['red widgets (Dubai)', 12, null],
    ]);
  });

  it('a SERP Console run too: asks before correcting a sent report, and the copy keeps the correction', async () => {
    const ext = `btn-serp-${RUN}`;
    const rows: Array<[string, number | null, number | null]> = [['red widgets', 4, 9], ['blue widgets', null, 20]];
    const check = (await seo(ext, '2026-12-10', rows, '2026-12-11T09:00:00Z', { comparedOn: '2026-11-20' }))!;
    const file = await excel('TEAM_MEMBER', check.id);
    expect(file.rows[0]![0]).toBe('Keywords');
    expect(file.rows[2]).toEqual(['blue widgets', 'Completed', '20', 'Not in 100', '↓ Lost', '']);
    const fixed = xlsx([['Keywords', 'Ranks'], ['blue widgets', 15], ['red widgets', 4]]);
    const ask = await put('TEAM_MEMBER', `/runs/${check.id}/verified`, fixed);
    expect([ask.status, ask.body.error.code]).toEqual([409, 'ALREADY_SENT']);
    const ok = await put('TEAM_MEMBER', `/runs/${check.id}/verified`, fixed, { resend: 'true' });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect((ok.body as RankingReportView).subject).toMatch(/\(Updated\)$/);
    expect(ok.body).toMatchObject({ status: 'DRAFT', sendCount: 1 });
    const row = ((await get('TEAM_MEMBER', `/reports?clientId=${clientId}`)).body as RankingReportRowView[])[0];
    expect(row!.status).toBe('DRAFT');
    await seo(ext, '2026-12-10', rows, null);
    expect(await ctx.prisma.rankingKeyword.findFirstOrThrow({ where: { checkId: check.id, keyword: 'blue widgets' } })).toMatchObject({ position: 15, previousPosition: 20 });
    expect((await ctx.prisma.rankingCheck.findUniqueOrThrow({ where: { id: check.id } })).reportSentAt).not.toBeNull();
  });

  it('is refused once a later report compares with the run; without one the next run follows', async () => {
    const a = (await seo(`btn-a-${RUN}`, '2026-12-01', [['red widgets', 9, null]]))!;
    const b = (await seo(`btn-b-${RUN}`, '2026-12-15', [['red widgets', 5, 9]], null, { comparedOn: '2026-12-01' }))!;
    const file = (n: number) => xlsx([['Keywords', 'Ranks'], ['red widgets', n]]);
    expect((await put('TEAM_MEMBER', `/runs/${a.id}/verified`, file(8))).status).toBe(200);
    expect(await ctx.prisma.rankingKeyword.findFirstOrThrow({ where: { checkId: b.id } })).toMatchObject({ previousPosition: 8 });
    await post('TEAM_MEMBER', `/runs/${b.id}/report`);
    expect((await put('TEAM_MEMBER', `/runs/${a.id}/verified`, file(7))).status).toBe(409);
  });

  it("gives a SERP Console run's own keyword file back, in its order, against the ranks the client last got", async () => {
    const ext = `btn-full-${RUN}`;
    const col = { fullUrl: 'demo.example.com', targetUrl: '*demo.*', seDomain: 'google.ae', languageName: 'English' };
    const kw = (keyword: string, position: number | null, previousPosition: number | null, previousListed: boolean, locationName = 'Dubai') => ({ keyword, position, previousPosition, previousListed, baselinePosition: null, rankingUrl: position ? 'https://demo.example.com/a' : null, locationName, ...col });
    const feed = { runId: ext, domain, department: 'SEO' as const, checkedOn: '2026-12-29', baselineOn: '2026-10-01', comparedOn: '2026-12-16', clientReportOn: null, sourceFilename: 'Button Co.xlsx', reportSentAt: null, keywords: [kw('site guards', 2, 9, true), kw('top guards', null, null, true), kw('new guards', null, null, false), kw('site guards (Sharjah)', 1, 2, true, 'Sharjah')] };
    await importRankingRuns(ctx.prisma as never, [feed]);
    const check = await ctx.prisma.rankingCheck.findUniqueOrThrow({ where: { externalId: ext } });
    const out = await excel('TEAM_MEMBER', check.id);
    expect(out.name).toContain('Button Co.xlsx');
    expect(out.rows).toEqual([
      ['Keywords', 'Full URL', 'URL', 'Concatenate', 'Location', 'Domain', 'Language', 'Status', 'Previous (16th December 2026)', 'Ranks', 'Change', 'Ranking URL'],
      ['site guards', 'demo.example.com', '*demo.*', 'site guards demo.example.com', 'Dubai', 'google.ae', 'English', 'Completed', '9', '2', '↑ +7', 'https://demo.example.com/a'],
      ['top guards', 'demo.example.com', '*demo.*', 'top guards demo.example.com', 'Dubai', 'google.ae', 'English', 'Completed', 'Not in 100', 'Not in 100', '-', ''],
      ['new guards', 'demo.example.com', '*demo.*', 'new guards demo.example.com', 'Dubai', 'google.ae', 'English', 'Completed', '-', 'Not in 100', '-', ''],
      ['site guards', 'demo.example.com', '*demo.*', 'site guards demo.example.com', 'Sharjah', 'google.ae', 'English', 'Completed', '2', '1', '↑ +1', 'https://demo.example.com/a'],
    ]);
    // The file starts a new run as it is, and comes back as the verified Excel in any order.
    const again = await put('TEAM_MEMBER', '/queue', xlsx(out.rows), { clientId, department: 'SEO' }, 'again.xlsx');
    expect((again.body as RankingRunCreatedView).run.totalRows).toBe(4);
    const results = await put('TEAM_MEMBER', '/queue', xlsx([['Keywords', 'Status', 'Ranks'], ['site guards', 'Completed', 2]]), { clientId, department: 'SEO' }, 'results.xlsx');
    expect(results.status).toBe(400);
    expect(JSON.stringify(results.body)).toContain('This looks like a results file');
    const [head, ...rows] = out.rows;
    const fixed = [head!, ...rows.reverse().map((r) => (r[4] === 'Sharjah' ? r.map((c, x) => (x === 9 ? '3' : c)) : r))];
    const ok = await put('TEAM_MEMBER', `/runs/${check.id}/verified`, xlsx(fixed));
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    // The report covers the same dates.
    expect(ok.body).toMatchObject({ periodStart: '2026-12-16', periodEnd: '2026-12-29' });
    const after = await excel('TEAM_MEMBER', check.id);
    expect(after.rows.slice(1).map((r) => [r[0], r[4], r[9], r[10]])).toEqual([['site guards', 'Dubai', '2', '↑ +7'], ['top guards', 'Dubai', 'Not in 100', '-'], ['new guards', 'Dubai', 'Not in 100', '-'], ['site guards', 'Sharjah', '3', '↓ -1']]);
    // The next copy keeps what was corrected here.
    await importRankingRuns(ctx.prisma as never, [{ ...feed, comparedOn: '2026-12-01' }]);
    expect((await excel('TEAM_MEMBER', check.id)).rows).toEqual(after.rows);
  });

  it('a draft written before SERP Console said the comparison takes its date, and keeps the words of the team', async () => {
    const ext = `btn-step-${RUN}`;
    const check = (await seo(ext, '2026-12-29', [['red widgets', 4, 5]], null, { comparedOn: '2026-12-22' }))!;
    const draft = (await post('TEAM_MEMBER', `/runs/${check.id}/report`)).body as RankingReportView;
    expect(draft).toMatchObject({ periodStart: '2026-12-22' });
    await patch('TEAM_MEMBER', `/reports/${draft.id}`, { body: `Our own words. ${draft.body}` });
    await seo(ext, '2026-12-29', [['red widgets', 4, 9]], null, { comparedOn: '2026-12-16' });
    const now = (await get('TEAM_MEMBER', `/reports/${draft.id}`)).body as RankingReportView;
    expect(now).toMatchObject({ periodStart: '2026-12-16', subject: `${clientName} Keyword Ranking Report 16th December 2026 - 29th December 2026` });
    expect(now.body).toBe(`Our own words. ${draft.body}`.replaceAll('22nd December 2026', '16th December 2026'));
  });
});

describe('Delete run', () => {
  it('deletes the run and its report, and the SERP Console copy does not bring it back', async () => {
    const ext = `btn-del-${RUN}`;
    const check = (await seo(ext, '2026-12-01', [['red widgets', 9, null]]))!;
    await post('TEAM_MEMBER', `/runs/${check.id}/report`);
    expect((await del('TEAM_MEMBER', `/runs/${check.id}`)).status).toBe(200);
    expect(await ctx.prisma.rankingReport.count({ where: { checkId: check.id } })).toBe(0);
    expect(await seo(ext, '2026-12-01', [['red widgets', 9, null]])).toBeNull();
    expect(((await get('ADMIN', `/runs?clientId=${clientId}`)).body as RankingRunView[]).length).toBe(0);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'RANKING_RUN_DELETED', entityId: check.id } })).toBe(1);
  });
});

describe('report buttons', () => {
  let report: RankingReportView;
  beforeEach(async () => {
    await seo(`btn-1-${RUN}`, '2026-11-01', [['red widgets', 30, null], ['blue widgets', 40, null]]);
    await seo(`btn-2-${RUN}`, '2026-12-01', [['red widgets', 9, 30], ['blue widgets', 20, 40]]);
    const c = (await seo(`btn-3-${RUN}`, '2026-12-15', [['red widgets', 5, 9], ['blue widgets', 7, 20]]))!;
    report = (await post('TEAM_MEMBER', `/runs/${c.id}/report`)).body as RankingReportView;
  });

  it('Compare against another date changes the ranks before and the dates in the email', async () => {
    expect(report.compareOptions.map((o) => o.date)).toEqual(['2026-12-01', '2026-11-01']);
    const res = await patch('TEAM_MEMBER', `/reports/${report.id}`, { compareWith: report.compareOptions[1]!.id });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ periodStart: '2026-11-01', subject: `${clientName} Keyword Ranking Report 1st November 2026 - 15th December 2026` });
    expect(res.body.body).toContain('1st November 2026 - 15th December 2026');
    expect(await ctx.prisma.rankingKeyword.findFirstOrThrow({ where: { checkId: report.checkId, keyword: 'red widgets' } })).toMatchObject({ position: 5, previousPosition: 30 });
    expect((await patch('TEAM_MEMBER', `/reports/${report.id}`, { compareWith: report.checkId })).status).toBe(400);
  });

  it('Regenerate writes the template again; Reject stops it until Back to draft', async () => {
    await patch('TEAM_MEMBER', `/reports/${report.id}`, { body: 'My own words' });
    expect((await post('TEAM_MEMBER', `/reports/${report.id}/regenerate`)).body.body).toBe(report.body);
    expect((await post('TEAM_MEMBER', `/reports/${report.id}/reject`)).body.status).toBe('REJECTED');
    expect((await patch('TEAM_MEMBER', `/reports/${report.id}`, { subject: 'x' })).status).toBe(422);
    expect((await post('PM_OWN', `/reports/${report.id}/send`)).status).toBe(422);
    expect((await post('TEAM_MEMBER', `/reports/${report.id}/reject`)).status).toBe(422);
    expect((await post('TEAM_MEMBER', `/reports/${report.id}/reopen`)).body.status).toBe('DRAFT');
    for (const who of ['ACCOUNTS', 'HR', WEB]) for (const b of ['regenerate', 'reject', 'reopen', 'sent-manually']) expect((await post(who, `/reports/${report.id}/${b}`)).status, `${who} ${b}`).toBe(403);
    for (const b of ['regenerate', 'reject', 'reopen']) expect((await post(ADV, `/reports/${report.id}/${b}`)).status, b).toBe(404);
  });

  it('Mark as sent manually keeps the file and sends no email', async () => {
    const url = `/reports/${report.id}/sent-manually`;
    const right = xlsx([['Demo report'], ['Keyword', '1st Dec'], ['Red  Widgets', 5]]);
    expect((await put('TEAM_MEMBER', url, right, { sentOn: '2099-01-01' })).status).toBe(400);
    expect((await put('TEAM_MEMBER', url, null, { sentOn: '2026-12-16' })).status).toBe(400);
    expect((await put('TEAM_MEMBER', url, xlsx([['Keyword'], ['something else']]), { sentOn: '2026-12-16' })).status).toBe(400);
    const emails = await ctx.prisma.communication.count();
    const ok = await put('TEAM_MEMBER', url, right, { sentOn: '2026-12-16' }, 'what they got.xlsx');
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ status: 'SENT', sentManually: true, sendCount: 1, communicationId: null, files: [{ fileName: 'what they got.xlsx' }] });
    expect(String(ok.body.sentAt)).toContain('2026-12-16');
    expect(await ctx.prisma.communication.count()).toBe(emails);
    expect(((await get('TEAM_MEMBER', `/reports?clientId=${clientId}`)).body as RankingReportRowView[])[0]!.status).toBe('SENT_MANUALLY');
    expect((await put('TEAM_MEMBER', url, right, { sentOn: '2026-12-16' })).status).toBe(422);
  });

  it('asks before a second email with the same subject', async () => {
    const p = ctx.prisma;
    const other = await p.rankingCheck.findUniqueOrThrow({ where: { externalId: `btn-2-${RUN}` } });
    await p.rankingReport.create({ data: { checkId: other.id, subject: report.subject, body: 'x', contactIds: [], ccContactIds: [], periodStart: other.checkedOn, periodEnd: other.checkedOn, status: 'SENT', createdById: (await p.user.findFirstOrThrow()).id } });
    const contact = await ctx.http().post(`/api/v1/clients/${clientId}/contacts`).set('Cookie', await cookie('PM_OWN')).send({ role: 'MARKETING', name: 'Button Owner', email: `owner.${Math.random().toString(36).slice(2)}@${domain}` });
    await patch('PM_OWN', `/reports/${report.id}`, { contactIds: [contact.body.id] });
    const ask = await post('PM_OWN', `/reports/${report.id}/send`);
    expect([ask.status, ask.body.error.code]).toEqual([409, 'SAME_SUBJECT']);
    const sent = await post('PM_OWN', `/reports/${report.id}/send`, { sameSubject: true });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    expect(sent.body).toMatchObject({ status: 'SENT', sentManually: false, sendCount: 1 });
  });
});

describe('Clients: report type and Pause', () => {
  it('sets the report type of several clients and pauses one', async () => {
    const mine = async () => ((await get('TEAM_MEMBER', '/manage')).body as RankingClientView[]).find((c) => c.clientId === clientId)!;
    expect(await mine()).toMatchObject({ reportConfirmed: false, consolidated: false, active: true });
    const one = [{ clientId, department: 'SEO' }];
    expect((await post('TEAM_MEMBER', '/manage/bulk', { clients: one, set: { reportType: 'CONSOLIDATED' } })).status).toBe(200);
    expect(await mine()).toMatchObject({ reportConfirmed: true, consolidated: true, active: true });
    await post('TEAM_MEMBER', '/manage/bulk', { clients: one, set: { active: false } });
    expect(await mine()).toMatchObject({ reportConfirmed: true, consolidated: true, active: false });
    await post('TEAM_MEMBER', '/manage/bulk', { clients: one, set: { reportType: 'NOT_CONFIRMED' } });
    expect(await mine()).toMatchObject({ reportConfirmed: false, consolidated: false });
    // One client outside the team: nothing changes.
    expect((await post('TEAM_MEMBER', '/manage/bulk', { clients: [...one, { clientId, department: 'ADVANCED_SEO' }], set: { active: true } })).status).toBe(404);
    expect((await mine()).active).toBe(false);
  });
});
