// Ranking dashboard (PRD 6.4). Admin and PMs see every SEO and Advanced SEO client; a Team Leader or
// Member sees the clients of their own SEO or Advanced SEO team's department. Scope is in the query.
import { Injectable } from '@nestjs/common';
import { runKeywordNames, type Prisma } from '@opshub/db';
import { present, seoDepartmentsOf, type Scope } from '@opshub/policy';
import { RANKING_DEPARTMENTS, type ListRankingsQuery, type RankingDepartment } from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { RankingDetailDto, RankingOverviewDto, RankingRunDetailDto, RankingRunDto, RankingSummaryDto } from './rankings.dtos';
import { teamsOf } from '../policy/team-membership';

type Pos = { position: number | null; previousPosition: number | null };

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Counts for one check. "Improved" and "declined" compare with the previous check; unranked counts as 101. */
export function summarise(keywords: readonly Pos[]) {
  const rank = (p: number | null) => p ?? 101;
  const ranked = keywords.filter((k) => k.position !== null);
  // A client's first run has nothing before it: no keyword has moved.
  const compared = keywords.some((k) => k.previousPosition !== null) ? keywords : [];
  return {
    keywords: keywords.length,
    top3: ranked.filter((k) => k.position! <= 3).length,
    top10: ranked.filter((k) => k.position! <= 10).length,
    notRanking: keywords.length - ranked.length,
    improved: compared.filter((k) => rank(k.position) < rank(k.previousPosition)).length,
    declined: compared.filter((k) => rank(k.position) > rank(k.previousPosition)).length,
    // Same place, including still outside the top 100 (as SERP Console counts it).
    unchanged: compared.filter((k) => rank(k.position) === rank(k.previousPosition)).length,
    averagePosition: ranked.length ? Math.round((ranked.reduce((n, k) => n + k.position!, 0) / ranked.length) * 10) / 10 : null,
  };
}

