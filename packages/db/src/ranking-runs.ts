// Ranking runs (PRD 6.4 New run): the worker's rankings.run job works through queued runs one at a
// time, a batch of keywords per tick, like SERP Console's run queue. A keyword gets up to three tries;
// a failed try waits for the next tick. A finished run becomes a RankingCheck (externalId "ops-run:<id>")
// with each keyword's previous and baseline position, and the person who started it is told.
import type { Department, Prisma, PrismaClient } from '@prisma/client';

export interface RankCheckRow {
  keyword: string;
  targetUrl: string;
  fullUrl: string | null;
  locationName: string;
  seDomain: string;
  languageName: string;
}

export type RankCheckResult = { ok: true; position: number | null; display: string; rankingUrl: string | null } | { ok: false; retryable: boolean; error: string };
export type RankChecker = (row: RankCheckRow) => Promise<RankCheckResult>;

export const RUN_MAX_TRIES = 3;
/** Keywords match by name: trimmed, lower case, single spaces (as SERP Console). */
export const RECHECK_DELAY_MS = 15_000;
/** Share of a run's keywords an earlier check must hold to count as the same keyword list (as SERP Console). */
const SAME_LIST_SHARE = 0.6;

/**
 * A drop worth asking Google again (as SERP Console, on Serper's advice): it ranked last time and is now
 * missing, or fell 10 or more places to at least twice its old position.
 */
export function isSharpDrop(previous: number | null | undefined, now: number | null): boolean {
  if (previous == null) return false;
  return now === null || (now - previous >= 10 && now >= previous * 2);
}

const norm = (k: string) => k.trim().toLowerCase().replace(/\s+/g, ' ');

/** Calendar day in India for a run's date (runs are a business day, like SERP Console's). */
function istDay(at: Date): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
  return new Date(`${ymd}T00:00:00.000Z`);
}

/** The run's own finished check, when it is worked on again: never compared with itself or a later one. */
type OwnCheck = { id: string; checkedOn: Date };
const earlierThan = (own?: OwnCheck | null): Prisma.RankingCheckWhereInput => (own ? { id: { not: own.id }, checkedOn: { lte: own.checkedOn } } : {});

/** Upload order, urgent runs first (as SERP Console's queue). */
export const RUN_QUEUE_ORDER = [{ urgent: 'desc' }, { queuedAt: 'asc' }, { id: 'asc' }] satisfies Prisma.RankingRunOrderByWithRelationInput[];

/**
 * The name each row of a run has in its check: the same keyword for another location keeps the location in
 * its name; a second copy of a row has none (null).
 */
export function runKeywordNames(rows: ReadonlyArray<{ keyword: string; locationName: string }>): Array<string | null> {
  const seen = new Set<string>();
  return rows.map((r) => {
    let name = r.keyword.trim();
    if (seen.has(norm(name))) name = `${name} (${r.locationName})`;
    if (seen.has(norm(name))) return null;
    seen.add(norm(name));
    return name;
  });
}

/** The newest list holding most of the wanted keywords, so a client with two keyword lists compares each with its own. Else the newest one. */
function sameList<T extends { names: string[] }>(newestFirst: T[], keywords: string[]): T | null {
  const wanted = new Set(keywords.map(norm));
  return newestFirst.find((c) => new Set(c.names.map(norm).filter((k) => wanted.has(k))).size >= wanted.size * SAME_LIST_SHARE) ?? newestFirst[0] ?? null;
}

/** The client's last run, sent or not: only to notice a sharp drop while checking. */
async function lastCheck(prisma: PrismaClient, clientId: string, department: Department, keywords: string[], own?: OwnCheck | null) {
  const recent = await prisma.rankingCheck.findMany({
    where: { clientId, department, ...earlierThan(own) },
    orderBy: [{ checkedOn: 'desc' }, { syncedAt: 'desc' }],
    take: 12,
    include: { keywords: true },
  });
  return sameList(recent.map((c) => ({ ...c, names: c.keywords.map((k) => k.keyword) })), keywords);
}

/**
 * What a run is compared with, as in SERP Console: the ranks the client last got. That is a run whose report was
 * sent, or an old report that was uploaded (dated before the run's day). A run nobody sent never counts.
 */
