// Row scopes (TechSpec 5.2) as Prisma `where` clauses, so filtering happens in SQL (AGENTS.md
// rule 5). A viewer holding several scopes gets the union (OR).
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@opshub/db';
import { OPEN_TEAM_DEPARTMENTS, type Scope } from '@opshub/policy';
import type { AuthedViewer } from '../common/request';
import { Errors } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { inTeams, teamsOf } from './team-membership';

const NOTHING = { id: { in: [] as string[] } };

/**
 * Which messages a viewer reaches (PRD access matrix, client threads). One structure, rendered as
 * a Prisma where for lists and as SQL for full-text search, so both apply the same scope.
 */
export interface CommunicationScope {
  userId: string;
  /** Admin and PM: every client message, plus unmatched mail except other people's personal mailboxes. */
  all: boolean;
  /** TL: messages on the team's projects, and untriaged messages of clients the team works for. */
  projectIds: string[];
  teamClientIds: string[];
  /** Member: messages linked to their tasks. */
  taskIds: string[];
  /** Accounts: confirmed billing threads. */
  billing: boolean;
  /**
   * Email threads holding a message the rules above reach. The whole thread is visible (masked),
   * so a client's follow-up shows before anyone triages it (PRD: "threads"). WhatsApp one-to-one
   * chats are one thread per person across every topic, so they stay message by message.
   */
  threadKeys: string[];
}

@Injectable()
export class ScopeService {
  constructor(private readonly prisma: PrismaService) {}

  /** Teams a viewer leads or belongs to, main or extra (a TL may lead a team they are not a member of). */
  async teamIds(v: AuthedViewer): Promise<string[]> {
    const teams = await this.prisma.team.findMany({ where: teamsOf(v.userId), select: { id: true } });
    return [...new Set([...teams.map((t) => t.id), ...(v.teamId ? [v.teamId] : [])])];
  }

  private async billingProjectIds(): Promise<string[]> {
    const rows = await this.prisma.billingRequest.findMany({ select: { projectId: true }, distinct: ['projectId'] });
    return rows.map((r) => r.projectId);
  }

  async projectWhere(v: AuthedViewer, scopes: Scope[]): Promise<Prisma.ProjectWhereInput> {
    if (scopes.includes('ALL')) return {};
    const or: Prisma.ProjectWhereInput[] = [];
    for (const s of scopes) {
      if (s === 'OWN_CLIENTS') or.push({ pmId: v.userId });
      if (s === 'OWN_TEAM') {
        const teamIds = await this.teamIds(v);
        or.push({ teamId: { in: teamIds } }, { tasks: { some: { OR: [{ teamId: { in: teamIds } }, { assigneeId: v.userId }] } } });
      }
      if (s === 'ASSIGNED') or.push({ tasks: { some: { assigneeId: v.userId } } });
      // The project's own team only: a task passed to the team does not open the whole client.
      if (s === 'OPEN_TEAMS') or.push({ team: { is: { AND: [teamsOf(v.userId), { department: { in: [...OPEN_TEAM_DEPARTMENTS] } }] } } });
      if (s === 'BILLING') or.push({ id: { in: await this.billingProjectIds() } });
    }
    return or.length ? { OR: or } : NOTHING;
  }

  async clientWhere(v: AuthedViewer, scopes: Scope[]): Promise<Prisma.ClientWhereInput> {
    if (scopes.includes('ALL')) return {};
    const or: Prisma.ClientWhereInput[] = [];
    for (const s of scopes) {
      if (s === 'OWN_CLIENTS') or.push({ pmId: v.userId });
      else or.push({ projects: { some: await this.projectWhere(v, [s]) } });
    }
    return or.length ? { OR: or } : NOTHING;
  }

  async taskWhere(v: AuthedViewer, scopes: Scope[]): Promise<Prisma.TaskWhereInput> {
    if (scopes.includes('ALL')) return {};
    const or: Prisma.TaskWhereInput[] = [];
    for (const s of scopes) {
      if (s === 'OWN_CLIENTS') or.push({ project: { pmId: v.userId } });
      if (s === 'OWN_TEAM') {
        const teamIds = await this.teamIds(v);
        or.push({ teamId: { in: teamIds } }, { project: { teamId: { in: teamIds } } }, { assigneeId: v.userId });
      }
      // Your own tasks, and the ones you gave to someone else (Loop "I assigned", PRD 1.5 team queue).
      if (s === 'ASSIGNED') or.push({ assigneeId: v.userId }, { createdById: v.userId });
      if (s === 'BILLING') or.push({ projectId: { in: await this.billingProjectIds() } });
    }
    return or.length ? { OR: or } : NOTHING;
  }

