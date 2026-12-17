// Social Media Tracker (PRD 1.5): each post moves through the Social Media team's flow one step at a
// time (SOCIAL_MOVES). Admin, the Social Media team and people given social.tracker see every client;
// a PM sees only their own clients, filtered in the query.
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@opshub/db';
import { maskBody, present, resolveVisibility, type Scope } from '@opshub/policy';
import {
  SOCIAL_MOVES,
  SOCIAL_STEP_LABELS,
  type CreateSocialPostInput,
  type SocialMoveView,
  type SocialPostView,
  type SocialStep,
  type UpdateSocialPostInput,
} from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { SocialMonthDto, SocialPostDto } from './social.dtos';

const include = {
  client: { select: { companyName: true } },
  designer: { select: { name: true } },
  reviewer: { select: { name: true } },
} satisfies Prisma.SocialPostInclude;
type Row = Prisma.SocialPostGetPayload<{ include: typeof include }>;

interface Move {
  from: SocialStep;
  to: SocialStep;
  at: string;
  byId: string;
  note: string | null;
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
export const monthOf = (d = new Date()) => d.toISOString().slice(0, 7);

function movesOf(v: Prisma.JsonValue): Move[] {
  return Array.isArray(v) ? (v.filter((m) => m && typeof m === 'object' && !Array.isArray(m)) as unknown as Move[]) : [];
}

function view(r: Row, names: Map<string, string>, noteRule: string): SocialPostView {
  const note = (n: string | null | undefined) => (!n || noteRule === 'none' ? null : noteRule === 'full' ? n : maskBody(n));
  return {
    id: r.id,
    month: r.month,
    clientId: r.clientId,
    clientName: r.client.companyName,
    title: r.title,
    kind: r.kind,
    step: r.step,
    stepAt: r.stepAt.toISOString(),
    designerId: r.designerId,
    designerName: r.designer?.name ?? null,
    reviewerId: r.reviewerId,
    reviewerName: r.reviewer?.name ?? null,
    dueDate: day(r.dueDate),
    postOn: day(r.postOn),
    link: r.link,
    note: r.note,
    history: movesOf(r.history).map(
      (m): SocialMoveView => ({ from: m.from, to: m.to, at: m.at, byName: names.get(m.byId) ?? null, note: note(m.note) }),
    ),
  };
}

/** Clients this viewer may see: everyone's, or a PM's own (in the WHERE, AGENTS.md rule 5). */
function clientWhere(v: AuthedViewer, scopes: Scope[]): Prisma.ClientWhereInput {
  if (scopes.includes('ALL') || scopes.includes('SOCIAL_TEAM')) return {};
  if (scopes.includes('OWN_CLIENTS')) return { pmId: v.userId };
  return { id: { in: [] } };
}

@Injectable()
export class SocialService {
  constructor(private readonly prisma: PrismaService) {}

  private async names(rows: Row[]) {
    const ids = [...new Set(rows.flatMap((r) => movesOf(r.history).map((m) => m.byId)))];
    const users = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    return new Map(users.map((u) => [u.id, u.name]));
  }

  private async present(v: AuthedViewer, rows: Row[]) {
    const names = await this.names(rows);
    const noteRule = resolveVisibility('social.note', v);
    return rows.map((r) => present(SocialPostDto, view(r, names, noteRule)));
  }

