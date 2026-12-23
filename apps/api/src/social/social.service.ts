// Social Media Tracker (PRD 1.5): each post moves through the Social Media team's flow one step at a
// time (SOCIAL_MOVES). Admin, the Social Media team and people given social.tracker see every client;
// a PM sees only their own clients, filtered in the query. Design Tracker (23 Dec 2026): each
// handover between the designer and the reviewer alerts the other one at once.
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@opshub/db';
import { maskBody, present, resolveVisibility, type Scope } from '@opshub/policy';
import {
  SOCIAL_MOVES,
  SOCIAL_STEP_LABELS,
  socialWindow,
  type CreateSocialPostInput,
  type SocialReminderInput,
  type SocialMoveView,
  type SocialPostView,
  type SocialStep,
  type UpdateSocialPostInput,
} from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { NotifyService } from '../notifications/notify.service';
import { PrismaService } from '../prisma/prisma.service';
import type { IncomingFile } from '../projects/projects.service';
import { StorageService } from '../storage/storage.service';
import { SocialMonthDto, SocialPostDto, SocialReminderDto } from './social.dtos';

const include = {
  client: { select: { companyName: true } },
  designer: { select: { name: true } },
  reviewer: { select: { name: true } },
  files: { orderBy: { createdAt: 'asc' } },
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
    designRequest: r.designRequest,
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
    clientRequest: note(r.clientRequest),
    clientRequestAt: r.clientRequestAt?.toISOString() ?? null,
    history: movesOf(r.history).map(
      (m): SocialMoveView => ({ from: m.from, to: m.to, at: m.at, byName: names.get(m.byId) ?? null, note: note(m.note) }),
    ),
    files: r.files.map((f) => ({
      id: f.id,
      fileName: f.fileName,
      size: f.size,
      uploadedById: f.uploadedById,
      uploadedByName: names.get(f.uploadedById) ?? null,
      createdAt: f.createdAt.toISOString(),
    })),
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly notify: NotifyService,
    private readonly storage: StorageService,
  ) {}

  /** A client request was logged: the designer, the reviewer and the Social Media Team Leaders hear. */
  private async tellClientRequest(v: AuthedViewer, r: Row) {
    if (!r.clientRequest) return;
    const leaders = (await this.prisma.team.findMany({ where: { department: 'SOCIAL_MEDIA' }, select: { leaderId: true } })).map((t) => t.leaderId);
    const to = [...new Set([r.designerId, r.reviewerId, ...leaders])].filter((id): id is string => Boolean(id) && id !== v.userId);
    await this.notify.notify(
      to,
      { kind: 'SOCIAL_CLIENT_REQUEST', title: `Client request: ${r.client.companyName} - ${r.title}`, body: r.clientRequest, link: `/social?month=${r.month}` },
      v.userId,
    );
  }

  /**
   * A post changed hands: the designer or the reviewer hears at once (only those two, decided by
   * Vedika on 23 Dec 2026). The note is what to change; notify() masks it.
   */
  private async tellMove(v: AuthedViewer, r: Row, to: SocialStep, note: string | null) {
    const what = `${r.client.companyName} - ${r.title}`;
    const design = `/design?month=${r.month}`;
    const social = `/social?month=${r.month}`;
    const key = `social-move:${r.id}:${movesOf(r.history).length}`;
    const tell = (userId: string | null, title: string, body: string | null, link: string) =>
      this.notify.notify([userId], { kind: 'SOCIAL_HANDOVER', title, body, link, dedupeKey: key }, v.userId);
    const by = v.name;
    if (to === 'DESIGN' && r.step === 'INTERNAL_REVIEW') {
      await tell(r.designerId, `Changes for you: ${what}`, note ? `${by}: ${note}` : null, design);
    } else if (to === 'DESIGN') {
      await tell(r.designerId, `New content for you: ${what}`, `${by} sent it for design.`, design);
    } else if (to === 'INTERNAL_REVIEW' && r.step === 'DESIGN') {
      const again = movesOf(r.history).some((m) => m.from === 'INTERNAL_REVIEW' && m.to === 'DESIGN');
      await tell(r.reviewerId, again ? `Changes done: ${what}` : `Design ready for you: ${what}`, `${by} sent it to you.`, social);
    } else if (to === 'INTERNAL_REVIEW' && r.step === 'CREATIVE_APPROVAL') {
      await tell(r.reviewerId, `Client asked for changes: ${what}`, `${note ?? ''}\nSend it to ${r.designer?.name ?? 'the designer'} with the changes.`.trim(), social);
    } else if (to === 'CREATIVE_APPROVAL') {
      await tell(r.designerId, `Sent to the client: ${what}`, `${by} sent your design to the client.`, design);
    } else if (to === 'APPROVED') {
      await tell(r.reviewerId, `Client approved: ${what}`, 'Send it forward today.', social);
      await tell(r.designerId, `Client approved your design: ${what}`, null, design);
    }
  }

  /** Each person's own reminder time. */
  async reminder(v: AuthedViewer) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: v.userId }, select: { socialRemindHour: true, socialRemindDays: true } });
    return present(SocialReminderDto, { hour: u.socialRemindHour, days: u.socialRemindDays });
  }

  async saveReminder(v: AuthedViewer, input: SocialReminderInput) {
    await this.prisma.user.update({ where: { id: v.userId }, data: { socialRemindHour: input.hour, socialRemindDays: input.days } });
    return this.reminder(v);
  }

  private async names(rows: Row[]) {
    const ids = [...new Set(rows.flatMap((r) => [...movesOf(r.history).map((m) => m.byId), ...r.files.map((f) => f.uploadedById)]))];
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
        // Design work that is not a post skips the content plan and goes straight to the designer.
        designRequest: input.designRequest ?? false,
        step: input.designRequest ? 'DESIGN' : 'CONTENT_PLAN',
        designerId: input.designerId ?? null,
        reviewerId: input.reviewerId ?? null,
        // No due date given: the last day of the planning window (January posts: 31 Dec).
        dueDate: new Date(input.dueDate || socialWindow(input.month).deadline),
        postOn: input.postOn ? new Date(input.postOn) : null,
        link: input.link || null,
        note: input.note || null,
        ...(input.clientRequest?.trim() ? { clientRequest: maskBody(input.clientRequest.trim()), clientRequestAt: new Date(), clientRequestById: v.userId } : {}),
        createdById: v.userId,
      },
      include,
    });
    await this.tellClientRequest(v, r);
    if (r.designRequest) {
      await this.notify.notify(
        [r.designerId],
        { kind: 'SOCIAL_HANDOVER', title: `New design request: ${r.client.companyName} - ${r.title}`, body: `${v.name} asked for it.`, link: `/design?month=${r.month}`, dedupeKey: `social-new:${r.id}` },
        v.userId,
      );
    }
    return (await this.present(v, [r]))[0];
  }

  async update(v: AuthedViewer, scopes: Scope[], id: string, input: UpdateSocialPostInput) {
    const before = await this.load(v, scopes, id);
    await this.assertRefs(v, scopes, input);
    const ask = input.clientRequest === undefined ? undefined : input.clientRequest?.trim() ? maskBody(input.clientRequest.trim()) : null;
    const askChanged = ask !== undefined && ask !== before.clientRequest;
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
        ...(askChanged ? { clientRequest: ask, clientRequestAt: ask ? new Date() : null, clientRequestById: ask ? v.userId : null } : {}),
      },
      include,
    });
    if (askChanged && ask) await this.tellClientRequest(v, r);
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
    await this.tellMove(v, before, to, move.note);
    return (await this.present(v, [await this.load(v, scopes, id)]))[0];
  }

  /**
   * A file for the other one (the design, the brief, a reference): the designer adds it and the
   * reviewer hears, or the other way round. Anyone else who adds one tells both.
   */
  async addFile(v: AuthedViewer, scopes: Scope[], id: string, file: IncomingFile | undefined) {
    if (!file) throw Errors.validation('file: required');
    const r = await this.load(v, scopes, id);
    const key = `social/${r.id}/${randomUUID()}${extname(file.originalname).slice(0, 12)}`;
    const contentType = file.mimetype || 'application/octet-stream';
    await this.storage.put(key, file.buffer, contentType);
    const f = await this.prisma.socialAttachment.create({
      data: { postId: r.id, storageKey: key, fileName: file.originalname.slice(0, 200), contentType, size: file.size, uploadedById: v.userId },
    });
    const to = v.userId === r.designerId ? [r.reviewerId] : v.userId === r.reviewerId ? [r.designerId] : [r.designerId, r.reviewerId];
    const toDesigner = to.length === 1 && to[0] === r.designerId;
    await this.notify.notify(
      to,
      {
        kind: 'SOCIAL_HANDOVER',
        title: `New file: ${r.client.companyName} - ${r.title}`,
        body: `${v.name} added ${f.fileName}.`,
        link: toDesigner ? `/design?month=${r.month}` : `/social?month=${r.month}`,
        dedupeKey: `social-file:${f.id}`,
      },
      v.userId,
    );
    return (await this.present(v, [await this.load(v, scopes, id)]))[0];
  }

  /** The stored file, for someone who can see its post (scoped in the query). */
  async fileFor(v: AuthedViewer, scopes: Scope[], fileId: string) {
    const f = await this.prisma.socialAttachment.findFirst({ where: { id: fileId, post: { client: clientWhere(v, scopes) } } });
    if (!f) throw Errors.notFound('File');
    return f;
  }

  /** Whoever added it, or someone who sees every client, can take a file off. */
  async removeFile(v: AuthedViewer, scopes: Scope[], fileId: string) {
    const f = await this.fileFor(v, scopes, fileId);
    if (f.uploadedById !== v.userId && !scopes.includes('ALL') && !scopes.includes('SOCIAL_TEAM')) {
      throw Errors.forbidden('Only the person who added this file can remove it');
    }
    await this.prisma.socialAttachment.delete({ where: { id: f.id } });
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