@Injectable()
export class RankingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Departments the viewer may see. Empty means nothing (the guard already refused non-SEO teams). */
  async departments(v: AuthedViewer, scopes: Scope[]): Promise<RankingDepartment[]> {
    if (scopes.includes('ALL')) return [...RANKING_DEPARTMENTS];
    if (!scopes.includes('SEO_TEAMS')) return [];
    const teams = await this.prisma.team.findMany({ where: teamsOf(v.userId), select: { department: true } });
    return seoDepartmentsOf(teams.map((t) => t.department)) as RankingDepartment[];
  }

  async where(v: AuthedViewer, scopes: Scope[], department?: RankingDepartment): Promise<Prisma.RankingCheckWhereInput> {
    const allowed = await this.departments(v, scopes);
    const departments = department ? allowed.filter((d) => d === department) : allowed;
    return { department: { in: departments } };
  }

  private summary(check: { id: string; clientId: string; department: string; checkedOn: Date; baselineOn: Date | null; reportSentAt: Date | null; client: { companyName: string }; keywords: Pos[] }) {
    return present(RankingSummaryDto, {
      checkId: check.id,
      clientId: check.clientId,
      clientName: check.client.companyName,
      department: check.department,
      checkedOn: ymd(check.checkedOn),
      baselineOn: check.baselineOn ? ymd(check.baselineOn) : null,
      reportSentAt: check.reportSentAt?.toISOString() ?? null,
      ...summarise(check.keywords),
    });
  }

  /** Latest check per client and department. */
  async list(v: AuthedViewer, scopes: Scope[], q: ListRankingsQuery) {
    const checks = await this.prisma.rankingCheck.findMany({
      where: {
        AND: [await this.where(v, scopes, q.department), q.search ? { client: { companyName: { contains: q.search, mode: 'insensitive' } } } : {}],
      },
      distinct: ['clientId', 'department'],
      orderBy: [{ clientId: 'asc' }, { department: 'asc' }, { checkedOn: 'desc' }],
      include: { client: { select: { companyName: true } }, keywords: { select: { position: true, previousPosition: true } } },
      take: 1000,
    });
    return checks.sort((a, b) => a.client.companyName.localeCompare(b.client.companyName)).map((c) => this.summary(c));
  }

  /** One client: latest keyword table and the last 12 checks. */
  async detail(v: AuthedViewer, scopes: Scope[], clientId: string, department?: RankingDepartment) {
    const checks = await this.prisma.rankingCheck.findMany({
      where: { AND: [await this.where(v, scopes, department), { clientId }] },
      orderBy: { checkedOn: 'desc' },
      take: 12,
      include: { client: { select: { companyName: true } }, keywords: { orderBy: [{ position: { sort: 'asc', nulls: 'last' } }, { keyword: 'asc' }] } },
    });
    const latest = checks[0];
    if (!latest) throw Errors.notFound('Rankings for this client');
    // Several departments: the history follows the latest one.
    const same = checks.filter((c) => c.department === latest.department);
    return present(RankingDetailDto, {
      summary: this.summary(latest),
      keywordRows: (await this.keywordRows(latest)).rows,
      history: same
        .map((c) => {
          const s = summarise(c.keywords);
          return { checkedOn: ymd(c.checkedOn), top3: s.top3, top10: s.top10, averagePosition: s.averagePosition };
        })
        .reverse(),
    });
  }

  /** A check's keywords, with location and language when the run was started in Ops Hub, and its unchecked keywords. */
  private async keywordRows(c: { id: string; keywords: Array<Pos & { keyword: string; baselinePosition: number | null; rankingUrl: string | null }> }) {
    const run = await this.prisma.rankingRun.findUnique({ where: { checkId: c.id }, include: { rows: { orderBy: { rowNumber: 'asc' } } } });
    const done = (run?.rows ?? []).filter((r) => r.status === 'DONE');
    const names = runKeywordNames(done);
    const row = new Map(done.map((r, i) => [names[i], r]));
    return {
      run,
      rows: c.keywords.map((k) => ({
        keyword: k.keyword,
        position: k.position,
        previousPosition: k.previousPosition,
        baselinePosition: k.baselinePosition,
        rankingUrl: k.rankingUrl,
        locationName: row.get(k.keyword)?.locationName ?? null,
        languageName: row.get(k.keyword)?.languageName ?? null,
      })),
      failed: (run?.rows ?? []).filter((r) => r.status !== 'DONE').map((r) => ({ keyword: r.keyword, locationName: r.locationName, error: r.lastError })),
    };
  }

  private run(c: { id: string; clientId: string; department: string; checkedOn: Date; reportSentAt: Date | null; client: { companyName: string }; keywords: Pos[] }) {
    const n = summarise(c.keywords);
    return present(RankingRunDto, {
      checkId: c.id,
      clientId: c.clientId,
      clientName: c.client.companyName,
      department: c.department,
      checkedOn: ymd(c.checkedOn),
      keywords: n.keywords,
      top10: n.top10,
      improved: n.improved,
      declined: n.declined,
      reportSentAt: c.reportSentAt?.toISOString() ?? null,
    });
  }

  private runInclude = { client: { select: { companyName: true } }, keywords: { select: { position: true, previousPosition: true } } } as const;

  /** Runs tab: newest first, optionally one client. */
  async runs(v: AuthedViewer, scopes: Scope[], q: ListRankingsQuery) {
    const checks = await this.prisma.rankingCheck.findMany({
      where: { AND: [await this.where(v, scopes, q.department), q.clientId ? { clientId: q.clientId } : {}] },
      orderBy: [{ checkedOn: 'desc' }, { syncedAt: 'desc' }],
      take: 200,
      include: this.runInclude,
    });
    return checks.map((c) => this.run(c));
  }

  /** One run's keyword table. Out of scope reads as not found. */
  async runDetail(v: AuthedViewer, scopes: Scope[], checkId: string) {
    const c = await this.prisma.rankingCheck.findFirst({
      where: { AND: [await this.where(v, scopes), { id: checkId }] },
      include: { client: { select: { companyName: true } }, report: { select: { id: true, status: true } }, keywords: { orderBy: [{ position: { sort: 'asc', nulls: 'last' } }, { keyword: 'asc' }] } },
    });
    if (!c) throw Errors.notFound('Run');
    const { run, rows, failed } = await this.keywordRows(c);
    return present(RankingRunDetailDto, {
      run: this.run(c),
      keywordRows: rows,
      source: c.externalId.startsWith('ops-run:') ? 'OPS_HUB' : 'SERP_CONSOLE',
      queueRunId: run?.id ?? null,
      failedRows: failed,
      busy: run?.status === 'QUEUED' || run?.status === 'RUNNING',
      reportId: c.report?.id ?? null,
      reportStatus: (c.report?.status ?? null) as 'DRAFT' | 'SENDING' | 'SENT' | 'REJECTED' | null,
      verifiedFilename: c.verifiedFilename,
    });
  }

  /**
   * Overview tab, as in SERP Console: totals over each client's latest run, the average of each
   * client's average position, and movement per run date over the last year.
   */
  async overview(v: AuthedViewer, scopes: Scope[], q: ListRankingsQuery) {
    const where: Prisma.RankingCheckWhereInput = { AND: [await this.where(v, scopes, q.department), q.clientId ? { clientId: q.clientId } : {}] };
    const since = new Date(Date.now() - 365 * 86_400_000);
    const [runs, checks] = await Promise.all([
      this.prisma.rankingCheck.count({ where }),
      this.prisma.rankingCheck.findMany({ where: { AND: [where, { checkedOn: { gte: since } }] }, orderBy: [{ checkedOn: 'desc' }, { syncedAt: 'desc' }], include: this.runInclude, take: 2000 }),
    ]);
    const latest = new Map<string, (typeof checks)[number]>();
    for (const c of checks) if (!latest.has(`${c.clientId}:${c.department}`)) latest.set(`${c.clientId}:${c.department}`, c);
    const totals = { improved: 0, declined: 0, unchanged: 0, keywords: 0, top3: 0, top10: 0, notRanking: 0 };
    const averages: number[] = [];
    for (const c of latest.values()) {
      const n = summarise(c.keywords);
      for (const k of Object.keys(totals) as Array<keyof typeof totals>) totals[k] += n[k];
      if (n.averagePosition !== null) averages.push(n.averagePosition);
    }
    const byDay = new Map<string, { date: string; improved: number; declined: number; unchanged: number }>();
    for (const c of checks) {
      const date = ymd(c.checkedOn);
      const n = summarise(c.keywords);
      const d = byDay.get(date) ?? { date, improved: 0, declined: 0, unchanged: 0 };
      d.improved += n.improved;
      d.declined += n.declined;
      d.unchanged += n.unchanged;
      byDay.set(date, d);
    }
    return present(RankingOverviewDto, {
      clients: new Set([...latest.values()].map((c) => c.clientId)).size,
      runs,
      ...totals,
      averagePosition: averages.length ? Math.round((averages.reduce((a, b) => a + b, 0) / averages.length) * 10) / 10 : null,
      daily: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
      recentRuns: checks.slice(0, 8).map((c) => this.run(c)),
    });
  }
}