async function clientReport(prisma: PrismaClient, clientId: string, department: Department, keywords: string[], own: OwnCheck | null | undefined, on: Date) {
  const [checks, uploads] = await Promise.all([
    prisma.rankingCheck.findMany({
      where: { clientId, department, ...earlierThan(own), OR: [{ clientReportOn: { not: null } }, { report: { OR: [{ status: 'SENT' }, { sendCount: { gt: 0 } }] } }] },
      orderBy: [{ checkedOn: 'desc' }, { syncedAt: 'desc' }],
      take: 25,
      select: { checkedOn: true, clientReportOn: true, keywords: { select: { keyword: true, position: true } } },
    }),
    prisma.rankingBaseline.findMany({
      where: { clientId, department, baselineOn: { lt: on } },
      orderBy: [{ baselineOn: 'desc' }, { createdAt: 'desc' }],
      take: 25,
      select: { baselineOn: true, rows: { select: { keyword: true, position: true } } },
    }),
  ]);
  const all = [
    ...checks.map((c) => ({ on: c.clientReportOn ?? c.checkedOn, keywords: c.keywords })),
    ...uploads.map((b) => ({ on: b.baselineOn, keywords: b.rows })),
  ].map((c) => ({ ...c, names: c.keywords.map((k) => k.keyword) }));
  return sameList(all.sort((a, b) => b.on.getTime() - a.on.getTime()), keywords);
}

/** Works on the oldest running or queued run for up to `maxRows` keywords or until `deadline`. */
export async function processRankingRuns(prisma: PrismaClient, check: RankChecker, opts: { now?: () => Date; maxRows?: number; deadline?: number; parallel?: number; recheckDelayMs?: number } = {}) {
  const now = opts.now ?? (() => new Date());
  const maxRows = opts.maxRows ?? 40;
  const deadline = opts.deadline ?? Date.now() + 50_000;
  const run =
    (await prisma.rankingRun.findFirst({ where: { status: 'RUNNING' }, orderBy: { startedAt: 'asc' } })) ??
    (await prisma.rankingRun.findFirst({ where: { status: 'QUEUED' }, orderBy: RUN_QUEUE_ORDER }));
  if (!run) return { runId: null, checked: 0 };
  if (run.status === 'QUEUED') {
    // Claimed so two workers never run it twice.
    const claimed = await prisma.rankingRun.updateMany({ where: { id: run.id, status: 'QUEUED' }, data: { status: 'RUNNING', startedAt: now() } });
    if (!claimed.count) return { runId: run.id, checked: 0 };
  }
  const rows = await prisma.rankingRunRow.findMany({ where: { runId: run.id, status: 'PENDING' }, orderBy: { rowNumber: 'asc' }, take: maxRows });
  const all = await prisma.rankingRunRow.findMany({ where: { runId: run.id }, select: { keyword: true } });
  const own = run.checkId ? await prisma.rankingCheck.findUnique({ where: { id: run.checkId }, select: { id: true, checkedOn: true } }) : null;
  const before = await lastCheck(prisma, run.clientId, run.department, all.map((r) => r.keyword), own);
  const last = new Map((before?.keywords ?? []).map((k) => [norm(k.keyword), k.position]));
  let checked = 0;
  const one = async (row: (typeof rows)[number]) => {
    let r = await check(row);
    checked++;
    if (r.ok && isSharpDrop(last.get(norm(row.keyword)), r.position)) {
      // Google sometimes answers automated searches badly: ask once more and keep the better place.
      await new Promise((done) => setTimeout(done, opts.recheckDelayMs ?? RECHECK_DELAY_MS));
      const again = await check(row);
      if (again.ok && again.position !== null && (r.position === null || again.position < r.position)) r = again;
    }
    if (r.ok) {
      await prisma.rankingRunRow.update({ where: { id: row.id }, data: { status: 'DONE', position: r.position, display: r.display, rankingUrl: r.rankingUrl, attempts: { increment: 1 }, lastError: null } });
    } else {
      const tries = row.attempts + 1;
      const final = !r.retryable || tries >= RUN_MAX_TRIES;
      // The message is the rank source's status text, never keyword data or credentials.
      await prisma.rankingRunRow.update({ where: { id: row.id }, data: { status: final ? 'FAILED' : 'PENDING', attempts: tries, lastError: r.error.slice(0, 300) } });
    }
  };
  const waiting = [...rows];
  await Promise.all(
    Array.from({ length: Math.max(1, opts.parallel ?? 1) }, async () => {
      while (Date.now() <= deadline) {
        const row = waiting.shift();
        if (!row) return;
        // Cancel run stops it between two keywords.
        if (!(await prisma.rankingRun.count({ where: { id: run.id, status: 'RUNNING' } }))) return;
        await one(row);
      }
    }),
  );
  const left = await prisma.rankingRunRow.count({ where: { runId: run.id, status: 'PENDING' } });
  if (left === 0) await finishRankingRun(prisma, run.id, now());
  return { runId: run.id, checked, left };
}

