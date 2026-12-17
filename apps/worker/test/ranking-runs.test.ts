// rankings.run (PRD 6.4 New run): works through a queued run with the fake DataForSEO, retries a
// failed keyword, and turns the finished run into a RankingCheck with previous and baseline positions.
import { randomBytes } from 'node:crypto';
import { PrismaClient, seedBase } from '@opshub/db';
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
    data: { externalId: `test:${RUN}`, clientId, department: 'SEO', checkedOn: new Date('2033-02-01'), keywords: { create: [{ keyword: 'demo widgets', position: 30 }, { keyword: 'flaky widgets', position: 9 }] } },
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
