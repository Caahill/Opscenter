import { Body, Controller, Delete, Get, Injectable, Param, Patch, Post } from '@nestjs/common';
import type { Team } from '@opshub/db';
import { present } from '@opshub/policy';
import {
  CreateTeamInput,
  UpdateTeamInput,
  type CreateTeamInput as CreateTeam,
  type UpdateTeamInput as UpdateTeam,
} from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import { CurrentViewer, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { Errors } from '../common/errors';
import { ZodPipe } from '../common/zod.pipe';
import { AckDto, TeamDto } from '../policy/dtos';
import { PrismaService } from '../prisma/prisma.service';
import { inTeams } from '../policy/team-membership';

const COUNTS = { _count: { select: { members: { where: { active: true } }, extraMembers: { where: { active: true } } } } } as const;

@Injectable()
export class TeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.prisma.team.findMany({
      orderBy: { name: 'asc' },
      include: COUNTS,
    });
  }

  async create(input: CreateTeam) {
    if (input.leaderId) await this.assertLeader(input.leaderId);
    const team = await this.prisma.team.create({
      data: { name: input.name, department: input.department, leaderId: input.leaderId ?? null },
    });
    return { ...team, _count: { members: 0, extraMembers: 0 } };
  }

  async update(actorId: string, id: string, input: UpdateTeam) {
    if (!(await this.prisma.team.findUnique({ where: { id } }))) throw Errors.notFound('Team');
    if (input.leaderId) await this.assertLeader(input.leaderId);
    await this.prisma.$transaction(async (tx) => {
      await tx.team.update({ where: { id }, data: { name: input.name, department: input.department, leaderId: input.leaderId } });
      await this.audit.record(actorId, 'TEAM_CHANGED', 'Team', id, { fields: Object.keys(input) }, tx);
    });
    return this.prisma.team.findUniqueOrThrow({
      where: { id },
      include: COUNTS,
    });
  }

  /** Only an unused team can go, so no person, project, task or chat is left pointing at nothing. */
  async remove(actorId: string, id: string) {
    const team = await this.prisma.team.findUnique({ where: { id } });
    if (!team) throw Errors.notFound('Team');
    const [people, projects, tasks, chats] = await Promise.all([
      this.prisma.user.count({ where: inTeams([id]) }),
      this.prisma.project.count({ where: { teamId: id } }),
      this.prisma.task.count({ where: { teamId: id } }),
      this.prisma.chatChannel.count({ where: { teamId: id } }),
    ]);
    if (people) throw Errors.invalidState(`Move its ${people === 1 ? 'member' : `${people} members`} to another team first (inactive people count too).`);
    if (projects || tasks || chats) throw Errors.invalidState('This team has projects, tasks or a team chat. Rename it instead.');
    await this.prisma.$transaction(async (tx) => {
      await tx.team.delete({ where: { id } });
      await this.audit.record(actorId, 'TEAM_DELETED', 'Team', id, {}, tx);
    });
  }

  private async assertLeader(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.active || !user.roles.includes('TEAM_LEADER')) {
      throw Errors.validation('leaderId: must be an active user with the Team Leader role');
    }
  }
}

const toTeamData = (t: Team & { _count: { members: number; extraMembers: number } }) => ({
  id: t.id,
  name: t.name,
  department: t.department,
  leaderId: t.leaderId,
  memberCount: t._count.members + t._count.extraMembers,
});

@Controller('teams')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  @Requires('team.read')
  async list() {
    return (await this.teams.list()).map((t) => present(TeamDto, toTeamData(t)));
  }

  @Post()
  @Requires('team.manage', 'ALL')
  async create(@Body(new ZodPipe(CreateTeamInput)) body: CreateTeam) {
    return present(TeamDto, toTeamData(await this.teams.create(body)));
  }

  @Patch(':id')
  @Requires('team.manage', 'ALL')
  async update(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(UpdateTeamInput)) body: UpdateTeam) {
    return present(TeamDto, toTeamData(await this.teams.update(v.userId, id, body)));
  }

  @Delete(':id')
  @Requires('team.manage', 'ALL')
  async remove(@CurrentViewer() v: AuthedViewer, @Param('id') id: string) {
    await this.teams.remove(v.userId, id);
    return present(AckDto, { ok: true });
  }
}
