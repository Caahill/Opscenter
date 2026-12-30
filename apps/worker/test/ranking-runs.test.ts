// rankings.run (PRD 6.4 New run): works through a queued run with the fake DataForSEO, retries a
// failed keyword, and turns the finished run into a RankingCheck with previous and baseline positions.
import { randomBytes } from 'node:crypto';
import { importRankingRuns, isSharpDrop, PrismaClient, processRankingRuns, seedBase } from '@opshub/db';
import { FakeDataForSeo } from '@opshub/integrations';
import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';
import { JOBS, type JobContext } from '../src/jobs';

const RUN_HEX = randomBytes(4).toString('hex');
const RUN = 'abcdef'[parseInt(RUN_HEX[0]!, 16) % 6] + RUN_HEX.slice(1);
let prisma: PrismaClient;
let clientId: string;
let userId: string;
const dataForSeo = new FakeDataForSeo();
const tick = () => JOBS['rankings.run'].run({ prisma, now: () => new Date('2033-03-02T06:00:00Z'), dataForSeo } as JobContext, {});
const kw = (keyword: string, rowNumber: number) => ({ rowNumber, keyword, fullUrl: 'demo.example.com', targetUrl: '*demo.*', locationName: 'India', seDomain: 'google.co.in', languageName: 'English' });

beforeAll(async () => {
  prisma = new PrismaClient({ datasources: { db: { url: inject('testDatabaseUrl') } } });
  await seedBase(prisma);
  userId = (await prisma.user.create({ data: { email: `runs.${RUN}@dev.local`, name: `Runs Member ${RUN}`, roles: ['TEAM_MEMBER'] } })).id;
  clientId = (await prisma.client.create({ data: { companyName: `Runs Co ${RUN}`, market: 'IN', pmId: userId } })).id;
  // An earlier check: "demo widgets" was 30 then (the baseline), "flaky widgets" was 9.
  await prisma.rankingCheck.create({
    data: { externalId: `test:${RUN}`, clientId, department: 'SEO', checkedOn: new Date('2033-02-01'), clientReportOn: new Date('2033-02-01'), keywords: { create: [{ keyword: 'demo widgets', position: 30 }, { keyword: 'flaky widgets', position: 9 }] } },
  });
});
afterAll(() => prisma.$disconnect());