  /** The month's posts, earlier months' posts not posted yet, and which reports went out. */
  async month(v: AuthedViewer, scopes: Scope[], month: string) {
    const client = clientWhere(v, scopes);
    const [rows, reports, clients, people] = await Promise.all([
      this.prisma.socialPost.findMany({
        where: { client, OR: [{ month }, { month: { lt: month }, step: { not: 'POSTED' } }] },
        include,
        orderBy: [{ month: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.socialReport.findMany({ where: { month, client } }),
      this.prisma.client.findMany({ where: { AND: [client, { status: 'ACTIVE' }] }, select: { id: true, companyName: true }, orderBy: { companyName: 'asc' } }),
      this.prisma.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
    const senders = await this.prisma.user.findMany({ where: { id: { in: reports.map((r) => r.sentById) } }, select: { id: true, name: true } });
    return present(SocialMonthDto, {
      month,
      posts: await this.present(v, rows),
      reports: reports.map((r) => ({ clientId: r.clientId, sentAt: r.sentAt.toISOString(), sentByName: senders.find((u) => u.id === r.sentById)?.name ?? null })),
      clients: clients.map((c) => ({ id: c.id, name: c.companyName })),
      people,
    });
  }

  private async load(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.prisma.socialPost.findFirst({ where: { id, client: clientWhere(v, scopes) }, include });
    if (!r) throw Errors.notFound('Post');
    return r;
  }

  private async assertRefs(v: AuthedViewer, scopes: Scope[], input: { clientId?: string; designerId?: string | null; reviewerId?: string | null }) {
    if (input.clientId && !(await this.prisma.client.findFirst({ where: { AND: [{ id: input.clientId }, clientWhere(v, scopes)] }, select: { id: true } }))) {
      throw Errors.validation('clientId: not a client you can add posts for');
    }
    for (const [key, uid] of [['designerId', input.designerId], ['reviewerId', input.reviewerId]] as const) {
      if (uid && !(await this.prisma.user.findFirst({ where: { id: uid, active: true }, select: { id: true } }))) {
        throw Errors.validation(`${key}: not an active person`);
      }
    }
  }

  async create(v: AuthedViewer, scopes: Scope[], input: CreateSocialPostInput) {
    await this.assertRefs(v, scopes, input);
    const r = await this.prisma.socialPost.create({
      data: {
        month: input.month,
        clientId: input.clientId,
        title: input.title,
        kind: input.kind ?? 'STATIC',
        designerId: input.designerId ?? null,
        reviewerId: input.reviewerId ?? null,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        postOn: input.postOn ? new Date(input.postOn) : null,
        link: input.link || null,
        note: input.note || null,
        createdById: v.userId,
      },
      include,
    });
    return (await this.present(v, [r]))[0];
  }

  async update(v: AuthedViewer, scopes: Scope[], id: string, input: UpdateSocialPostInput) {
    await this.load(v, scopes, id);
    await this.assertRefs(v, scopes, input);
    const r = await this.prisma.socialPost.update({
      where: { id },
      data: {
        client: input.clientId ? { connect: { id: input.clientId } } : undefined,
        title: input.title,
        kind: input.kind,
        designer: input.designerId === undefined ? undefined : input.designerId ? { connect: { id: input.designerId } } : { disconnect: true },
        reviewer: input.reviewerId === undefined ? undefined : input.reviewerId ? { connect: { id: input.reviewerId } } : { disconnect: true },
        dueDate: input.dueDate === undefined ? undefined : input.dueDate ? new Date(input.dueDate) : null,
        postOn: input.postOn === undefined ? undefined : input.postOn ? new Date(input.postOn) : null,
        link: input.link === undefined ? undefined : input.link || null,
        note: input.note === undefined ? undefined : input.note || null,
      },
      include,
    });
    return (await this.present(v, [r]))[0];
  }

  /** One step forward, or back with a note saying what to change (SOCIAL_MOVES). */
  async move(v: AuthedViewer, scopes: Scope[], id: string, to: SocialStep, note?: string) {
    const before = await this.load(v, scopes, id);
    const rule = SOCIAL_MOVES[before.step];
    const back = rule.back === to;
    if (rule.next !== to && !back) {
      throw Errors.invalidState(`A post in ${SOCIAL_STEP_LABELS[before.step]} cannot move to ${SOCIAL_STEP_LABELS[to]}`);
    }
    if (back && !note?.trim()) throw Errors.validation('note: say what needs to change');
    const move: Move = { from: before.step, to, at: new Date().toISOString(), byId: v.userId, note: note?.trim() || null };
    // Guarded on the step it was read in, so two people clicking at once move it only once.
    const done = await this.prisma.socialPost.updateMany({
      where: { id, step: before.step },
      data: { step: to, stepAt: new Date(), history: [...movesOf(before.history), move] as unknown as Prisma.InputJsonValue },
    });
    if (done.count === 0) throw Errors.conflict('Someone else moved this post; refresh to see where it is');
    return (await this.present(v, [await this.load(v, scopes, id)]))[0];
  }

  async remove(v: AuthedViewer, scopes: Scope[], id: string) {
    await this.load(v, scopes, id);
    await this.prisma.socialPost.delete({ where: { id } });
  }

  /** Tick or untick the client's monthly report as sent. */
  async report(v: AuthedViewer, scopes: Scope[], clientId: string, month: string, sent: boolean) {
    if (!(await this.prisma.client.findFirst({ where: { AND: [{ id: clientId }, clientWhere(v, scopes)] }, select: { id: true } }))) {
      throw Errors.notFound('Client');
    }
    if (sent) {
      await this.prisma.socialReport.upsert({ where: { clientId_month: { clientId, month } }, create: { clientId, month, sentById: v.userId }, update: {} });
    } else {
      await this.prisma.socialReport.deleteMany({ where: { clientId, month } });
    }
    return this.month(v, scopes, month);
  }
}
