// Ranking dashboard (PRD 6.4). Admin and PMs see every SEO and Advanced SEO client; a Team Leader or
// Member sees the clients of their own SEO or Advanced SEO team's department. Scope is in the query.
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@opshub/db';
import { present, seoDepartmentsOf, type Scope } from '@opshub/policy';
import { RANKING_DEPARTMENTS, type ListRankingsQuery, type RankingDepartment } from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { RankingDetailDto, RankingSummaryDto } from './rankings.dtos';

type Pos = { position: number | null; previousPosition: number | null };

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Counts for one check. "Improved" and "declined" compare with the previous check; unranked counts as 101. */
export function summarise(keywords: readonly Pos[]) {
  const rank = (p: number | null) => p ?? 101;
  const ranked = keywords.filter((k) => k.position !== null);
  return {
    keywords: keywords.length,
    top3: ranked.filter((k) => k.position! <= 3).length,
    top10: ranked.filter((k) => k.position! <= 10).length,
    notRanking: keywords.length - ranked.length,
    improved: keywords.filter((k) => k.previousPosition !== null || k.position !== null).filter((k) => rank(k.position) < rank(k.previousPosition)).length,
    declined: keywords.filter((k) => k.previousPosition !== null || k.position !== null).filter((k) => rank(k.position) > rank(k.previousPosition)).length,
    averagePosition: ranked.length ? Math.round((ranked.reduce((n, k) => n + k.position!, 0) / ranked.length) * 10) / 10 : null,
  };
}

@Injectable()
export class RankingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Departments the viewer may see. Empty means nothing (the guard already refused non-SEO teams). */
  private async departments(v: AuthedViewer, scopes: Scope[]): Promise<RankingDepartment[]> {
    if (scopes.includes('ALL')) return [...RANKING_DEPARTMENTS];
    if (!scopes.includes('SEO_TEAMS')) return [];
    const teams = await this.prisma.team.findMany({
      where: { OR: [{ leaderId: v.userId }, ...(v.teamId ? [{ id: v.teamId }] : [])] },
      select: { department: true },
    });
    return seoDepartmentsOf(teams.map((t) => t.department)) as RankingDepartment[];
  }

  private async where(v: AuthedViewer, scopes: Scope[], department?: RankingDepartment): Promise<Prisma.RankingCheckWhereInput> {
    const allowed = await this.departments(v, scopes);
    const departments = department ? allowed.filter((d) => d === department) : allowed;
    return { department: { in: departments } };
  }

  private summary(check: { clientId: string; department: string; checkedOn: Date; baselineOn: Date | null; reportSentAt: Date | null; client: { companyName: string }; keywords: Pos[] }) {
    return present(RankingSummaryDto, {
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
      keywordRows: latest.keywords.map((k) => ({
        keyword: k.keyword,
        position: k.position,
        previousPosition: k.previousPosition,
        baselinePosition: k.baselinePosition,
        rankingUrl: k.rankingUrl,
      })),
      history: same
        .map((c) => {
          const s = summarise(c.keywords);
          return { checkedOn: ymd(c.checkedOn), top3: s.top3, top10: s.top10, averagePosition: s.averagePosition };
        })
        .reverse(),
    });
  }
}