  credentialWhere(v: AuthedViewer, scopes: Scope[]): Prisma.CredentialWhereInput {
    if (scopes.includes('ALL')) return {};
    const or: Prisma.CredentialWhereInput[] = [];
    for (const s of scopes) {
      if (s === 'OWN_CLIENTS') or.push({ client: { pmId: v.userId } });
      if (s === 'ASSIGNED') {
        or.push({ grants: { some: { userId: v.userId, revokedAt: null, expiresAt: { gt: new Date() } } } });
      }
    }
    return or.length ? { OR: or } : NOTHING;
  }

  /** Leave rows: all (Admin, PM, HR), own team (TL), own (Member). */
  async leaveWhere(v: AuthedViewer, scopes: Scope[]): Promise<Prisma.LeaveWhereInput> {
    if (scopes.includes('ALL') || scopes.includes('PEOPLE')) return {};
    const or: Prisma.LeaveWhereInput[] = [];
    for (const s of scopes) {
      if (s === 'OWN_TEAM') or.push({ user: inTeams(await this.teamIds(v)) }, { userId: v.userId });
      if (s === 'ASSIGNED') or.push({ userId: v.userId });
    }
    return or.length ? { OR: or } : NOTHING;
  }

  /** Staff whose capacity a viewer may see: the same shape as leave. */
  async peopleWhere(v: AuthedViewer, scopes: Scope[]): Promise<Prisma.UserWhereInput> {
    if (scopes.includes('ALL') || scopes.includes('PEOPLE')) return {};
    const or: Prisma.UserWhereInput[] = [];
    for (const s of scopes) {
      if (s === 'OWN_TEAM') or.push(inTeams(await this.teamIds(v)), { id: v.userId });
      if (s === 'ASSIGNED') or.push({ id: v.userId });
    }
    return or.length ? { OR: or } : NOTHING;
  }

  async communicationScope(v: AuthedViewer, scopes: Scope[]): Promise<CommunicationScope> {
    const out: CommunicationScope = { userId: v.userId, all: false, projectIds: [], teamClientIds: [], taskIds: [], billing: false, threadKeys: [] };
    for (const s of scopes) {
      if (s === 'ALL') out.all = true;
      if (s === 'OWN_TEAM') {
        const teamIds = await this.teamIds(v);
        const projects = await this.prisma.project.findMany({ where: await this.projectWhere(v, ['OWN_TEAM']), select: { id: true } });
        const clients = await this.prisma.project.findMany({ where: { teamId: { in: teamIds } }, select: { clientId: true }, distinct: ['clientId'] });
        out.projectIds = projects.map((p) => p.id);
        out.teamClientIds = clients.map((c) => c.clientId);
      }
      if (s === 'ASSIGNED') {
        const tasks = await this.prisma.task.findMany({ where: { assigneeId: v.userId }, select: { id: true } });
        out.taskIds = tasks.map((t) => t.id);
      }
      if (s === 'BILLING') out.billing = true;
      if (s === 'OPEN_TEAMS') out.threadKeys = await this.openTeamThreads(v);
    }
    if (!out.all) {
      const anchors = this.messageRules(out);
      if (anchors.length) {
        const rows = await this.prisma.communication.findMany({ where: { channel: 'EMAIL', OR: anchors }, select: { threadKey: true }, distinct: ['threadKey'] });
        out.threadKeys = [...new Set([...out.threadKeys, ...rows.map((r) => r.threadKey)])];
      }
    }
    return out;
  }

  /**
   * Email threads of the clients of a team without a Team Leader (PRD 2.5, 31 Dec 2026): on the team's
   * projects, or not linked to a project yet and in a shared mailbox. Threads about money stay out:
   * quotations, contracts, invoices and anything marked billing (project value is hidden from the team).
   */
  private async openTeamThreads(v: AuthedViewer): Promise<string[]> {
    const projects = await this.prisma.project.findMany({ where: await this.projectWhere(v, ['OPEN_TEAMS']), select: { id: true, clientId: true } });
    if (!projects.length) return [];
    const clientIds = [...new Set(projects.map((p) => p.clientId))];
    const sent = { where: { clientId: { in: clientIds }, communicationId: { not: null } }, select: { communicationId: true } };
    const [quotes, contracts, bills] = await Promise.all([this.prisma.quotation.findMany(sent), this.prisma.contract.findMany(sent), this.prisma.billingRequest.findMany(sent)]);
    const money = await this.prisma.communication.findMany({
      where: {
        clientId: { in: clientIds },
        OR: [
          { category: 'BILLING' },
          { id: { in: [...quotes, ...contracts, ...bills].map((r) => r.communicationId!) } },
          ...['invoice', 'quotation'].map((word) => ({ subject: { contains: word, mode: 'insensitive' as const } })),
        ],
      },
      select: { threadKey: true },
      distinct: ['threadKey'],
    });
    const rows = await this.prisma.communication.findMany({
      where: {
        channel: 'EMAIL',
        threadKey: { notIn: money.map((m) => m.threadKey) },
        OR: [{ projectId: { in: projects.map((p) => p.id) } }, { projectId: null, clientId: { in: clientIds }, mailbox: { ownerUserId: null } }],
      },
      select: { threadKey: true },
      distinct: ['threadKey'],
    });
    return rows.map((r) => r.threadKey);
  }