describe('rankings.run', () => {
  it('does nothing without a queued run', async () => {
    expect(await tick()).toMatchObject({ runId: null, checked: 0 });
  });

  it('checks every keyword, retries a failure, and makes a ranking check', async () => {
    const run = await prisma.rankingRun.create({
      data: { clientId, department: 'SEO', sourceFilename: 'keywords.xlsx', totalRows: 3, createdById: userId, rows: { create: [kw('demo widgets', 2), kw('flaky widgets', 3), kw('missing widgets', 4)] } },
    });
    expect(await tick()).toMatchObject({ runId: run.id, checked: 3, left: 1 });
    expect((await prisma.rankingRun.findUniqueOrThrow({ where: { id: run.id } })).status).toBe('RUNNING');
    expect(await prisma.rankingRunRow.findFirstOrThrow({ where: { runId: run.id, keyword: 'flaky widgets' } })).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'Internal Error.' });

    expect(await tick()).toMatchObject({ runId: run.id, checked: 1, left: 0 });
    const done = await prisma.rankingRun.findUniqueOrThrow({ where: { id: run.id } });
    expect(done.status).toBe('DONE');
    const check = await prisma.rankingCheck.findUniqueOrThrow({ where: { id: done.checkId! }, include: { keywords: true } });
    expect(check).toMatchObject({ externalId: `ops-run:${run.id}`, department: 'SEO', baselineOn: new Date('2033-02-01') });
    expect(check.checkedOn.toISOString().slice(0, 10)).toBe('2033-03-02');
    const byName = Object.fromEntries(check.keywords.map((k) => [k.keyword, k]));
    expect(byName['demo widgets']).toMatchObject({ previousPosition: 30, baselinePosition: 30 });
    expect(byName['demo widgets']!.position).toBeGreaterThan(0);
    expect(byName['flaky widgets']).toMatchObject({ previousPosition: 9 });
    expect(byName['missing widgets']).toMatchObject({ position: null, previousPosition: null, baselinePosition: null });
    const note = await prisma.notification.findFirstOrThrow({ where: { userId, dedupeKey: `ranking-run:${run.id}` } });
    expect(note).toMatchObject({ kind: 'RANKING_RUN_DONE', link: `/rankings/runs/${check.id}`, body: '3 keywords checked.' });
    expect(await tick()).toMatchObject({ runId: null });
  });

  it('marks a run failed when no keyword could be checked, without retrying a refused request', async () => {
    const run = await prisma.rankingRun.create({ data: { clientId, department: 'SEO', sourceFilename: 'bad.xlsx', totalRows: 1, createdById: userId, rows: { create: [kw('demo widgets', 2)] } } });
    const refusing = { mode: 'fake' as const, rank: async () => ({ ok: false as const, retryable: false, error: 'Invalid Field' }) };
    await JOBS['rankings.run'].run({ prisma, now: () => new Date(), dataForSeo: refusing } as JobContext, {});
    expect(await prisma.rankingRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({ status: 'FAILED', checkId: null });
    expect(await prisma.rankingRunRow.findFirst({ where: { runId: run.id } })).toMatchObject({ status: 'FAILED', attempts: 1 });
  });

  it('asks a sharp drop once more and keeps the better place', async () => {
    expect([isSharpDrop(1, 45), isSharpDrop(8, null), isSharpDrop(7, 11), isSharpDrop(30, 45), isSharpDrop(null, null)]).toEqual([true, true, false, false, false]);
    const other = (await prisma.client.create({ data: { companyName: `Drop Co ${RUN}`, market: 'IN', pmId: userId } })).id;
    await prisma.rankingCheck.create({ data: { externalId: `drop:${RUN}`, clientId: other, department: 'SEO', checkedOn: new Date('2033-02-01'), clientReportOn: new Date('2033-02-01'), keywords: { create: [{ keyword: 'fell', position: 2 }, { keyword: 'steady', position: 5 }, { keyword: 'gone', position: 6 }] } } });
    // A newer check of a different keyword list is not what this run compares with.
    await prisma.rankingCheck.create({ data: { externalId: `drop2:${RUN}`, clientId: other, department: 'SEO', checkedOn: new Date('2033-02-15'), clientReportOn: new Date('2033-02-15'), keywords: { create: [{ keyword: 'local list', position: 1 }] } } });
    const run = await prisma.rankingRun.create({ data: { clientId: other, department: 'SEO', sourceFilename: 'k.xlsx', totalRows: 3, createdById: userId, rows: { create: [kw('fell', 2), kw('steady', 3), kw('gone', 4)] } } });
    const answers: Record<string, Array<number | null>> = { fell: [48, 3], steady: [7], gone: [null, null] };
    const check = async (r: { keyword: string }) => {
      const position = answers[r.keyword]!.shift()!;
      return { ok: true as const, position, display: String(position), rankingUrl: null };
    };
    expect(await processRankingRuns(prisma, check, { parallel: 3, recheckDelayMs: 1 })).toMatchObject({ checked: 3, left: 0 });
    expect(answers).toEqual({ fell: [], steady: [], gone: [] });
    const done = await prisma.rankingRun.findUniqueOrThrow({ where: { id: run.id } });
    const keywords = await prisma.rankingKeyword.findMany({ where: { checkId: done.checkId! }, orderBy: { keyword: 'asc' }, select: { keyword: true, position: true, previousPosition: true } });
    expect(keywords).toEqual([
      { keyword: 'fell', position: 3, previousPosition: 2 },
      { keyword: 'gone', position: null, previousPosition: 6 },
      { keyword: 'steady', position: 7, previousPosition: 5 },
    ]);
  });

  it('compares with the ranks the client last got, never with a run nobody sent (as SERP Console)', async () => {
    const own = (await prisma.client.create({ data: { companyName: `Sent Co ${RUN}`, market: 'IN', pmId: userId } })).id;
    const check = (id: string, checkedOn: string, position: number | null, data: object = {}) =>
      prisma.rankingCheck.create({ data: { externalId: `${id}:${RUN}`, clientId: own, department: 'SEO', checkedOn: new Date(checkedOn), keywords: { create: [{ keyword: 'demo widgets', position }] }, ...data } });
    const go = async () => {
      const run = await prisma.rankingRun.create({ data: { clientId: own, department: 'SEO', sourceFilename: 'k.xlsx', totalRows: 1, createdById: userId, rows: { create: [kw('demo widgets', 2)] } } });
      await processRankingRuns(prisma, async () => ({ ok: true, position: 5, display: '5', rankingUrl: null }), { now: () => new Date('2033-03-02T06:00:00Z') });
      const done = await prisma.rankingRun.findUniqueOrThrow({ where: { id: run.id } });
      const { comparedOn, keywords } = await prisma.rankingCheck.findUniqueOrThrow({ where: { id: done.checkId! }, include: { keywords: true } });
      return [comparedOn?.toISOString().slice(0, 10) ?? null, keywords[0]!.previousPosition, keywords[0]!.previousListed];
    };
    await check('unsent', '2033-02-20', 8);
    expect(await go()).toEqual([null, null, false]);
    // Verified and sent in SERP Console two days after the run.
    await check('serp', '2033-02-01', 12, { clientReportOn: new Date('2033-02-03') });
    expect(await go()).toEqual(['2033-02-03', 12, true]);
    // An old report uploaded in Ops Hub, newer than that one.
    const up = (baselineOn: string, position: number | null) =>
      prisma.rankingBaseline.create({ data: { clientId: own, department: 'SEO', sourceFilename: 'old.xlsx', baselineOn: new Date(baselineOn), createdById: userId, rows: { create: [{ keyword: 'demo widgets', normalizedKeyword: 'demo widgets', position, display: '' }] } } });
    await up('2033-02-10', null);
    await up('2033-03-02', 77); // the run's own day is not "previous"
    expect(await go()).toEqual(['2033-02-10', null, true]);
    // A report sent from Ops Hub.
    const day = new Date('2033-02-25');
    await check('ops', '2033-02-25', 6, { report: { create: { subject: 's', body: 'b', contactIds: [], ccContactIds: [], periodStart: day, periodEnd: day, status: 'SENT', sendCount: 1, createdById: userId } } });
    expect(await go()).toEqual(['2033-02-25', 6, true]);
  });

  it('checks an urgent run first, leaves an uploaded one alone, and stops at Cancel run', async () => {
    const make = (file: string, data: object) =>
      prisma.rankingRun.create({ data: { clientId, department: 'SEO', sourceFilename: file, totalRows: 2, createdById: userId, rows: { create: [kw('demo widgets', 2), kw('more widgets', 3)] }, ...data } });
    const uploaded = await make('uploaded.xlsx', { status: 'UPLOADED', queuedAt: new Date('2020-01-01') });
    const waiting = await make('waiting.xlsx', { queuedAt: new Date('2020-01-02') });
    const urgent = await make('urgent.xlsx', { urgent: true, urgentReason: 'due today', urgentById: userId });
    let asked = 0;
    const cancels = async () => {
      asked++;
      await prisma.rankingRun.update({ where: { id: urgent.id }, data: { status: 'CANCELLED' } });
      return { ok: true as const, position: 3, display: '3', rankingUrl: null };
    };
    expect(await processRankingRuns(prisma, cancels, { parallel: 1, recheckDelayMs: 1 })).toMatchObject({ runId: urgent.id });
    expect(asked).toBe(1);
    expect(await prisma.rankingRun.findUniqueOrThrow({ where: { id: urgent.id } })).toMatchObject({ status: 'CANCELLED', checkId: null });
    // A run cancelled on its last keyword gets no results either.
    await prisma.rankingRunRow.deleteMany({ where: { runId: waiting.id, keyword: 'more widgets' } });
    const last = async () => {
      await prisma.rankingRun.update({ where: { id: waiting.id }, data: { status: 'CANCELLED' } });
      return { ok: true as const, position: 3, display: '3', rankingUrl: null };
    };
    expect(await processRankingRuns(prisma, last, { recheckDelayMs: 1 })).toMatchObject({ runId: waiting.id, left: 0 });
    expect(await prisma.rankingRun.findUniqueOrThrow({ where: { id: waiting.id } })).toMatchObject({ status: 'CANCELLED', checkId: null });
    expect((await prisma.rankingRun.findUniqueOrThrow({ where: { id: uploaded.id } })).status).toBe('UPLOADED');
    await prisma.rankingRun.deleteMany({ where: { id: { in: [uploaded.id, waiting.id, urgent.id] } } });
  });

  it('leaves runs waiting while no rank source is connected', async () => {
    const run = await prisma.rankingRun.create({ data: { clientId, department: 'SEO', sourceFilename: 'w.xlsx', totalRows: 1, createdById: userId, rows: { create: [kw('demo widgets', 2)] } } });
    expect(await JOBS['rankings.run'].run({ prisma, now: () => new Date(), dataForSeo: null } as JobContext, {})).toEqual({ mode: 'off', checked: 0 });
    expect((await prisma.rankingRun.findUniqueOrThrow({ where: { id: run.id } })).status).toBe('QUEUED');
    await prisma.rankingRun.delete({ where: { id: run.id } });
  });

  it('matches SERP Console runs by website, then by a name only one client has', async () => {
    const make = (companyName: string, website?: string) => prisma.client.create({ data: { companyName, website, market: 'IN', pmId: userId } });
    const site = await make(`Site Co ${RUN}`, `https://www.site-${RUN}.example.com/`);
    const named = await make(`Named Co ${RUN} Pvt. Ltd.`);
    await make(`Twin Co ${RUN}`);
    await make(`Twin Co ${RUN} Pty Ltd`);
    const feed = (id: string, domain: string, clientName: string) => ({ runId: `${id}:${RUN}`, domain, clientName, department: 'SEO' as const, checkedOn: '2033-01-05', baselineOn: null, reportSentAt: null, keywords: [{ keyword: 'demo', position: 4, previousPosition: null, baselinePosition: null, rankingUrl: null }] });
    expect(await importRankingRuns(prisma, [feed('a', `site-${RUN}.example.com`, 'Another name'), feed('b', 'unknown.example.com', `NAMED CO ${RUN}`), feed('c', '', `Twin Co ${RUN}`), feed('d', '', '')])).toEqual({ imported: 2, unmatched: 2 });
    expect(await prisma.rankingCheck.count({ where: { clientId: site.id } })).toBe(1);
    expect(await prisma.rankingCheck.count({ where: { clientId: named.id } })).toBe(1);
  });

  it('compares with an uploaded previous ranking instead of the first run, matching keywords by name', async () => {
    await prisma.rankingBaseline.create({
      data: {
        clientId,
        department: 'SEO',
        sourceFilename: 'old report.xlsx',
        baselineOn: new Date('2032-12-31'),
        createdById: userId,
        rows: { create: [{ keyword: 'Demo  Widgets', normalizedKeyword: 'demo widgets', position: 44, display: '44' }] },
      },
    });
    const run = await prisma.rankingRun.create({ data: { clientId, department: 'SEO', sourceFilename: 'k.xlsx', totalRows: 2, createdById: userId, rows: { create: [kw('demo widgets', 2), kw('demo widget sale', 3)] } } });
    await tick();
    const done = await prisma.rankingRun.findUniqueOrThrow({ where: { id: run.id } });
    const check = await prisma.rankingCheck.findUniqueOrThrow({ where: { id: done.checkId! }, include: { keywords: true } });
    expect(check.baselineOn).toEqual(new Date('2032-12-31'));
    const byName = Object.fromEntries(check.keywords.map((k) => [k.keyword, k]));
    expect(byName['demo widgets']).toMatchObject({ baselinePosition: 44 });
    // Not in the uploaded file: no baseline, even though the first run had other keywords.
    expect(byName['demo widget sale']).toMatchObject({ baselinePosition: null });
  });
});
