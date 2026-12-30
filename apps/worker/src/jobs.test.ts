import { describe, expect, it, vi } from 'vitest';
import { JOBS, type JobContext } from './jobs';

describe('grants.expire', () => {
  it('revokes only unrevoked grants past expiry, stamped with the run time', async () => {
    const now = new Date('2026-10-26T10:00:00Z');
    const updateMany = vi.fn().mockResolvedValue({ count: 2 });
    const ctx = { prisma: { credentialGrant: { updateMany } }, now: () => now } as unknown as JobContext;

    expect(await JOBS['grants.expire'].run(ctx, {})).toEqual({ revoked: 2 });
    expect(updateMany).toHaveBeenCalledWith({
      where: { revokedAt: null, expiresAt: { lte: now } },
      data: { revokedAt: now },
    });
  });

  it('runs hourly; cycle generation runs daily at 00:30 IST', () => {
    expect(JOBS['grants.expire'].cron).toBe('0 * * * *');
    expect(JOBS['cycle.generate'].cron).toBe('30 0 * * *');
    expect(JOBS['search.reindex'].cron).toBe('0 3 * * *');
    // "Tell me when it is free" has to come within a minute.
    expect(JOBS['pods.watch'].cron).toBe('* * * * *');
  });
});

describe('rankings.sync (PRD 6.4)', () => {
  /** `mark` is the finished-full-copy mark, kept between runs like the database does. */
  const syncCtx = (finishedRuns: unknown, opts: { now?: string; mark?: { set: boolean }; clients?: unknown[] } = {}) => {
    const mark = opts.mark ?? { set: true };
    const saved: Array<{ externalId: string; keywords: Array<{ position: number | null }> }> = [];
    const tx = {
      rankingCheck: { upsert: vi.fn(async (a: { where: { externalId: string } }) => (saved.push({ externalId: a.where.externalId, keywords: [] }), { id: a.where.externalId })) },
      rankingKeyword: { deleteMany: vi.fn(), createMany: vi.fn(async (a: { data: Array<{ position: number | null }> }) => void saved.at(-1)!.keywords.push(...a.data)) },
    };
    const prisma = {
      rankingCheck: { aggregate: vi.fn().mockResolvedValue({ _max: { syncedAt: new Date('2026-12-20T00:00:00Z') } }), findMany: vi.fn().mockResolvedValue([]), findUnique: vi.fn().mockResolvedValue(null) },
      rankingDeletedRun: { findMany: vi.fn().mockResolvedValue([]) },
      importLink: {
        findUnique: vi.fn(async () => (mark.set ? { id: 'mark' } : null)),
        deleteMany: vi.fn(async () => void (mark.set = false)),
        upsert: vi.fn(async () => void (mark.set = true)),
      },
      client: { findMany: vi.fn().mockResolvedValue(opts.clients ?? [{ id: 'c1', website: 'demo.example.com', companyName: 'Demo Co' }]) },
      $transaction: async (fn: (t: unknown) => unknown) => fn(tx),
    };
    const ctx = { prisma, now: () => new Date(opts.now ?? '2026-12-21T06:00:00Z'), serpConsole: { mode: 'live', finishedRuns } } as unknown as JobContext;
    return { ctx, prisma, saved, mark };
  };
  const goodRun = (runId: string, position: number | null = 3) => ({
    runId,
    domain: 'demo.example.com',
    department: 'SEO',
    checkedOn: '2026-12-01',
    baselineOn: null,
    reportSentAt: null,
    keywords: [{ keyword: 'demo widgets', position, previousPosition: 140, baselinePosition: null, rankingUrl: null }],
  });

  it('refuses an answer that is not a feed before writing anything', async () => {
    const { ctx, prisma } = syncCtx(vi.fn().mockResolvedValue({ error: 'nope' }));
    await expect(JOBS['rankings.sync'].run(ctx, {})).rejects.toThrow();
    expect(prisma.client.findMany).not.toHaveBeenCalled();
  });

  it('reads a rank below the top 100 as not ranking', async () => {
    const { ctx, saved } = syncCtx(vi.fn().mockResolvedValue({ runs: [goodRun('low', 137)] }));
    expect(await JOBS['rankings.sync'].run(ctx, {})).toMatchObject({ imported: 1, skipped: 0 });
    expect(saved[0]!.keywords[0]).toMatchObject({ position: null, previousPosition: null });
  });

  it('skips a bad run, names it without its values, and copies the rest', async () => {
    const bad = { ...goodRun('bad'), keywords: [{ keyword: 'secret words', position: 'x' }] };
    const { ctx, saved } = syncCtx(vi.fn().mockResolvedValue({ runs: [goodRun('one'), bad, goodRun('two')] }));
    const out = await JOBS['rankings.sync'].run(ctx, {});
    expect(out).toMatchObject({ imported: 2, skipped: 1, skippedRuns: ['bad: keywords.0.position invalid_type'] });
    expect(JSON.stringify(out)).not.toContain('secret');
    expect(saved.map((r) => r.externalId)).toEqual(['one', 'two']);
  });

  it('starts a full copy again from the beginning until one finishes', async () => {
    const finishedRuns = vi.fn(async (_since: Date | null, page?: number): Promise<unknown> => {
      if (page === 2) throw new Error('down');
      return { runs: [], nextPage: 2 };
    });
    const mark = { set: false };
    await expect(JOBS['rankings.sync'].run(syncCtx(finishedRuns, { mark }).ctx, {})).rejects.toThrow('down');
    expect(mark.set).toBe(false);
    finishedRuns.mockClear();
    finishedRuns.mockImplementation(async () => ({ runs: [], nextPage: null }));
    expect(await JOBS['rankings.sync'].run(syncCtx(finishedRuns, { mark }).ctx, {})).toMatchObject({ full: true });
    expect(finishedRuns.mock.calls[0]).toEqual([null, 1]);
    expect(mark.set).toBe(true);
    expect(await JOBS['rankings.sync'].run(syncCtx(finishedRuns, { mark }).ctx, {})).toMatchObject({ full: false });
  });

  it('reads every page, everything once a night, and ignores runs made in Ops Hub', async () => {
    const finishedRuns = vi.fn(async (_since: Date | null, page?: number) => ({ runs: [], nextPage: page === 1 ? 2 : null }));
    const day = syncCtx(finishedRuns);
    await JOBS['rankings.sync'].run(day.ctx, {});
    expect(finishedRuns.mock.calls).toEqual([[new Date('2026-12-18T00:00:00Z'), 1], [new Date('2026-12-18T00:00:00Z'), 2]]);
    expect(day.prisma.rankingCheck.aggregate).toHaveBeenCalledWith(expect.objectContaining({ where: { NOT: { externalId: { startsWith: 'ops-run:' } } } }));
    finishedRuns.mockClear();
    await JOBS['rankings.sync'].run(syncCtx(finishedRuns, { now: '2026-12-21T21:30:00Z' }).ctx, {}); // 03:00 IST
    expect(finishedRuns.mock.calls[0]).toEqual([null, 1]);
    expect(await JOBS['rankings.sync'].run({ serpConsole: null } as unknown as JobContext, {})).toEqual({ mode: 'off', imported: 0 });
  });

  it('runs every 30 minutes', () => {
    expect(JOBS['rankings.sync'].cron).toBe('*/30 * * * *');
  });
});
