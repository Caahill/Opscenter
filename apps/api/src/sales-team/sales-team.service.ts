// Sales levels (PRD 4.8): Admin sets who in Pre-Sales is an executive, Team Leader or management, and
// who reports to whom. `reachOf` turns that into the people whose leads and quotations a viewer sees.
import { Injectable } from '@nestjs/common';
import type { Prisma, SalesLevel } from '@opshub/db';
import { defineDto, present } from '@opshub/policy';
import type { UpdateSalesPersonInput } from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';

export const SalesPersonDto = defineDto('SalesPerson', {
  id: 'salesPerson.id',
  name: 'salesPerson.name',
  level: 'salesPerson.level',
  levelSet: 'salesPerson.levelSet',
  leadId: 'salesPerson.leadId',
});

const PRE_SALES = { department: 'PRE_SALES' } as const;
/** In the Pre-Sales team: main team, extra team, or leading it. */
const IN_SALES: Prisma.UserWhereInput = { OR: [{ team: PRE_SALES }, { extraTeams: { some: PRE_SALES } }, { leads: { some: PRE_SALES } }] };
/** The people a level means something for: Admin already sees everything, and other roles have their own rules. */
const LEVELLED: Prisma.UserWhereInput = { AND: [IN_SALES, { active: true, roles: { hasSome: ['TEAM_LEADER', 'TEAM_MEMBER'] }, NOT: { roles: { has: 'ADMIN' } } }] };
const SELECT = { id: true, name: true, salesLevel: true, salesLeadId: true, leads: { where: PRE_SALES, select: { id: true } } } as const;
type Row = Prisma.UserGetPayload<{ select: typeof SELECT }>;

/** Until Admin picks one: the Pre-Sales team's leader is a Team Leader, everyone else an executive. */
const levelOf = (u: Pick<Row, 'salesLevel' | 'leads'>): SalesLevel => u.salesLevel ?? (u.leads.length ? 'TEAM_LEAD' : 'EXECUTIVE');

/** Whose leads and quotations someone sees: everyone's, or these people's (and leads nobody owns). */
export type SalesReach = { all: true } | { all: false; userIds: string[]; unowned: boolean };

@Injectable()
export class SalesTeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async reachOf(userId: string): Promise<SalesReach> {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: SELECT });
    const level = levelOf(me);
    if (level === 'MANAGEMENT') return { all: true };
    if (level === 'EXECUTIVE') return { all: false, userIds: [userId], unowned: false };
    // People who left stay in, so their leads do not vanish from the Team Leader.
    const teamIds = me.leads.map((t) => t.id);
    const team = await this.prisma.user.findMany({
      where: {
        OR: [
          { salesLeadId: userId },
          // The team's own leader also has the executives who report to nobody yet.
          {
            salesLeadId: null,
            AND: [
              { OR: [{ salesLevel: null }, { salesLevel: 'EXECUTIVE' }] },
              { OR: [{ teamId: { in: teamIds } }, { extraTeams: { some: { id: { in: teamIds } } } }] },
            ],
          },
        ],
      },
      select: { id: true },
    });
    return { all: false, userIds: [...new Set([userId, ...team.map((u) => u.id)])], unowned: true };
  }

  /** The first of these people who is in the sales team now, if any. */
  async firstSalesPerson(ids: Array<string | null>): Promise<string | null> {
    const wanted = ids.filter((x): x is string => Boolean(x));
    if (!wanted.length) return null;
    const found = new Set((await this.prisma.user.findMany({ where: { AND: [{ id: { in: wanted } }, LEVELLED] }, select: { id: true } })).map((u) => u.id));
    return wanted.find((x) => found.has(x)) ?? null;
  }

  private present(u: Row) {
    return present(SalesPersonDto, { id: u.id, name: u.name, level: levelOf(u), levelSet: u.salesLevel !== null, leadId: u.salesLeadId });
  }

  async list() {
    const rows = await this.prisma.user.findMany({ where: LEVELLED, select: SELECT, orderBy: { name: 'asc' } });
    return rows.map((u) => this.present(u));
  }

  async update(actor: AuthedViewer, id: string, input: UpdateSalesPersonInput) {
    const before = await this.prisma.user.findFirst({ where: { AND: [{ id }, LEVELLED] }, select: SELECT });
    if (!before) throw Errors.notFound('Sales person');
    if (input.leadId) {
      if (input.level !== 'EXECUTIVE') throw Errors.validation('leadId: only an executive reports to a Team Leader');
      if (input.leadId === id) throw Errors.validation('leadId: nobody reports to themselves');
      const lead = await this.prisma.user.findFirst({ where: { AND: [{ id: input.leadId }, LEVELLED] }, select: SELECT });
      if (!lead || levelOf(lead) !== 'TEAM_LEAD') throw Errors.validation('leadId: pick a sales Team Leader');
    }
    const after = await this.prisma.$transaction(async (tx) => {
      const row = await tx.user.update({ where: { id }, data: { salesLevel: input.level, salesLeadId: input.leadId }, select: SELECT });
      // Nobody keeps reporting to someone who is no longer a Team Leader.
      if (input.level !== 'TEAM_LEAD') await tx.user.updateMany({ where: { salesLeadId: id }, data: { salesLeadId: null } });
      await this.audit.record(
        actor.userId,
        'SALES_LEVEL_CHANGE',
        'User',
        id,
        { from: { level: levelOf(before), leadId: before.salesLeadId }, to: { level: input.level, leadId: input.leadId } },
        tx,
      );
      return row;
    });
    return this.present(after);
  }
}
