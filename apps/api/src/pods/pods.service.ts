// Pods (PRD 9, 29 Dec 2026): which office space is free and when. Everyone books a free time for an
// interview or a meeting and changes or cancels their own; Admin any. HR Recruitment books a pod for an
// in-office interview through bookForInterview / syncInterview, inside the interview's transaction.
// Two live bookings on one space never overlap: the database refuses it (PodBooking_no_overlap), so
// two people booking the same time at once cannot both win. The checks here only give a clearer message.
import { Injectable } from '@nestjs/common';
import { releasePodWatches, type Prisma } from '@opshub/db';
import { present, scopesFor, type Scope } from '@opshub/policy';
import {
  dayDate,
  formatPodTime,
  istAt,
  istDayOf,
  isPodWeekday,
  podDayBounds,
  podNow,
  podWindowProblem,
  POD_LOCATION,
  todayIn,
  DEFAULT_TIMEZONE,
  type CreatePodBookingInput,
  type CreatePodSpaceInput,
  type PodFreeQuery,
  type PodKind,
  type UpdatePodBookingInput,
  type UpdatePodSpaceInput,
} from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import { DirectoryService } from '../common/directory.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { NotifyService } from '../notifications/notify.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.gateway';
import { PodBookingDto, PodDayDto, PodFreeDto, PodNowDto, PodSpaceDto, PodsChangedDto } from './pods.dtos';

type Tx = Prisma.TransactionClient;

const INCLUDE = {
  space: { select: { name: true } },
  interview: { select: { application: { select: { candidate: { select: { name: true } } } } } },
} satisfies Prisma.PodBookingInclude;
type Row = Prisma.PodBookingGetPayload<{ include: typeof INCLUDE }>;

/** True when Postgres refused the write because of PodBooking_no_overlap (SQLSTATE 23P01). */
export function isOverlap(err: unknown): boolean {
  const text = `${err instanceof Error ? err.message : ''} ${JSON.stringify((err as { meta?: unknown })?.meta ?? '')}`;
  return text.includes('PodBooking_no_overlap') || text.includes('23P01');
}

const live = { cancelledAt: null } as const;
const span = (b: { startsAt: Date; endsAt: Date }) => `${formatPodTime(b.startsAt)} to ${formatPodTime(b.endsAt)}`;