  /** Per-message rules for viewers without ALL. */
  private messageRules(c: CommunicationScope): Prisma.CommunicationWhereInput[] {
    const or: Prisma.CommunicationWhereInput[] = [];
    if (c.projectIds.length) or.push({ projectId: { in: c.projectIds } });
    if (c.teamClientIds.length) or.push({ projectId: null, clientId: { in: c.teamClientIds } });
    if (c.taskIds.length) or.push({ taskId: { in: c.taskIds } });
    if (c.billing) or.push({ category: 'BILLING', triageState: 'CONFIRMED' });
    return or;
  }

  communicationWhereFrom(c: CommunicationScope): Prisma.CommunicationWhereInput {
    if (c.all) {
      // Unmatched mail in someone's personal mailbox stays with that person (PRD OQ6).
      return { OR: [{ clientId: { not: null } }, { mailboxId: null }, { mailbox: { ownerUserId: null } }, { mailbox: { ownerUserId: c.userId } }] };
    }
    const or = this.messageRules(c);
    if (c.threadKeys.length) or.push({ channel: 'EMAIL', threadKey: { in: c.threadKeys } });
    return or.length ? { OR: or } : NOTHING;
  }

  async communicationWhere(v: AuthedViewer, scopes: Scope[]): Promise<Prisma.CommunicationWhereInput> {
    return this.communicationWhereFrom(await this.communicationScope(v, scopes));
  }

  async requireCommunication(v: AuthedViewer, scopes: Scope[], id: string) {
    const c = await this.prisma.communication.findFirst({ where: { AND: [{ id }, await this.communicationWhere(v, scopes)] } });
    if (!c) throw Errors.notFound('Message');
    return c;
  }

  /** Billing requests: every one for Admin and Accounts, the PM's own clients' for a PM. */
  billingWhere(v: AuthedViewer, scopes: Scope[]): Prisma.BillingRequestWhereInput {
    if (scopes.includes('ALL') || scopes.includes('BILLING')) return {};
    const or: Prisma.BillingRequestWhereInput[] = [];
    if (scopes.includes('OWN_CLIENTS')) or.push({ client: { pmId: v.userId } });
    // Anyone who asked for an invoice follows it (Pre-Sales, PMs on a client they no longer hold).
    if (scopes.includes('OWN_CLIENTS') || scopes.includes('SALES_TEAM')) or.push({ raisedById: v.userId });
    return or.length ? { OR: or } : NOTHING;
  }

  /** Renewals: Accounts hears about every retainer and AMC (PRD 4.3), a PM about their own. */
  renewalWhere(v: AuthedViewer, scopes: Scope[]): Prisma.ProjectWhereInput {
    if (scopes.includes('ALL') || scopes.includes('BILLING')) return {};
    return scopes.includes('OWN_CLIENTS') ? { pmId: v.userId } : NOTHING;
  }

  /** Loads one project inside the viewer's scope, or 404 (never reveal that it exists). */
  async requireProject(v: AuthedViewer, scopes: Scope[], id: string) {
    const project = await this.prisma.project.findFirst({ where: { AND: [{ id }, await this.projectWhere(v, scopes)] } });
    if (!project) throw Errors.notFound('Project');
    return project;
  }

  async requireTask(v: AuthedViewer, scopes: Scope[], id: string) {
    const task = await this.prisma.task.findFirst({
      where: { AND: [{ id }, await this.taskWhere(v, scopes)] },
      include: { project: true },
    });
    if (!task) throw Errors.notFound('Task');
    return task;
  }

  async requireClient(v: AuthedViewer, scopes: Scope[], id: string) {
    const client = await this.prisma.client.findFirst({ where: { AND: [{ id }, await this.clientWhere(v, scopes)] } });
    if (!client) throw Errors.notFound('Client');
    return client;
  }
}