/** What a run's keywords are compared with: the ranks the client last got, and the uploaded previous ranking or first check. `on` is the run's day. */
export async function rankingComparison(prisma: PrismaClient, run: { clientId: string; department: Department }, keywords: string[], own: OwnCheck | null, on: Date) {
  const { clientId, department } = run;
  const [previous, first, uploaded] = await Promise.all([
    clientReport(prisma, clientId, department, keywords, own, on),
    prisma.rankingCheck.findFirst({ where: { clientId, department, ...earlierThan(own) }, orderBy: [{ checkedOn: 'asc' }, { syncedAt: 'asc' }], include: { keywords: true } }),
    // An uploaded previous ranking wins over the first run (newest date, then newest upload).
    prisma.rankingBaseline.findFirst({ where: { clientId, department }, orderBy: [{ baselineOn: 'desc' }, { createdAt: 'desc' }], include: { rows: true } }),
  ]);
  const prev = new Map((previous?.keywords ?? []).map((k) => [norm(k.keyword), k.position]));
  const base = uploaded
    ? new Map(uploaded.rows.map((r) => [r.normalizedKeyword, r.position]))
    : new Map((first?.keywords ?? []).map((k) => [norm(k.keyword), k.baselinePosition ?? k.position]));
  return {
    baselineOn: uploaded ? uploaded.baselineOn : first ? first.checkedOn : null,
    comparedOn: previous?.on ?? null,
    previousListed: (keyword: string) => prev.has(norm(keyword)),
    previous: (keyword: string) => prev.get(norm(keyword)) ?? null,
    baseline: (keyword: string) => base.get(norm(keyword)) ?? null,
  };
}

/** Turns a run with no keywords left into a RankingCheck. Safe to call twice. */
export async function finishRankingRun(prisma: PrismaClient, runId: string, at: Date) {
  const run = await prisma.rankingRun.findUniqueOrThrow({ where: { id: runId }, include: { rows: { orderBy: { rowNumber: 'asc' } }, client: { select: { companyName: true } } } });
  if (run.status !== 'RUNNING') return run;
  const done = run.rows.filter((r) => r.status === 'DONE');
  if (!done.length) {
    const failed = await prisma.rankingRun.update({ where: { id: run.id }, data: { status: 'FAILED', completedAt: at } });
    await notify(prisma, run.createdById, run.id, `Ranking run failed: ${run.client.companyName}`, 'No keyword could be checked. Open the run to see why.', `/rankings/new/${run.id}`);
    return failed;
  }
  const department = run.department as Department;
  const checkedOn = istDay(at);
  // "Rerun failed" works on a run that already has its check: the check is refreshed in place.
  const own = run.checkId ? await prisma.rankingCheck.findUnique({ where: { id: run.checkId }, select: { id: true, checkedOn: true } }) : null;
  const compare = await rankingComparison(prisma, { clientId: run.clientId, department }, done.map((r) => r.keyword), own, own?.checkedOn ?? checkedOn);
  const names = runKeywordNames(done);
  const keywords = done.flatMap((r, i) => {
    const name = names[i];
    return name ? [{ keyword: name, position: r.position, previousPosition: compare.previous(name), previousListed: compare.previousListed(name), baselinePosition: compare.baseline(name), rankingUrl: r.rankingUrl }] : [];
  });
  const externalId = `ops-run:${run.id}`;
  const result = await prisma.$transaction(async (tx) => {
    // Claimed first, so a run cancelled this moment never gets results.
    const claimed = await tx.rankingRun.updateMany({ where: { id: run.id, status: 'RUNNING' }, data: { status: 'DONE', completedAt: at } });
    if (!claimed.count) return null;
    if (own) {
      await tx.rankingKeyword.deleteMany({ where: { checkId: own.id } });
      await tx.rankingKeyword.createMany({ data: keywords.map((k) => ({ checkId: own.id, ...k })) });
      await tx.rankingCheck.update({ where: { id: own.id }, data: { comparedOn: compare.comparedOn } });
      return tx.rankingRun.findUniqueOrThrow({ where: { id: run.id } });
    }
    const check = await tx.rankingCheck.upsert({
      where: { externalId },
      update: {},
      create: { externalId, clientId: run.clientId, department, checkedOn, baselineOn: compare.baselineOn, comparedOn: compare.comparedOn, keywords: { create: keywords } },
    });
    return tx.rankingRun.update({ where: { id: run.id }, data: { checkId: check.id } });
  });
  if (!result) return prisma.rankingRun.findUniqueOrThrow({ where: { id: run.id } });
  const failed = run.rows.length - done.length;
  await notify(
    prisma,
    run.createdById,
    run.id,
    `Ranking run finished: ${run.client.companyName}`,
    `${done.length} ${done.length === 1 ? 'keyword' : 'keywords'} checked${failed ? `, ${failed} could not be checked` : ''}.`,
    `/rankings/runs/${result.checkId}`,
  );
  return result;
}

async function notify(prisma: PrismaClient, userId: string, runId: string, title: string, body: string, link: string) {
  const dedupeKey = `ranking-run:${runId}`;
  await prisma.notification.upsert({
    where: { userId_dedupeKey: { userId, dedupeKey } },
    update: {},
    create: { userId, kind: 'RANKING_RUN_DONE', category: 'TEAM', title, body, link, data: { runId }, dedupeKey },
  });
}