@Injectable()
export class PodsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly directory: DirectoryService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly notify: NotifyService,
  ) {}

  // ---- Spaces ----

  private presentSpace(s: { id: string; name: string; active: boolean; sortOrder: number }) {
    return present(PodSpaceDto, { id: s.id, name: s.name, active: s.active, sortOrder: s.sortOrder });
  }

  private allSpaces() {
    return this.prisma.podSpace.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
  }

  async spaces() {
    return (await this.allSpaces()).map((s) => this.presentSpace(s));
  }

  async createSpace(v: AuthedViewer, input: CreatePodSpaceInput) {
    if (await this.prisma.podSpace.findFirst({ where: { name: { equals: input.name, mode: 'insensitive' } } })) throw Errors.conflict('A space with this name already exists');
    const last = await this.prisma.podSpace.aggregate({ _max: { sortOrder: true } });
    const s = await this.prisma.podSpace.create({ data: { name: input.name, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
    await this.audit.record(v.userId, 'POD_SPACE_CHANGED', 'PodSpace', s.id, { added: true });
    await this.changed([todayIn(DEFAULT_TIMEZONE)]);
    return this.presentSpace(s);
  }

  /** Switching a space off keeps its bookings; it just takes no new ones and leaves Find a free pod. */
  async updateSpace(v: AuthedViewer, id: string, input: UpdatePodSpaceInput) {
    const before = await this.prisma.podSpace.findUnique({ where: { id } });
    if (!before) throw Errors.notFound('Space');
    if (input.name && (await this.prisma.podSpace.findFirst({ where: { id: { not: id }, name: { equals: input.name, mode: 'insensitive' } } })))
      throw Errors.conflict('A space with this name already exists');
    const s = await this.prisma.podSpace.update({ where: { id }, data: input });
    await this.audit.record(v.userId, 'POD_SPACE_CHANGED', 'PodSpace', id, {
      ...(input.name !== undefined && input.name !== before.name ? { renamed: true } : {}),
      ...(input.active !== undefined && input.active !== before.active ? { active: input.active } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    });
    await this.changed([todayIn(DEFAULT_TIMEZONE)]);
    return this.presentSpace(s);
  }

  // ---- Reading ----

  private async holiday(day: string, tx: Tx = this.prisma): Promise<string | null> {
    const h = await tx.holiday.findUnique({ where: { date_location: { date: dayDate(day), location: POD_LOCATION } }, select: { name: true } });
    return h?.name ?? null;
  }

  private async presentBookings(v: AuthedViewer, rows: Row[]) {
    const names = await this.directory.names(rows.map((r) => r.bookedById));
    const admin = scopesFor(v.roles, 'pods.book').includes('ALL');
    return rows.map((r) =>
      present(
        PodBookingDto,
        {
          id: r.id,
          spaceId: r.spaceId,
          spaceName: r.space.name,
          startsAt: r.startsAt.toISOString(),
          endsAt: r.endsAt.toISOString(),
          kind: r.kind,
          bookedById: r.bookedById,
          bookedByName: names.get(r.bookedById) ?? null,
          fromInterview: Boolean(r.interviewId),
          interviewId: r.interviewId,
          candidateName: r.interview?.application.candidate.name ?? null,
          canChange: admin || r.bookedById === v.userId,
        },
        { entityId: r.id },
      ),
    );
  }

  private dayBookings(day: string) {
    const { opens, closes } = podDayBounds(day);
    return this.prisma.podBooking.findMany({
      where: { ...live, startsAt: { lt: closes }, endsAt: { gt: opens } },
      include: INCLUDE,
      orderBy: { startsAt: 'asc' },
    });
  }

  /** One day: the spaces (switched-off ones only when they still have a booking that day), bookings, holiday. */
  async day(v: AuthedViewer, date: string) {
    const [spaces, rows, holiday] = await Promise.all([this.allSpaces(), this.dayBookings(date), this.holiday(date)]);
    const used = new Set(rows.map((r) => r.spaceId));
    const { opens, closes } = podDayBounds(date);
    return present(PodDayDto, {
      date,
      open: isPodWeekday(date) && !holiday,
      holiday,
      opens: opens.toISOString(),
      closes: closes.toISOString(),
      spaces: spaces.filter((s) => s.active || used.has(s.id)).map((s) => this.presentSpace(s)),
      bookings: await this.presentBookings(v, rows),
    });
  }

  /** Each active space right now: free until, or booked until and next free at. */
  async now(v: AuthedViewer, at = new Date()) {
    const date = istDayOf(at);
    const [spaces, rows, holiday, watches] = await Promise.all([
      this.allSpaces(),
      this.dayBookings(date),
      this.holiday(date),
      this.prisma.podWatch.findMany({ where: { userId: v.userId }, select: { spaceId: true } }),
    ]);
    const watching = new Set(watches.map((w) => w.spaceId));
    const { opens, closes } = podDayBounds(date);
    const open = isPodWeekday(date) && !holiday;
    return spaces
      .filter((s) => s.active)
      .map((s) => {
        const n = podNow(rows.filter((r) => r.spaceId === s.id), at, opens, closes, open);
        return present(PodNowDto, { spaceId: s.id, spaceName: s.name, state: n.state, until: n.until?.toISOString() ?? null, nextFreeAt: n.nextFreeAt?.toISOString() ?? null, watching: n.state === 'BOOKED' && watching.has(s.id) });
      });
  }

  /** Tells the viewer once when this space, busy now, is free. Asking twice keeps one watch. */
  async watch(v: AuthedViewer, spaceId: string) {
    const space = (await this.now(v)).map((n) => n.data).find((n) => n.spaceId === spaceId);
    if (!space) throw Errors.notFound('Space');
    if (space.state === 'FREE') throw Errors.invalidState(`${String(space.spaceName)} is free now, so you can book it`);
    if (space.state === 'CLOSED') throw Errors.invalidState('The pods are closed now');
    await this.prisma.podWatch.upsert({ where: { spaceId_userId: { spaceId, userId: v.userId } }, update: {}, create: { spaceId, userId: v.userId } });
  }

  async unwatch(v: AuthedViewer, spaceId: string) {
    await this.prisma.podWatch.deleteMany({ where: { spaceId, userId: v.userId } });
  }

  /** Find a free pod: the active spaces with nothing booked in the window. */
  async free(q: PodFreeQuery) {
    const startsAt = istAt(q.date, q.start);
    const endsAt = new Date(startsAt.getTime() + q.minutes * 60_000);
    const closedReason = await this.closedReason(startsAt, endsAt);
    const spaces = closedReason ? [] : await this.freeSpaces(startsAt, endsAt, q.except);
    return present(PodFreeDto, { date: q.date, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), closedReason, spaces: spaces.map((s) => this.presentSpace(s)) });
  }

  private async freeSpaces(startsAt: Date, endsAt: Date, except?: string) {
    const spaces = await this.prisma.podSpace.findMany({
      // `except` is a booking id, or an interview id (HR moving an interview keeps its own pod free).
      where: {
        active: true,
        bookings: {
          none: { ...live, startsAt: { lt: endsAt }, endsAt: { gt: startsAt }, ...(except ? { AND: [{ id: { not: except } }, { OR: [{ interviewId: null }, { interviewId: { not: except } }] }] } : {}) },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return spaces;
  }

  /** Why nothing can be booked in this window (hours, weekend, holiday), or null. */
  private async closedReason(startsAt: Date, endsAt: Date, tx: Tx = this.prisma): Promise<string | null> {
    const problem = podWindowProblem(startsAt, endsAt);
    if (problem) return problem;
    const holiday = await this.holiday(istDayOf(startsAt), tx);
    return holiday ? `The office is closed for ${holiday}` : null;
  }

  // ---- Booking ----

  /** Every rule a new or moved booking must pass, in the transaction that writes it. */
  private async check(tx: Tx, spaceId: string, startsAt: Date, endsAt: Date, opts: { except?: string; keepPast?: boolean } = {}) {
    const reason = await this.closedReason(startsAt, endsAt, tx);
    if (reason) throw Errors.validation(reason);
    if (!opts.keepPast && endsAt <= new Date()) throw Errors.validation('This time has already passed');
    // One booking at a time per space: the next one waits here, then sees the clash. Meeting only at the
    // overlap constraint, several at once deadlock and Postgres stops them with an error.
    await tx.$queryRaw`SELECT "id" FROM "PodSpace" WHERE "id" = ${spaceId} FOR NO KEY UPDATE`;
    const space = await tx.podSpace.findUnique({ where: { id: spaceId } });
    if (!space) throw Errors.validation('Pick a space');
    if (!space.active) throw Errors.validation(`${space.name} is switched off`);
    const clash = await tx.podBooking.findFirst({
      where: { ...live, spaceId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt }, ...(opts.except ? { id: { not: opts.except } } : {}) },
      orderBy: { startsAt: 'asc' },
    });
    if (clash) throw Errors.conflict(`${space.name} is booked from ${span(clash)}. Pick another time or space.`);
    return space;
  }

  /** Runs a write that may hit the overlap constraint; a lost race becomes a 409 like any other clash. */
  private async guard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (isOverlap(err)) throw Errors.conflict('Someone has just booked this time. Pick another time or space.');
      throw err;
    }
  }

  private async one(v: AuthedViewer, id: string) {
    const row = await this.prisma.podBooking.findFirst({ where: { id, ...live }, include: INCLUDE });
    if (!row) throw Errors.notFound('Booking');
    return (await this.presentBookings(v, [row]))[0]!;
  }

  async book(v: AuthedViewer, input: CreatePodBookingInput) {
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    const created = await this.guard(() =>
      this.prisma.$transaction(async (tx) => {
        await this.check(tx, input.spaceId, startsAt, endsAt);
        return tx.podBooking.create({ data: { spaceId: input.spaceId, startsAt, endsAt, kind: input.kind, bookedById: v.userId } });
      }),
    );
    await this.changed([istDayOf(startsAt)]);
    return this.one(v, created.id);
  }

  /** The booking, if the viewer may change it: their own, or any for Admin. */
  private async own(v: AuthedViewer, scopes: Scope[], id: string) {
    const b = await this.prisma.podBooking.findFirst({ where: { id, ...live } });
    if (!b) throw Errors.notFound('Booking');
    if (!scopes.includes('ALL') && b.bookedById !== v.userId) throw Errors.forbidden('You can change only your own bookings');
    return b;
  }

  async update(v: AuthedViewer, scopes: Scope[], id: string, input: UpdatePodBookingInput) {
    const before = await this.own(v, scopes, id);
    const startsAt = input.startsAt ? new Date(input.startsAt) : before.startsAt;
    const endsAt = input.endsAt ? new Date(input.endsAt) : before.endsAt;
    const spaceId = input.spaceId ?? before.spaceId;
    const moved = startsAt.getTime() !== before.startsAt.getTime() || endsAt.getTime() !== before.endsAt.getTime();
    if (before.interviewId && moved) throw Errors.invalidState('This pod is booked for an interview. Move the interview in HR Recruitment and the pod moves with it.');
    if (before.interviewId && input.kind && input.kind !== before.kind) throw Errors.invalidState('A pod booked for an interview stays an interview');
    await this.guard(() =>
      this.prisma.$transaction(async (tx) => {
        if (moved || spaceId !== before.spaceId) await this.check(tx, spaceId, startsAt, endsAt, { except: id });
        await tx.podBooking.update({ where: { id }, data: { spaceId, startsAt, endsAt, kind: (input.kind ?? before.kind) as PodKind } });
        if (before.bookedById !== v.userId) await this.audit.record(v.userId, 'POD_BOOKING_CHANGED', 'PodBooking', id, { bookedById: before.bookedById }, tx);
      }),
    );
    await this.changed([istDayOf(before.startsAt), istDayOf(startsAt)]);
    return this.one(v, id);
  }

  /** Cancels the booking. One made for an interview gives the pod back; the interview itself stays. */
  async cancel(v: AuthedViewer, scopes: Scope[], id: string) {
    const before = await this.own(v, scopes, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.podBooking.update({ where: { id }, data: { cancelledAt: new Date(), cancelledById: v.userId } });
      if (before.bookedById !== v.userId) await this.audit.record(v.userId, 'POD_BOOKING_CANCELLED', 'PodBooking', id, { bookedById: before.bookedById }, tx);
    });
    await this.changed([istDayOf(before.startsAt)]);
  }

  // ---- HR Recruitment (called inside the interview's transaction) ----

  /**
   * Keeps an interview's pod in step with the interview: books, moves, changes space or gives the pod
   * back. `spaceId` null means no pod. Throws 409 when the pod is taken, so the interview change is
   * rolled back with it. Returns the India dates touched, for changed().
   */
  async syncInterview(tx: Tx, v: AuthedViewer, interviewId: string, want: { spaceId: string | null; startsAt: Date; endsAt: Date }): Promise<string[]> {
    const current = await tx.podBooking.findFirst({ where: { interviewId, ...live } });
    const dates = new Set<string>();
    if (current) dates.add(istDayOf(current.startsAt));
    if (!want.spaceId) {
      if (current) await tx.podBooking.update({ where: { id: current.id }, data: { cancelledAt: new Date(), cancelledById: v.userId } });
      return [...dates];
    }
    const same = current && current.spaceId === want.spaceId && current.startsAt.getTime() === want.startsAt.getTime() && current.endsAt.getTime() === want.endsAt.getTime();
    if (same) return [...dates];
    // An interview already under way or over keeps its pod where it was.
    await this.check(tx, want.spaceId, want.startsAt, want.endsAt, { except: current?.id });
    try {
      if (current) await tx.podBooking.update({ where: { id: current.id }, data: { spaceId: want.spaceId, startsAt: want.startsAt, endsAt: want.endsAt } });
      else await tx.podBooking.create({ data: { spaceId: want.spaceId, startsAt: want.startsAt, endsAt: want.endsAt, kind: 'INTERVIEW', bookedById: v.userId, interviewId } });
    } catch (err) {
      if (isOverlap(err)) throw Errors.conflict('Someone has just booked this pod at that time. Pick another pod or time.');
      throw err;
    }
    dates.add(istDayOf(want.startsAt));
    return [...dates];
  }

  /** Tells every signed-in person's open Pods page to reload these days. Carries dates only. */
  async changed(dates: string[]) {
    const unique = [...new Set(dates)];
    if (!unique.length) return;
    // A booking given back may free a space someone is waiting for.
    await this.notify.announce((await releasePodWatches(this.prisma, new Date())).ids);
    const users = await this.prisma.user.findMany({ where: { active: true }, select: { id: true } });
    await Promise.all(users.map((u) => this.realtime.emitTo(u.id, 'pods.changed', async () => present(PodsChangedDto, { dates: unique }))));
  }
}
