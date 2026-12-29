// Client management (PRD 6.4, like SERP Console's): the SEO and Advanced SEO clients of the viewer's
// teams, each with its ranking settings. Clients themselves are added, renamed and removed on the
// Clients page; here a team pauses tracking and sets the template and contacts new report drafts
// start with. Scope is in the query: only clients with a project in the viewer's departments.
import { Injectable } from '@nestjs/common';
import { KeywordExcelError, normalizeKeyword, readBaselineExcel } from '@opshub/integrations';
import { present, type Scope } from '@opshub/policy';
import type { BulkRankingClientsInput, RankingDepartment, ReportVariant, UpdateRankingClientInput } from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import type { IncomingFile } from '../projects/projects.service';
import { RankingBaselineDto, RankingBaselineUploadedDto, RankingClientDto } from './rankings.dtos';
import { historyView } from './ranking-reports.service';
import { RankingsService } from './rankings.service';

@Injectable()
export class RankingClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rankings: RankingsService,
  ) {}

  async list(
    v: AuthedViewer,
    scopes: Scope[],
    only?: { clientId: string; department: RankingDepartment },
  ) {
    const mine = await this.rankings.departments(v, scopes);
    const departments = only ? mine.filter((d) => d === only.department) : mine;
    const clients = await this.prisma.client.findMany({
      where: {
        status: 'ACTIVE',
        projects: { some: { department: { in: departments } } },
        ...(only ? { id: only.clientId } : {}),
      },
      orderBy: { companyName: 'asc' },
      select: {
        id: true,
        companyName: true,
        website: true,
        projects: { where: { department: { in: departments } }, select: { department: true } },
        rankingSettings: { where: { department: { in: departments } } },
        contacts: { orderBy: { role: 'asc' }, select: { id: true, label: true, emailEnc: true } },
      },
      take: 500,
    });
    const runs = await this.prisma.rankingCheck.groupBy({
      by: ['clientId', 'department'],
      where: { clientId: { in: clients.map((c) => c.id) }, department: { in: departments } },
      _count: { _all: true },
      _max: { checkedOn: true },
    });
    // The newest previous ranking per client and team (newest date, then newest upload).
    const baselines = await this.prisma.rankingBaseline.findMany({
      where: { clientId: { in: clients.map((c) => c.id) }, department: { in: departments } },
      orderBy: [{ baselineOn: 'desc' }, { createdAt: 'desc' }],
      include: { _count: { select: { rows: true } } },
    });
    const histories = await this.prisma.rankingConsolidated.findMany({
      where: { clientId: { in: clients.map((c) => c.id) }, department: { in: departments } },
    });
    const uploaders = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(baselines.map((b) => b.createdById))] } },
      select: { id: true, name: true },
    });
    const rows = clients.flatMap((c) =>
      [...new Set(c.projects.map((p) => p.department as RankingDepartment))]
        .sort()
        .map((department) => {
          const s = c.rankingSettings.find((x) => x.department === department);
          const r = runs.find((x) => x.clientId === c.id && x.department === department);
          const b = baselines.find((x) => x.clientId === c.id && x.department === department);
          const h = histories.find((x) => x.clientId === c.id && x.department === department);
          return present(RankingClientDto, {
            clientId: c.id,
            clientName: c.companyName,
            department,
            website: c.website,
            active: s?.active ?? true,
            variant: (s?.variant ?? 'REGULAR') as ReportVariant,
            contactIds: s?.contactIds ?? [],
            ccContactIds: s?.ccContactIds ?? [],
            notes: s?.notes ?? null,
            lastRunOn: r?._max.checkedOn?.toISOString().slice(0, 10) ?? null,
            runs: r?._count._all ?? 0,
            recipients: c.contacts.map((x) => ({
              contactId: x.id,
              label: x.label,
              hasEmail: x.emailEnc !== null,
            })),
            baseline: b
              ? present(RankingBaselineDto, {
                  id: b.id,
                  baselineOn: b.baselineOn.toISOString().slice(0, 10),
                  sourceFilename: b.sourceFilename,
                  keywords: b._count.rows,
                  uploadedAt: b.createdAt.toISOString(),
                  uploadedByName: uploaders.find((u) => u.id === b.createdById)?.name ?? null,
                })
              : null,
            consolidated: s?.consolidated ?? false,
            reportConfirmed: s?.reportConfirmed ?? false,
            consolidatedHistory: h ? historyView(h) : null,
          });
        }),
    );
    return rows;
  }

  async update(
    v: AuthedViewer,
    scopes: Scope[],
    clientId: string,
    input: UpdateRankingClientInput,
  ) {
    const [row] = await this.list(v, scopes, { clientId, department: input.department });
    if (!row) throw Errors.notFound('Client');
    const to = [...new Set(input.contactIds)];
    const cc = [...new Set(input.ccContactIds)].filter((id) => !to.includes(id));
    const ids = [...to, ...cc];
    if (
      ids.length &&
      (await this.prisma.contact.count({ where: { id: { in: ids }, clientId } })) !== ids.length
    ) {
      throw Errors.validation("contactIds: must be this client's contacts");
    }
    const data = {
      active: input.active,
      variant: input.variant,
      contactIds: to,
      ccContactIds: cc,
      notes: input.notes || null,
      ...(input.consolidated !== undefined ? { consolidated: input.consolidated } : {}),
      ...(input.reportConfirmed !== undefined ? { reportConfirmed: input.reportConfirmed } : {}),
      updatedById: v.userId,
    };
    await this.prisma.rankingClientSetting.upsert({
      where: { clientId_department: { clientId, department: input.department } },
      update: data,
      create: { clientId, department: input.department, ...data },
    });
    return (await this.list(v, scopes, { clientId, department: input.department }))[0]!;
  }

  /** Set report type for the ticked clients, or pause and activate one. All or none. */
  async updateMany(v: AuthedViewer, scopes: Scope[], input: BulkRankingClientsInput) {
    const wanted = [...new Map(input.clients.map((c) => [`${c.clientId}:${c.department}`, { clientId: c.clientId, department: c.department }])).values()];
    const mine = await this.rankings.departments(v, scopes);
    const found = await this.prisma.project.findMany({
      where: { clientId: { in: wanted.map((c) => c.clientId) }, department: { in: mine }, client: { status: 'ACTIVE' } },
      distinct: ['clientId', 'department'],
      select: { clientId: true, department: true },
    });
    if (wanted.some((c) => !found.some((f) => f.clientId === c.clientId && f.department === c.department))) throw Errors.notFound('Client');
    const set = 'active' in input.set ? { active: input.set.active } : { consolidated: input.set.reportType === 'CONSOLIDATED', reportConfirmed: input.set.reportType !== 'NOT_CONFIRMED' };
    await this.prisma.$transaction(
      wanted.map((c) =>
        this.prisma.rankingClientSetting.upsert({
          where: { clientId_department: c },
          update: { ...set, updatedById: v.userId },
          create: { ...c, ...set, contactIds: [], ccContactIds: [], updatedById: v.userId },
        }),
      ),
    );
  }

  /** Upload previous ranking: reads the newest date column of an old report; runs then compare with it. */
  async uploadBaseline(
    v: AuthedViewer,
    scopes: Scope[],
    clientId: string,
    department: RankingDepartment,
    file: IncomingFile | undefined,
  ) {
    const [row] = await this.list(v, scopes, { clientId, department });
    if (!row) throw Errors.notFound('Client');
    if (!file) throw Errors.validation('file: add the previous ranking Excel (.xlsx)');
    let parsed: ReturnType<typeof readBaselineExcel>;
    try {
      parsed = readBaselineExcel(new Uint8Array(file.buffer));
    } catch (err) {
      if (err instanceof KeywordExcelError) throw Errors.validation(`file: ${err.message}`);
      throw err;
    }
    await this.prisma.rankingBaseline.create({
      data: {
        clientId,
        department,
        sourceFilename: file.originalname.slice(0, 200),
        baselineOn: new Date(`${parsed.baselineOn}T00:00:00.000Z`),
        createdById: v.userId,
        rows: {
          create: parsed.rows.map((r) => ({
            keyword: r.keyword.slice(0, 500),
            normalizedKeyword: normalizeKeyword(r.keyword).slice(0, 500),
            position: r.position,
            display: r.display,
          })),
        },
      },
    });
    const [client] = await this.list(v, scopes, { clientId, department });
    return present(RankingBaselineUploadedDto, {
      client,
      dateLabel: parsed.dateLabel,
      dates: parsed.dates,
    });
  }

  /** Removes an uploaded previous ranking; the one before it (or the first run) is used again. */
  async removeBaseline(v: AuthedViewer, scopes: Scope[], clientId: string, baselineId: string) {
    const mine = await this.rankings.departments(v, scopes);
    const gone = await this.prisma.rankingBaseline.deleteMany({
      where: { id: baselineId, clientId, department: { in: mine } },
    });
    if (!gone.count) throw Errors.notFound('Previous ranking');
  }
}
