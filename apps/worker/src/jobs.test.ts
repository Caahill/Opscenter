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
  });
});

describe('rankings.sync (PRD 6.4)', () => {
  it('refuses a feed that fails validation before writing anything', async () => {
    const findMany = vi.fn();
    const ctx = {
      prisma: { rankingCheck: { aggregate: vi.fn().mockResolvedValue({ _max: { syncedAt: null } }) }, client: { findMany } },
      now: () => new Date(),
      serpConsole: { mode: 'live', finishedRuns: vi.fn().mockResolvedValue({ runs: [{ runId: 'x', domain: 'demo.example.com' }] }) },
    } as unknown as JobContext;
    await expect(JOBS['rankings.sync'].run(ctx, {})).rejects.toThrow();
    expect(findMany).not.toHaveBeenCalled();
  });

  it('reads every page, everything at first and once a night, and ignores runs made in Ops Hub', async () => {
    const aggregate = vi.fn().mockResolvedValue({ _max: { syncedAt: new Date('2026-12-20T00:00:00Z') } });
    const finishedRuns = vi.fn(async (_since: Date | null, page?: number) => ({ runs: [], nextPage: page === 1 ? 2 : null }));
    const at = (iso: string) => ({ prisma: { rankingCheck: { aggregate } }, now: () => new Date(iso), serpConsole: { mode: 'live', finishedRuns } }) as unknown as JobContext;
    await JOBS['rankings.sync'].run(at('2026-12-21T06:00:00Z'), {});
    expect(finishedRuns.mock.calls).toEqual([[new Date('2026-12-18T00:00:00Z'), 1], [new Date('2026-12-18T00:00:00Z'), 2]]);
    expect(aggregate).toHaveBeenCalledWith(expect.objectContaining({ where: { NOT: { externalId: { startsWith: 'ops-run:' } } } }));
    finishedRuns.mockClear();
    await JOBS['rankings.sync'].run(at('2026-12-21T21:30:00Z'), {}); // 03:00 IST
    expect(finishedRuns.mock.calls[0]).toEqual([null, 1]);
    expect(await JOBS['rankings.sync'].run({ serpConsole: null } as unknown as JobContext, {})).toEqual({ mode: 'off', imported: 0 });
  });

  it('runs every 30 minutes', () => {
    expect(JOBS['rankings.sync'].cron).toBe('*/30 * * * *');
  });
});
