// rankings.sync (PRD 6.4): copy finished SERP Console runs into Ops Hub. Idempotent by SERP Console's
// run id, so a rerun replaces that check instead of adding a second one. A run belongs to
// the client with its website, or else the only client with its name; others are skipped and counted.
import { bareDomain, type SerpConsoleRun } from '@opshub/shared';
import type { PrismaClient } from '@prisma/client';

export interface RankingImportResult extends Record<string, unknown> {
  imported: number;
  unmatched: number;
}

/** "Demo Co Pty Ltd." and "demo co" are the same company; an empty name matches nothing. */
const nameKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(pvt|private|pty|ltd|limited|llc|llp|inc)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || name;

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

export async function importRankingRuns(prisma: PrismaClient, runs: readonly SerpConsoleRun[]): Promise<RankingImportResult> {
  if (!runs.length) return { imported: 0, unmatched: 0 };
  const clients = await prisma.client.findMany({ select: { id: true, website: true, companyName: true } });
  const byDomain = new Map<string, string>();
  for (const c of clients) if (c.website) byDomain.set(bareDomain(c.website), c.id);

  // Null marks a name two clients share: never guessed.
  const byName = new Map<string, string | null>();
  for (const c of clients) byName.set(nameKey(c.companyName), byName.has(nameKey(c.companyName)) ? null : c.id);

  // Runs deleted in Ops Hub stay deleted; a run whose ranks were corrected here keeps the corrected ones.
  const ids = runs.map((r) => r.runId);
  const deleted = new Set((await prisma.rankingDeletedRun.findMany({ where: { externalId: { in: ids } }, select: { externalId: true } })).map((d) => d.externalId));
  const kept = new Map((await prisma.rankingCheck.findMany({ where: { externalId: { in: ids } }, select: { externalId: true, editedAt: true, reportSentAt: true } })).map((c) => [c.externalId, c]));

  let imported = 0;
  let unmatched = 0;
  for (const run of runs) {
    if (deleted.has(run.runId)) continue;
    const clientId = (run.domain && byDomain.get(bareDomain(run.domain))) || (run.clientName && byName.get(nameKey(run.clientName)));
    if (!clientId) {
      unmatched += 1;
      continue;
    }
    const data = {
      clientId,
      department: run.department,
      checkedOn: day(run.checkedOn),
      baselineOn: run.baselineOn ? day(run.baselineOn) : null,
      // Sent from Ops Hub: SERP Console does not know, so its empty date does not undo it.
      reportSentAt: run.reportSentAt ? new Date(run.reportSentAt) : (kept.get(run.runId)?.reportSentAt ?? null),
      clientReportOn: run.clientReportOn === undefined ? undefined : run.clientReportOn && day(run.clientReportOn),
      sourceFilename: run.sourceFilename,
      syncedAt: new Date(),
    };
    const comparedOn = run.comparedOn === undefined ? undefined : run.comparedOn && day(run.comparedOn);
    // Last one wins when a run lists the same keyword twice.
    const keywords = [...new Map(run.keywords.map((k) => [k.keyword, k])).values()].map((k, i) => ({ ...k, previousListed: k.previousListed ?? k.previousPosition !== null, rowNumber: i + 2 }));
    await prisma.$transaction(async (tx) => {
      const check = await tx.rankingCheck.upsert({ where: { externalId: run.runId }, create: { externalId: run.runId, ...data, comparedOn }, update: data });
      if (check.editedAt) {
        // Ranks and comparison were changed here and stay; only the keyword file's columns are filled in.
        if (await tx.rankingKeyword.count({ where: { checkId: check.id, rowNumber: null } })) {
          for (const { keyword, rowNumber, fullUrl, targetUrl, locationName, seDomain, languageName } of keywords)
            await tx.rankingKeyword.updateMany({ where: { checkId: check.id, keyword }, data: { rowNumber, fullUrl, targetUrl, locationName, seDomain, languageName } });
        }
        return;
      }
      if (comparedOn !== undefined) await tx.rankingCheck.update({ where: { id: check.id }, data: { comparedOn } });
      await tx.rankingKeyword.deleteMany({ where: { checkId: check.id } });
      await tx.rankingKeyword.createMany({ data: keywords.map((k) => ({ checkId: check.id, ...k })) });
    });
    imported += 1;
  }
  return { imported, unmatched };
}
