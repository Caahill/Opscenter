// Client management (PRD 6.4, like SERP Console's): the SEO and Advanced SEO clients of the viewer's
// teams, each with its ranking settings. Clients themselves are added, renamed and removed on the
// Clients page; here a team pauses tracking and sets the template and contacts new report drafts
// start with. Scope is in the query: only clients with a project in the viewer's departments.
import { Injectable } from '@nestjs/common';
import { present, type Scope } from '@opshub/policy';
import type { RankingDepartment, ReportVariant, UpdateRankingClientInput } from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { RankingClientDto } from './rankings.dtos';
import { RankingsService } from './rankings.service';

@Injectable()
export class RankingClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rankings: RankingsService,
  ) {}

  async list(v: AuthedViewer, scopes: Scope[], only?: { clientId: string; department: RankingDepartment }) {
    const mine = await this.rankings.departments(v, scopes);
    const departments = only ? mine.filter((d) => d === only.department) : mine;
    const clients = await this.prisma.client.findMany({
      where: { status: 'ACTIVE', projects: { some: { department: { in: departments } } }, ...(only ? { id: only.clientId } : {}) },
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
    const rows = clients.flatMap((c) =>
      [...new Set(c.projects.map((p) => p.department as RankingDepartment))].sort().map((department) => {
        const s = c.rankingSettings.find((x) => x.department === department);
        const r = runs.find((x) => x.clientId === c.id && x.department === department);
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
          recipients: c.contacts.map((x) => ({ contactId: x.id, label: x.label, hasEmail: x.emailEnc !== null })),
        });
      }),
    );
    return rows;
  }

  async update(v: AuthedViewer, scopes: Scope[], clientId: string, input: UpdateRankingClientInput) {
    const [row] = await this.list(v, scopes, { clientId, department: input.department });
    if (!row) throw Errors.notFound('Client');
    const to = [...new Set(input.contactIds)];
    const cc = [...new Set(input.ccContactIds)].filter((id) => !to.includes(id));
    const ids = [...to, ...cc];
    if (ids.length && (await this.prisma.contact.count({ where: { id: { in: ids }, clientId } })) !== ids.length) {
      throw Errors.validation("contactIds: must be this client's contacts");
    }
    const data = { active: input.active, variant: input.variant, contactIds: to, ccContactIds: cc, notes: input.notes || null, updatedById: v.userId };
    await this.prisma.rankingClientSetting.upsert({
      where: { clientId_department: { clientId, department: input.department } },
      update: data,
      create: { clientId, department: input.department, ...data },
    });
    return (await this.list(v, scopes, { clientId, department: input.department }))[0]!;
  }
}
