// Run slots (PRD 6.4, like SERP Console's): a team books a time for its ranking runs so the SEO and
// Advanced SEO teams do not run at once. Everyone with rankings.read sees every slot's time; client
// names and notes only for the viewer's own team (Admin and PMs: both). The reminder and repeats are
// the worker's rankings.slots job. Starting the runs still happens in SERP Console.
import { Injectable } from '@nestjs/common';
import { slotClientWhere, slotEnd, type RankingSlot } from '@opshub/db';
import { present, type Scope } from '@opshub/policy';
import type { CreateRankingSlotInput, RankingDepartment, SlotClashQuery } from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { RankingSlotClashDto, RankingSlotCreatedDto, RankingSlotDto, RankingSlotOptionsDto } from './rankings.dtos';
import { RankingsService } from './rankings.service';

const DAY = 86_400_000;

@Injectable()
export class RankingSlotsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rankings: RankingsService,
  ) {}

  private clients(department: RankingDepartment, ids: string[] = []) {
    return this.prisma.client.findMany({ where: slotClientWhere(department, ids), orderBy: { companyName: 'asc' }, select: { id: true, companyName: true } });
  }

  private async view(s: RankingSlot, own: boolean, now: Date, names: Map<string, string>) {
    const clients = own ? (await this.clients(s.department as RankingDepartment, s.clientIds)).map((c) => ({ id: c.id, name: c.companyName })) : null;
    return present(RankingSlotDto, {
      id: s.id,
      department: s.department,
      own,
      startsAt: s.startsAt.toISOString(),
      durationMinutes: s.durationMinutes,
      repeatDays: s.repeatDays,
      state: now < s.startsAt ? 'upcoming' : now < slotEnd(s) ? 'open' : 'over',
      allClients: s.clientIds.length === 0,
      clients,
      clientCount: clients ? clients.length : s.clientIds.length || null,
      note: own ? s.note : null,
      createdByName: own ? (names.get(s.createdById) ?? null) : null,
    });
  }

  /** Slots from two days ago on, plus every repeating one, soonest first. */
  async list(v: AuthedViewer, scopes: Scope[]) {
    const mine = await this.rankings.departments(v, scopes);
    const now = new Date();
    const slots = await this.prisma.rankingSlot.findMany({
      where: { OR: [{ startsAt: { gte: new Date(now.getTime() - 2 * DAY) } }, { repeatDays: { not: null } }] },
      orderBy: { startsAt: 'asc' },
      take: 200,
    });
    const users = await this.prisma.user.findMany({ where: { id: { in: [...new Set(slots.map((s) => s.createdById))] } }, select: { id: true, name: true } });
    const names = new Map(users.map((u) => [u.id, u.name]));
    return Promise.all(slots.map((s) => this.view(s, mine.includes(s.department as RankingDepartment), now, names)));
  }

  /** The teams the viewer may book for, with their active clients. */
  async options(v: AuthedViewer, scopes: Scope[]) {
    const mine = await this.rankings.departments(v, scopes);
    const teams = await Promise.all(mine.map(async (department) => ({ department, clients: (await this.clients(department)).map((c) => ({ id: c.id, name: c.companyName })) })));
    return present(RankingSlotOptionsDto, { teams });
  }

  /** Other teams' slots that overlap the window (a repeating slot counts at its next date). */
  async clashes(department: RankingDepartment, startsAt: Date, minutes: number, ignoreId?: string) {
    const end = new Date(startsAt.getTime() + minutes * 60_000);
    const others = await this.prisma.rankingSlot.findMany({
      where: { department: { not: department }, ...(ignoreId ? { id: { not: ignoreId } } : {}), startsAt: { lt: end } },
    });
    return others
      .filter((o) => slotEnd(o) > startsAt)
      .map((o) => present(RankingSlotClashDto, { slotId: o.id, department: o.department, startsAt: o.startsAt.toISOString(), durationMinutes: o.durationMinutes }));
  }

  private async assertTeam(v: AuthedViewer, scopes: Scope[], department: RankingDepartment) {
    if (!(await this.rankings.departments(v, scopes)).includes(department)) throw Errors.forbidden('You can book slots for your own team only');
  }

  async checkClashes(v: AuthedViewer, scopes: Scope[], q: SlotClashQuery) {
    await this.assertTeam(v, scopes, q.department);
    return this.clashes(q.department, new Date(q.startsAt), q.durationMinutes);
  }

  async create(v: AuthedViewer, scopes: Scope[], input: CreateRankingSlotInput) {
    await this.assertTeam(v, scopes, input.department);
    const start = new Date(input.startsAt);
    if (start.getTime() < Date.now() - 5 * 60_000) throw Errors.validation('That time has already passed. Pick a time from now on.');
    const ids = [...new Set(input.clientIds)];
    if (ids.length && (await this.prisma.client.count({ where: slotClientWhere(input.department, ids) })) !== ids.length) {
      throw Errors.validation("clientIds: some of the picked clients are not this team's active clients");
    }
    const slot = await this.prisma.rankingSlot.create({
      data: {
        department: input.department,
        startsAt: start,
        durationMinutes: input.durationMinutes,
        repeatDays: input.repeatDays,
        clientIds: ids,
        note: input.note || null,
        createdById: v.userId,
      },
    });
    const names = new Map([[v.userId, (await this.prisma.user.findUniqueOrThrow({ where: { id: v.userId }, select: { name: true } })).name]]);
    return present(RankingSlotCreatedDto, {
      slot: await this.view(slot, true, new Date(), names),
      clashes: await this.clashes(input.department, start, input.durationMinutes, slot.id),
    });
  }

  /** Removes the slot (and every repeat of it). Another team's slot is "not found". */
  async remove(v: AuthedViewer, scopes: Scope[], id: string) {
    const mine = await this.rankings.departments(v, scopes);
    const gone = await this.prisma.rankingSlot.deleteMany({ where: { id, department: { in: mine } } });
    if (!gone.count) throw Errors.notFound('Run slot');
  }
}
