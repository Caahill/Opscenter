// rankings.sync (PRD 6.4): copy finished SERP Console runs into Ops Hub. Idempotent by SERP Console's
// run id, so a rerun replaces that check instead of adding a second one. Runs whose domain matches no
// Ops Hub client's website are skipped and counted.
import { bareDomain, type SerpConsoleRun } from '@opshub/shared';
import type { PrismaClient } from '@prisma/client';

export interface RankingImportResult extends Record<string, unknown> {
  imported: number;
  unmatched: number;
}

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

export async function importRankingRuns(prisma: PrismaClient, runs: readonly SerpConsoleRun[]): Promise<RankingImportResult> {
  if (!runs.length) return { imported: 0, unmatched: 0 };
  const clients = await prisma.client.findMany({ where: { website: { not: null } }, select: { id: true, website: true } });
  const byDomain = new Map<string, string>();
  for (const c of clients) if (c.website) byDomain.set(bareDomain(c.website), c.id);

  let imported = 0;
  let unmatched = 0;
  for (const run of runs) {
    const clientId = byDomain.get(bareDomain(run.domain));
    if (!clientId) {
      unmatched += 1;
      continue;
    }
    const data = {
      clientId,
      department: run.department,
      checkedOn: day(run.checkedOn),
      baselineOn: run.baselineOn ? day(run.baselineOn) : null,
      reportSentAt: run.reportSentAt ? new Date(run.reportSentAt) : null,
      syncedAt: new Date(),
    };
    // Last one wins when a run lists the same keyword twice.
    const keywords = [...new Map(run.keywords.map((k) => [k.keyword, k])).values()];
    await prisma.$transaction(async (tx) => {
      const check = await tx.rankingCheck.upsert({ where: { externalId: run.runId }, create: { externalId: run.runId, ...data }, update: data });
      await tx.rankingKeyword.deleteMany({ where: { checkId: check.id } });
      await tx.rankingKeyword.createMany({ data: keywords.map((k) => ({ checkId: check.id, ...k })) });
    });
    imported += 1;
  }
  return { imported, unmatched };
}
