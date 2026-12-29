// HR Recruitment (PRD 8, 22 Dec 2026). HR and Admin only (recruit.read / recruit.manage), so there is no
// row scope: whoever passes the guard sees every candidate. The mobile number decides who is the same
// person (unique phoneHash); mobile and email are encrypted and never go into logs, errors or events.
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { Injectable } from '@nestjs/common';
import { Prisma, recruitReminders } from '@opshub/db';
import { present } from '@opshub/policy';
import {
  addDays,
  advanceStage,
  CALL_OUTCOME_LABELS,
  dayDate,
  DEFAULT_TIMEZONE,
  INTERVIEW_RESULT_LABELS,
  INTERVIEW_ROUND_LABELS,
  INTERVIEW_STATUS_LABELS,
  readMobile,
  RECRUIT_CLOSED,
  RECRUIT_STAGE_LABELS,
  RECRUIT_TO_CALL,
  stageAfterCall,
  stageAfterInterview,
  todayIn,
  ymd,
  type AddApplicationInput,
  type AddCandidateInput,
  type ExistingCandidate,
  type InterviewResult,
  type ListCandidatesQuery,
  type ListInterviewsQuery,
  type LogCallInput,
  type RecruitDepartmentInput,
  type RecruitImportInput,
  type RecruitImportView,
  type RecruitIntakeInput,
  type RecruitOpeningInput,
  type RecruitSourceInput,
  type RecruitStage,
  type ReminderActionInput,
  type ScheduleInterviewInput,
  type SetStageInput,
  type UpdateApplicationInput,
  type UpdateCandidateInput,
  type UpdateInterviewInput,
  type UpdateRecruitDepartmentInput,
  type UpdateRecruitOpeningInput,
  type UpdateRecruitSourceInput,
} from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import { PodsService } from '../pods/pods.service';
import { DirectoryService } from '../common/directory.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import type { IncomingFile } from '../projects/projects.service';
import { StorageService } from '../storage/storage.service';
import { guessMapping, ImportFileError, readImportFile, readRow, type ImportRow } from './recruit-import';
import {
  ApplicationDto,
  CandidateAddedDto,
  CandidateDto,
  PossibleDuplicateDto,
  RecruitCallDto,
  RecruitDepartmentDto,
  RecruitEventDto,
  RecruitImportDto,
  RecruitInterviewDto,
  RecruitListDto,
  RecruitOpeningDto,
  RecruitReminderDto,
  RecruitRowDto,
  RecruitSettingsDto,
  RecruitSourceDto,
} from './recruit.dto';

type Tx = Prisma.TransactionClient;
const PAGE_SIZE = 50;
const EXISTS = 'This candidate already exists.';
const FILE_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

const today = () => todayIn(DEFAULT_TIMEZONE);
/** Midnight IST at the start of a day. */
export const istStart = (day: string) => new Date(`${day}T00:00:00+05:30`);
const day = (d: Date | null) => (d ? ymd(d) : null);
const money = (d: Prisma.Decimal | null) => (d ? d.toFixed(2) : null);
/** A YYYY-MM-DD input as a date column value; undefined stays "leave as it is". */
const dateIn = (s: string | null | undefined) => (s ? dayDate(s) : s === undefined ? undefined : null);
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

const OPENING = { select: { title: true, openSince: true, department: { select: { name: true } } } } as const;
const APP_INCLUDE = {
  opening: OPENING,
  source: { select: { name: true, kind: true } },
  calls: { orderBy: { calledAt: 'desc' } },
  interviews: { orderBy: { at: 'desc' }, include: { podBookings: { where: { cancelledAt: null }, include: { space: { select: { name: true } } } } } },
  events: { orderBy: { at: 'desc' } },
} satisfies Prisma.JobApplicationInclude;
const INTERVIEW_INCLUDE = {
  application: { select: { candidateId: true, candidate: { select: { name: true } }, opening: OPENING } },
  podBookings: { where: { cancelledAt: null }, include: { space: { select: { name: true } } } },
} satisfies Prisma.RecruitInterviewInclude;
type InterviewRow = Prisma.RecruitInterviewGetPayload<{ include: typeof INTERVIEW_INCLUDE }>;

const presentInterview = (i: InterviewRow) =>
  present(
    RecruitInterviewDto,
    {
      id: i.id,
      applicationId: i.applicationId,
      candidateId: i.application.candidateId,
      candidateName: i.application.candidate.name,
      position: i.application.opening.title,
      department: i.application.opening.department.name,
      round: i.round,
      at: i.at.toISOString(),
      interviewer: i.interviewer,
      mode: i.mode,
      durationMinutes: i.durationMinutes,
      podSpaceId: i.podBookings[0]?.spaceId ?? null,
      podName: i.podBookings[0]?.space.name ?? null,
      status: i.status,
      feedback: i.feedback,
      result: i.result,
      rejectionReason: i.rejectionReason,
    },
    { entityId: i.id },
  );

@Injectable()
export class RecruitService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly directory: DirectoryService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly pods: PodsService,
  ) {}

  // ---- Settings ----

  async settings() {
    const [sources, departments, openings, owners] = await Promise.all([
      this.prisma.recruitSource.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.recruitDepartment.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.recruitOpening.findMany({ include: { department: { select: { name: true } } }, orderBy: [{ status: 'asc' }, { title: 'asc' }] }),
      this.prisma.user.findMany({ where: { active: true, roles: { hasSome: ['HR', 'ADMIN'] } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
    return present(RecruitSettingsDto, {
      sources: sources.map((s) => present(RecruitSourceDto, { id: s.id, name: s.name, kind: s.kind, aliases: s.aliases, active: s.active })),
      departments: departments.map((d) => present(RecruitDepartmentDto, { id: d.id, name: d.name, active: d.active })),
      openings: openings.map((o) =>
        present(RecruitOpeningDto, { id: o.id, title: o.title, departmentId: o.departmentId, departmentName: o.department.name, openSince: day(o.openSince), status: o.status }),
      ),
      owners,
    });
  }

  private async saveSetting(what: string, save: () => Promise<unknown>) {
    try {
      await save();
    } catch (e) {
      if (isUnique(e)) throw Errors.conflict(`There is already a ${what} with this name`);
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') throw Errors.notFound(what);
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') throw Errors.validation('departmentId: not a department in Settings');
      throw e;
    }
    return this.settings();
  }

  createSource(input: RecruitSourceInput) {
    return this.saveSetting('source', () => this.prisma.recruitSource.create({ data: input }));
  }
  updateSource(id: string, input: UpdateRecruitSourceInput) {
    return this.saveSetting('source', () => this.prisma.recruitSource.update({ where: { id }, data: input }));
  }
  createDepartment(input: RecruitDepartmentInput) {
    return this.saveSetting('department', () => this.prisma.recruitDepartment.create({ data: input }));
  }
  updateDepartment(id: string, input: UpdateRecruitDepartmentInput) {
    return this.saveSetting('department', () => this.prisma.recruitDepartment.update({ where: { id }, data: input }));
  }
  createOpening(input: RecruitOpeningInput) {
    return this.saveSetting('position', () => this.prisma.recruitOpening.create({ data: { ...input, openSince: dateIn(input.openSince) } }));
  }
  updateOpening(id: string, input: UpdateRecruitOpeningInput) {
    return this.saveSetting('position', () => this.prisma.recruitOpening.update({ where: { id }, data: { ...input, openSince: dateIn(input.openSince) } }));
  }

  // ---- Lists ----

  async list(q: ListCandidatesQuery) {
    const now = today();
    const and: Prisma.JobApplicationWhereInput[] = [];
    if (q.view === 'open') and.push({ stage: { notIn: [...RECRUIT_CLOSED] } });
    if (q.view === 'calling')
      and.push({
        OR: [
          { nextFollowUpOn: { lte: dayDate(now) }, stage: { notIn: [...RECRUIT_CLOSED, 'ON_HOLD'] } },
          // Not reached yet, and not tried today already.
          { nextFollowUpOn: null, stage: { in: [...RECRUIT_TO_CALL] }, calls: { none: { calledAt: { gte: istStart(now) } } } },
        ],
      });
    if (q.q) and.push(this.search(q.q));
    const where: Prisma.JobApplicationWhereInput = {
      AND: and,
      stage: q.stage,
      openingId: q.openingId,
      sourceId: q.sourceId,
      ownerId: q.ownerId,
      opening: q.departmentId ? { departmentId: q.departmentId } : undefined,
      receivedOn: q.from || q.to ? { gte: q.from ? dayDate(q.from) : undefined, lte: q.to ? dayDate(q.to) : undefined } : undefined,
    };
    const [total, rows] = await Promise.all([
      this.prisma.jobApplication.count({ where }),
      this.prisma.jobApplication.findMany({
        where,
        orderBy: q.view === 'calling' ? [{ nextFollowUpOn: { sort: 'asc', nulls: 'last' } }, { receivedOn: 'asc' }, { id: 'asc' }] : [{ receivedOn: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip: (q.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: {
          candidate: { select: { name: true, phoneEnc: true, keyId: true } },
          opening: OPENING,
          source: { select: { name: true } },
          calls: { orderBy: { calledAt: 'desc' }, take: 1, select: { outcome: true, calledAt: true } },
          _count: { select: { calls: true } },
        },
      }),
    ]);
    const names = await this.directory.names(rows.map((r) => r.ownerId));
    const items = await Promise.all(
      rows.map(async (r) =>
        present(
          RecruitRowDto,
          {
            id: r.id,
            candidateId: r.candidateId,
            name: r.candidate.name,
            phone: r.candidate.phoneEnc ? await this.crypto.decrypt({ ciphertext: r.candidate.phoneEnc, keyId: r.candidate.keyId }) : null,
            position: r.opening.title,
            department: r.opening.department.name,
            source: r.source.name,
            receivedOn: ymd(r.receivedOn),
            stage: r.stage,
            callCount: r._count.calls,
            lastOutcome: r.calls[0]?.outcome ?? null,
            lastContactedAt: r.calls[0]?.calledAt.toISOString() ?? null,
            nextFollowUpOn: day(r.nextFollowUpOn),
            ownerId: r.ownerId,
            ownerName: r.ownerId ? (names.get(r.ownerId) ?? null) : null,
          },
          { entityId: r.id },
        ),
      ),
    );
    return present(RecruitListDto, { total, page: q.page, pageSize: PAGE_SIZE, items });
  }

  /** By name, whole mobile number, its last 4 digits, or email. */
  private search(q: string): Prisma.JobApplicationWhereInput {
    const or: Prisma.CandidateWhereInput[] = [{ name: { contains: q, mode: 'insensitive' } }];
    const mobile = readMobile(q);
    if (mobile) or.push({ phoneHash: this.phoneHash(mobile) });
    else if (/^\d{4}$/.test(q)) or.push({ phoneLast4: q });
    if (q.includes('@')) or.push({ emailHash: this.crypto.hash('email', q) });
    return { candidate: { OR: or } };
  }

  async detail(id: string) {
    const c = await this.prisma.candidate.findUnique({
      where: { id },
      include: { files: { orderBy: { at: 'desc' } }, applications: { include: APP_INCLUDE, orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }] } },
    });
    if (!c) throw Errors.notFound('Candidate');
    const names = await this.directory.names(c.applications.flatMap((a) => [a.ownerId, ...a.calls.map((x) => x.byId), ...a.events.map((x) => x.byId)]));
    const by = (u: string | null) => (u ? (names.get(u) ?? null) : null);
    const [phone, email] = await Promise.all([c.phoneEnc, c.emailEnc].map((x) => (x ? this.crypto.decrypt({ ciphertext: x, keyId: c.keyId }) : null)));
    return present(
      CandidateDto,
      {
        id: c.id,
        name: c.name,
        phone: phone ?? null,
        email: email ?? null,
        location: c.location,
        currentCtc: money(c.currentCtc),
        expectedCtc: money(c.expectedCtc),
        noticePeriod: c.noticePeriod,
        createdAt: c.createdAt.toISOString(),
        files: c.files.map((f) => ({ id: f.id, name: f.name, size: f.size, at: f.at.toISOString() })),
        applications: c.applications.map((a) =>
          present(
            ApplicationDto,
            {
              id: a.id,
              openingId: a.openingId,
              position: a.opening.title,
              department: a.opening.department.name,
              openSince: day(a.opening.openSince),
              sourceId: a.sourceId,
              source: a.source.name,
              consultancy: a.source.kind === 'CONSULTANCY' ? a.source.name : null,
              receivedOn: ymd(a.receivedOn),
              stage: a.stage,
              stageReason: a.stageReason,
              ownerId: a.ownerId,
              ownerName: by(a.ownerId),
              nextFollowUpOn: day(a.nextFollowUpOn),
              taskGivenOn: day(a.taskGivenOn),
              taskDueOn: day(a.taskDueOn),
              taskSubmittedOn: day(a.taskSubmittedOn),
              taskFeedback: a.taskFeedback,
              decision: a.decision,
              decisionTakenOn: day(a.decisionTakenOn),
              decisionConveyedOn: day(a.decisionConveyedOn),
              candidateConfirmed: a.candidateConfirmed,
              offerGivenOn: day(a.offerGivenOn),
              ctcOffered: money(a.ctcOffered),
              currency: a.currency,
              negotiation: a.negotiation,
              offerConfirmedOn: day(a.offerConfirmedOn),
              joiningOn: day(a.joiningOn),
              agencyCharges: money(a.agencyCharges),
              calls: a.calls.map((x) =>
                present(RecruitCallDto, {
                  id: x.id,
                  calledAt: x.calledAt.toISOString(),
                  outcome: x.outcome,
                  interest: x.interest,
                  notes: x.notes,
                  expectedCtc: money(x.expectedCtc),
                  noticePeriod: x.noticePeriod,
                  nextFollowUpOn: day(x.nextFollowUpOn),
                  byName: by(x.byId),
                }),
              ),
              interviews: a.interviews.map((i) => presentInterview({ ...i, application: { candidateId: c.id, candidate: { name: c.name }, opening: a.opening } })),
              events: a.events.map((e) => present(RecruitEventDto, { id: e.id, at: e.at.toISOString(), text: e.text, byName: by(e.byId) })),
            },
            { entityId: a.id },
          ),
        ),
      },
      { entityId: c.id },
    );
  }

  /** People who share a name but have different numbers: maybe one person with two phones. */
  async possibleDuplicates() {
    const groups = await this.prisma.$queryRaw<Array<{ key: string }>>`
      SELECT lower(trim("name")) AS key FROM "Candidate" GROUP BY 1 HAVING count(*) > 1 ORDER BY max("createdAt") DESC LIMIT 50`;
    if (!groups.length) return [];
    const rows = await this.prisma.$queryRaw<Array<{ id: string; key: string }>>`
      SELECT "id", lower(trim("name")) AS key FROM "Candidate" WHERE lower(trim("name")) IN (${Prisma.join(groups.map((g) => g.key))})`;
    const people = await this.prisma.candidate.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      select: { id: true, name: true, phoneLast4: true, createdAt: true, applications: { orderBy: { receivedOn: 'desc' }, take: 1, select: { stage: true, opening: { select: { title: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
    const byId = new Map(people.map((p) => [p.id, p]));
    return groups.map((g) => {
      const same = rows.filter((r) => r.key === g.key).flatMap((r) => byId.get(r.id) ?? []);
      return present(PossibleDuplicateDto, {
        name: same[0]?.name ?? '',
        people: same.map((p) => ({ candidateId: p.id, phoneLast4: p.phoneLast4, position: p.applications[0]?.opening.title ?? null, stage: p.applications[0]?.stage ?? null, addedOn: todayIn(DEFAULT_TIMEZONE, p.createdAt) })),
      });
    });
  }

  // ---- Adding people ----

  private phoneHash(mobile: string) {
    return this.crypto.hash('phone', mobile, '91');
  }

  /** Every sealed column of one row uses the same key id. */
  private async sealed(phone: string | null | undefined, email: string | null | undefined) {
    const p = phone ? await this.crypto.encrypt(phone, 'pii') : null;
    const e = email ? await this.crypto.encrypt(email, 'pii') : null;
    return {
      ...(p ? { phoneEnc: p.ciphertext, phoneHash: this.phoneHash(phone!), phoneLast4: phone!.slice(-4) } : {}),
      ...(e ? { emailEnc: e.ciphertext, emailHash: this.crypto.hash('email', email!) } : email === null ? { emailEnc: null, emailHash: null } : {}),
    };
  }

  private async existing(mobile: string): Promise<ExistingCandidate | null> {
    const c = await this.prisma.candidate.findUnique({
      where: { phoneHash: this.phoneHash(mobile) },
      select: {
        id: true,
        name: true,
        applications: { orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }], select: { stage: true, opening: { select: { title: true } }, source: { select: { name: true } }, calls: { orderBy: { calledAt: 'desc' }, take: 1, select: { calledAt: true } } } },
      },
    });
    if (!c) return null;
    const a = c.applications[0];
    const called = c.applications.flatMap((x) => x.calls.map((y) => y.calledAt.toISOString())).sort();
    return { candidateId: c.id, name: c.name, position: a?.opening.title ?? null, source: a?.source.name ?? null, lastContactedAt: called.at(-1) ?? null, stage: a?.stage ?? null };
  }

  /** The position and source must be ones in Settings, and the owner someone in HR. */
  private async checkRefs(i: { openingId?: string; sourceId?: string; ownerId?: string | null }) {
    const [opening, source, owner] = await Promise.all([
      i.openingId ? this.prisma.recruitOpening.count({ where: { id: i.openingId } }) : 1,
      i.sourceId ? this.prisma.recruitSource.count({ where: { id: i.sourceId } }) : 1,
      i.ownerId ? this.prisma.user.count({ where: { id: i.ownerId, active: true, roles: { hasSome: ['HR', 'ADMIN'] } } }) : 1,
    ]);
    if (!opening) throw Errors.validation('openingId: not a position in Settings');
    if (!source) throw Errors.validation('sourceId: not a source in Settings');
    if (!owner) throw Errors.validation('ownerId: must be someone in HR');
  }

  private receivedDay(s: string | undefined) {
    const d = s ?? today();
    if (d > today()) throw Errors.validation('receivedOn: the date is in the future');
    return dayDate(d);
  }

  private async addApplicationTx(tx: Tx, v: AuthedViewer, candidateId: string, i: AddApplicationInput) {
    const receivedOn = this.receivedDay(i.receivedOn);
    const a = await tx.jobApplication.create({
      data: { candidateId, openingId: i.openingId, sourceId: i.sourceId, receivedOn, ownerId: i.ownerId === undefined ? v.userId : i.ownerId, createdById: v.userId },
    });
    await tx.recruitEvent.create({ data: { applicationId: a.id, text: 'Resume received', toStage: 'RESUME_RECEIVED', byId: v.userId } });
    await this.countIntake(tx, receivedOn, i.sourceId, i.openingId, 1, 0);
  }

  private countIntake(tx: Tx, date: Date, sourceId: string, openingId: string, count: number, duplicates: number) {
    return tx.resumeIntake.upsert({
      where: { date_sourceId_openingId: { date, sourceId, openingId } },
      create: { date, sourceId, openingId, count, duplicates },
      update: { count: { increment: count }, duplicates: { increment: duplicates } },
    });
  }

  /** Never a second row for the same mobile number: the existing person comes back instead. */
  async addCandidate(v: AuthedViewer, input: AddCandidateInput) {
    const mobile = readMobile(input.phone)!;
    const answer = (created: boolean, candidateId: string, existing: ExistingCandidate | null) => present(CandidateAddedDto, { created, candidateId, existing });
    const known = await this.existing(mobile);
    if (known) return answer(false, known.candidateId, known);
    await this.checkRefs(input);
    const sealed = await this.sealed(mobile, input.email ?? undefined);
    try {
      const id = await this.prisma.$transaction(async (tx) => {
        const c = await tx.candidate.create({
          data: {
            ...sealed,
            keyId: this.crypto.keyIdFor('pii'),
            name: input.name,
            location: input.location || null,
            currentCtc: input.currentCtc ?? null,
            expectedCtc: input.expectedCtc ?? null,
            noticePeriod: input.noticePeriod || null,
            createdById: v.userId,
          },
        });
        await this.addApplicationTx(tx, v, c.id, input);
        return c.id;
      });
      return answer(true, id, null);
    } catch (e) {
      // Two people added the same number at the same moment.
      const other = isUnique(e) ? await this.existing(mobile) : null;
      if (other) return answer(false, other.candidateId, other);
      throw e;
    }
  }

  async addApplication(v: AuthedViewer, candidateId: string, input: AddApplicationInput) {
    if (!(await this.prisma.candidate.count({ where: { id: candidateId } }))) throw Errors.notFound('Candidate');
    await this.checkRefs(input);
    try {
      await this.prisma.$transaction((tx) => this.addApplicationTx(tx, v, candidateId, input));
    } catch (e) {
      if (isUnique(e)) throw Errors.conflict('This candidate already has an application for this position');
      throw e;
    }
    return this.detail(candidateId);
  }

  async updateCandidate(v: AuthedViewer, id: string, input: UpdateCandidateInput) {
    const before = await this.prisma.candidate.findUnique({ where: { id }, select: { keyId: true, applications: { select: { id: true } } } });
    if (!before) throw Errors.notFound('Candidate');
    const { phone, email, ...rest } = input;
    const sealed = await this.sealed(phone ? readMobile(phone) : undefined, email);
    try {
      await this.prisma.$transaction([
        this.prisma.candidate.update({ where: { id }, data: { ...rest, ...sealed } }),
        this.prisma.recruitEvent.createMany({ data: before.applications.map((a) => ({ applicationId: a.id, text: phone ? 'Details changed, with a new mobile number' : 'Details changed', byId: v.userId })) }),
      ]);
    } catch (e) {
      if (isUnique(e)) throw Errors.conflict(EXISTS);
      throw e;
    }
    return this.detail(id);
  }

  async addFile(v: AuthedViewer, candidateId: string, file: IncomingFile | undefined) {
    if (!file) throw Errors.validation('file: required');
    if (!(await this.prisma.candidate.count({ where: { id: candidateId } }))) throw Errors.notFound('Candidate');
    const ext = extname(file.originalname).toLowerCase();
    const mime = FILE_TYPES[ext];
    if (!mime) throw Errors.validation('file: use a PDF, Word, JPG or PNG file');
    const key = `candidates/${candidateId}/${randomUUID()}${ext}`;
    await this.storage.put(key, file.buffer, mime);
    await this.prisma.candidateFile.create({ data: { candidateId, key, mime, name: file.originalname.slice(0, 200), size: file.size, byId: v.userId } });
    return this.detail(candidateId);
  }

  async file(v: AuthedViewer, id: string) {
    const f = await this.prisma.candidateFile.findUnique({ where: { id } });
    if (!f) throw Errors.notFound('File');
    await this.audit.record(v.userId, 'EXPORT', 'CandidateFile', id, { candidateId: f.candidateId });
    return { name: f.name, download: await this.storage.download(f.key, f.name) };
  }

  // ---- Working on an application ----

  private async app(tx: Tx, id: string) {
    // Locked, so two people saving at once each see the other's stage.
    await tx.$queryRaw`SELECT "id" FROM "JobApplication" WHERE "id" = ${id} FOR UPDATE`;
    const a = await tx.jobApplication.findUnique({ where: { id } });
    if (!a) throw Errors.notFound('Application');
    return a;
  }

  /** Writes the timeline line, and the new stage when it changed. */
  private async log(tx: Tx, v: AuthedViewer, a: { id: string; stage: RecruitStage }, text: string | null, to: RecruitStage, reason?: string | null) {
    const at = new Date();
    if (text) await tx.recruitEvent.create({ data: { applicationId: a.id, text, byId: v.userId, at } });
    if (to === a.stage) return;
    await tx.jobApplication.update({ where: { id: a.id }, data: { stage: to, stageAt: at, stageReason: reason ?? null } });
    await tx.recruitEvent.create({
      data: { applicationId: a.id, text: `${RECRUIT_STAGE_LABELS[a.stage]} to ${RECRUIT_STAGE_LABELS[to]}${reason ? `: ${reason}` : ''}`, toStage: to, byId: v.userId, at: new Date(at.getTime() + 1) },
    });
  }

  async setStage(v: AuthedViewer, id: string, input: SetStageInput) {
    const candidateId = await this.prisma.$transaction(async (tx) => {
      const a = await this.app(tx, id);
      await this.setStageTx(tx, v, a, input.stage, input.reason);
      return a.candidateId;
    });
    return this.detail(candidateId);
  }

  /** Picking a stage by hand fills the date that goes with it, when it is still empty. */
  private async setStageTx(tx: Tx, v: AuthedViewer, a: Awaited<ReturnType<RecruitService['app']>>, stage: RecruitStage, reason?: string) {
    const now = dayDate(today());
    const dates: Prisma.JobApplicationUpdateInput =
      stage === 'TASK_ASSIGNED'
        ? { taskGivenOn: a.taskGivenOn ?? now }
        : stage === 'TASK_SUBMITTED'
          ? { taskSubmittedOn: a.taskSubmittedOn ?? now }
          : stage === 'OFFER_RELEASED'
            ? { offerGivenOn: a.offerGivenOn ?? now }
            : stage === 'OFFER_ACCEPTED'
              ? { offerConfirmedOn: a.offerConfirmedOn ?? now }
              : stage === 'JOINED'
                ? { joiningOn: a.joiningOn ?? now }
                : {};
    // Out of the running: no more follow-up calls.
    if (RECRUIT_CLOSED.includes(stage)) dates.nextFollowUpOn = null;
    if (Object.keys(dates).length) await tx.jobApplication.update({ where: { id: a.id }, data: dates });
    await this.log(tx, v, a, null, stage, reason);
  }

  async updateApplication(v: AuthedViewer, id: string, input: UpdateApplicationInput) {
    await this.checkRefs(input);
    const { reason, ...i } = input;
    let candidateId: string;
    try {
      candidateId = await this.prisma.$transaction(async (tx) => {
        const a = await this.app(tx, id);
        const { nextFollowUpOn, taskGivenOn, taskDueOn, taskSubmittedOn, decisionTakenOn, decisionConveyedOn, offerGivenOn, offerConfirmedOn, joiningOn, ...plain } = i;
        const decided = i.decision !== undefined && i.decision !== a.decision;
        await tx.jobApplication.update({
          where: { id },
          data: {
            ...plain,
            nextFollowUpOn: dateIn(nextFollowUpOn),
            taskGivenOn: dateIn(taskGivenOn),
            taskDueOn: dateIn(taskDueOn),
            taskSubmittedOn: dateIn(taskSubmittedOn),
            decisionTakenOn: decisionTakenOn === undefined && decided && i.decision && !a.decisionTakenOn ? dayDate(today()) : dateIn(decisionTakenOn),
            decisionConveyedOn: dateIn(decisionConveyedOn),
            offerGivenOn: dateIn(offerGivenOn),
            offerConfirmedOn: dateIn(offerConfirmedOn),
            joiningOn: dateIn(joiningOn),
          },
        });
        // Each thing filled in for the first time moves the stage along.
        let to: RecruitStage = a.stage;
        const move = (when: unknown, stage: RecruitStage) => {
          if (when) to = advanceStage(to, stage);
        };
        move(i.taskGivenOn && !a.taskGivenOn, 'TASK_ASSIGNED');
        move(i.taskSubmittedOn && !a.taskSubmittedOn, 'TASK_SUBMITTED');
        move(i.taskFeedback && !a.taskFeedback, 'TASK_EVALUATION');
        move(decided && i.decision === 'SELECTED', 'SELECTED');
        move(i.offerGivenOn && !a.offerGivenOn, 'OFFER_RELEASED');
        move(i.negotiation && !a.negotiation, 'NEGOTIATION');
        move(i.offerConfirmedOn && !a.offerConfirmedOn, 'OFFER_ACCEPTED');
        move(i.joiningOn && !a.joiningOn && (a.offerConfirmedOn || i.offerConfirmedOn), 'JOINING_SCHEDULED');
        move(decided && i.decision === 'REJECTED', 'REJECTED');
        const fields = Object.keys(i).map((k) => FIELD_WORDS[k as keyof typeof FIELD_WORDS]);
        await this.log(tx, v, a, `Changed ${[...new Set(fields)].join(', ')}`, to, to === 'REJECTED' ? reason : null);
        return a.candidateId;
      });
    } catch (e) {
      if (isUnique(e)) throw Errors.conflict('This candidate already has an application for this position');
      throw e;
    }
    return this.detail(candidateId);
  }

  /** Calls are only ever added. Logging one settles the follow-up that was due. */
  async logCall(v: AuthedViewer, id: string, input: LogCallInput) {
    const at = input.calledAt ? new Date(input.calledAt) : new Date();
    if (at.getTime() > Date.now() + 5 * 60_000) throw Errors.validation('calledAt: the call is in the future');
    const candidateId = await this.prisma.$transaction(async (tx) => {
      const a = await this.app(tx, id);
      const next = dateIn(input.nextFollowUpOn) ?? null;
      await tx.recruitCall.create({
        data: {
          applicationId: id,
          calledAt: at,
          outcome: input.outcome,
          interest: input.interest ?? null,
          notes: input.notes || null,
          expectedCtc: input.expectedCtc ?? null,
          noticePeriod: input.noticePeriod || null,
          nextFollowUpOn: next,
          byId: v.userId,
        },
      });
      const to = input.stage ?? stageAfterCall(a.stage, input.outcome);
      await tx.jobApplication.update({ where: { id }, data: { nextFollowUpOn: RECRUIT_CLOSED.includes(to) ? null : next, ownerId: a.ownerId ?? v.userId } });
      if (input.expectedCtc || input.noticePeriod)
        await tx.candidate.update({ where: { id: a.candidateId }, data: { expectedCtc: input.expectedCtc ?? undefined, noticePeriod: input.noticePeriod || undefined } });
      await this.log(tx, v, a, `Call: ${CALL_OUTCOME_LABELS[input.outcome]}`, to, input.reason ?? (to === 'WITHDRAWN' && input.outcome === 'NOT_INTERESTED' ? 'Not interested' : null));
      return a.candidateId;
    });
    return this.detail(candidateId);
  }

  // ---- Interviews ----

  async interviews(q: ListInterviewsQuery) {
    const from = q.from ?? today();
    const to = q.to ?? ymd(addDays(dayDate(from), 30));
    const rows = await this.prisma.recruitInterview.findMany({
      where: { round: q.round, at: { gte: istStart(from), lt: istStart(ymd(addDays(dayDate(to), 1))) } },
      include: INTERVIEW_INCLUDE,
      orderBy: { at: 'asc' },
      take: 500,
    });
    return rows.map(presentInterview);
  }

  async schedule(v: AuthedViewer, id: string, input: ScheduleInterviewInput) {
    let podDates: string[] = [];
    const candidateId = await this.prisma.$transaction(async (tx) => {
      const a = await this.app(tx, id);
      if (RECRUIT_CLOSED.includes(a.stage)) throw Errors.invalidState(`This application is ${RECRUIT_STAGE_LABELS[a.stage].toLowerCase()}. Change the stage first.`);
      const at = new Date(input.at);
      const created = await tx.recruitInterview.create({
        data: { applicationId: id, round: input.round, at, durationMinutes: input.durationMinutes, interviewer: input.interviewer, mode: input.mode, createdById: v.userId },
      });
      // Pods (PRD 9): book the pod in the same transaction, so a taken pod schedules nothing.
      if (input.podSpaceId) podDates = await this.pods.syncInterview(tx, v, created.id, { spaceId: input.podSpaceId, startsAt: at, endsAt: new Date(at.getTime() + input.durationMinutes * 60_000) });
      const to = stageAfterInterview(a.stage, { round: input.round, status: 'SCHEDULED', result: null });
      await this.log(tx, v, a, `${INTERVIEW_ROUND_LABELS[input.round]} scheduled with ${input.interviewer}`, to);
      return a.candidateId;
    });
    await this.pods.changed(podDates);
    return this.detail(candidateId);
  }

  async updateInterview(v: AuthedViewer, id: string, input: UpdateInterviewInput) {
    const found = await this.prisma.recruitInterview.findUnique({ where: { id }, select: { applicationId: true } });
    if (!found) throw Errors.notFound('Interview');
    let podDates: string[] = [];
    const candidateId = await this.prisma.$transaction(async (tx) => {
      const a = await this.app(tx, found.applicationId);
      const before = await tx.recruitInterview.findUniqueOrThrow({ where: { id } });
      const at = input.at ? new Date(input.at) : before.at;
      const moved = at.getTime() !== before.at.getTime();
      // A result means it took place; a new time means it was rescheduled.
      const status = input.status ?? (input.result ? 'COMPLETED' : moved ? 'RESCHEDULED' : before.status);
      const result = (input.result === undefined ? before.result : input.result) as InterviewResult | null;
      if (result && status !== 'COMPLETED') throw Errors.validation('result: only a completed interview has a result');
      const { at: _at, status: _status, podSpaceId, ...rest } = input;
      await tx.recruitInterview.update({ where: { id }, data: { ...rest, at, status, ...(input.result === 'SHORTLISTED' ? { rejectionReason: null } : {}) } });
      // Pods (PRD 9): the pod follows the interview. Cancelled, or no longer in the office, gives it back;
      // a new time or length moves it, and a taken pod refuses the whole change.
      const pod = await tx.podBooking.findFirst({ where: { interviewId: id, cancelledAt: null }, select: { spaceId: true } });
      const mode = input.mode ?? before.mode;
      const minutes = input.durationMinutes ?? before.durationMinutes;
      if (podSpaceId && mode !== 'IN_OFFICE') throw Errors.validation('podSpaceId: a pod is only for in-office interviews');
      const spaceId = status === 'CANCELLED' || mode !== 'IN_OFFICE' ? null : podSpaceId === undefined ? (pod?.spaceId ?? null) : podSpaceId;
      // A finished interview keeps its pod as a record unless it moves or the pod is changed.
      if (pod || spaceId) podDates = await this.pods.syncInterview(tx, v, id, { spaceId, startsAt: at, endsAt: new Date(at.getTime() + minutes * 60_000) });
      const round = INTERVIEW_ROUND_LABELS[before.round];
      const text =
        input.result && input.result !== before.result
          ? `${round}: ${INTERVIEW_RESULT_LABELS[input.result]}`
          : status !== before.status
            ? `${round}: ${INTERVIEW_STATUS_LABELS[status]}`
            : moved
              ? `${round} moved to another time`
              : `${round} updated`;
      const changed = status !== before.status || result !== before.result;
      await this.log(tx, v, a, text, changed ? stageAfterInterview(a.stage, { round: before.round, status, result }) : a.stage, result === 'SHORTLISTED' ? null : input.rejectionReason);
      return a.candidateId;
    });
    await this.pods.changed(podDates);
    return this.detail(candidateId);
  }

  // ---- Reminders ----

  async reminders() {
    const rows = await recruitReminders(this.prisma, new Date());
    const names = await this.directory.names(rows.map((r) => r.ownerId));
    return rows.map(({ ownerId, ...r }) => present(RecruitReminderDto, { ...r, ownerName: ownerId ? (names.get(ownerId) ?? null) : null }));
  }

  async actOnReminder(v: AuthedViewer, i: ReminderActionInput) {
    const until = dateIn(i.until) ?? null;
    if (until && ymd(until) < today()) throw Errors.validation('until: pick today or a later day');
    await this.prisma.$transaction(async (tx) => {
      await this.app(tx, i.applicationId);
      // A follow-up is a date on the application itself, so the calling list agrees with it.
      if (i.kind === 'FOLLOW_UP') await tx.jobApplication.update({ where: { id: i.applicationId }, data: { nextFollowUpOn: until } });
      else {
        const key = { applicationId: i.applicationId, kind: i.kind, anchor: i.anchor };
        await tx.recruitReminder.upsert({ where: { applicationId_kind_anchor: key }, create: { ...key, until, byId: v.userId }, update: { until, byId: v.userId, at: new Date() } });
      }
    });
    return this.reminders();
  }

  // ---- CV volume and import ----

  /** Resumes that came in but were not added one by one (a job board's daily count). */
  async addIntake(i: RecruitIntakeInput) {
    await this.checkRefs(i);
    await this.countIntake(this.prisma, this.receivedDay(i.date), i.sourceId, i.openingId, i.count, 0);
    return this.settings();
  }

  /** Reads the file and says what would happen; with `save`, adds only the new people. */
  async import(v: AuthedViewer, file: IncomingFile | undefined, input: RecruitImportInput, save: boolean) {
    if (!file) throw Errors.validation('file: required');
    await this.checkRefs({ openingId: input.openingId ?? undefined, sourceId: input.sourceId ?? undefined });
    let read: Awaited<ReturnType<typeof readImportFile>>;
    try {
      read = await readImportFile(file.buffer);
    } catch (e) {
      if (e instanceof ImportFileError) throw Errors.validation(e.message);
      throw e;
    }
    const mapping = input.mapping ?? guessMapping(read.headers, read.rows);
    if (save && (mapping.name === undefined || mapping.phone === undefined)) throw Errors.validation('Pick the columns for name and mobile number');
    const now = today();
    const rows = read.rows.map((r) => readRow(r, mapping, now));

    const [openings, sources] = await Promise.all([
      this.prisma.recruitOpening.findMany({ select: { id: true, title: true, status: true }, orderBy: { status: 'desc' } }),
      this.prisma.recruitSource.findMany({ select: { id: true, name: true, aliases: true } }),
    ]);
    const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    // Open positions come last, so they win over a closed one with the same title.
    const openingBy = new Map(openings.map((o) => [norm(o.title), o.id]));
    const sourceBy = new Map(sources.flatMap((s) => [s.name, ...s.aliases].map((n) => [norm(n), s.id] as const)));

    const hashes = new Map(rows.filter((r) => !r.problem && r.phone).map((r) => [r.row, this.phoneHash(r.phone!)]));
    const known = new Set(
      (await this.prisma.candidate.findMany({ where: { phoneHash: { in: [...new Set(hashes.values())] } }, select: { phoneHash: true } })).map((c) => c.phoneHash!),
    );
    const problems: RecruitImportView['problems'] = [];
    const fresh: Array<ImportRow & { hash: string; openingId: string; sourceId: string }> = [];
    const again: Array<{ date: string; openingId: string; sourceId: string }> = [];
    const seen = new Map<string, number>();
    for (const r of rows) {
      const bad = (why: string, kind: 'DUPLICATE' | 'INVALID' = 'INVALID') => problems.push({ row: r.row, name: r.name, kind, why });
      if (r.problem) {
        bad(r.problem);
        continue;
      }
      const openingId = openingBy.get(norm(r.position)) ?? input.openingId;
      const sourceId = sourceBy.get(norm(r.source)) ?? input.sourceId;
      if (!openingId) {
        bad(r.position ? `Position "${r.position}" is not in Settings` : 'No position');
        continue;
      }
      if (!sourceId) {
        bad(r.source ? `Source "${r.source}" is not in Settings` : 'No source');
        continue;
      }
      const hash = hashes.get(r.row)!;
      const first = seen.get(hash);
      if (known.has(hash) || first !== undefined) {
        bad(first === undefined ? EXISTS : `Same mobile number as row ${first}`, 'DUPLICATE');
        again.push({ date: r.receivedOn!, openingId, sourceId });
        continue;
      }
      seen.set(hash, r.row);
      fresh.push({ ...r, hash, openingId, sourceId });
    }

    if (save) {
      // Nothing new also means the same file twice does not count its resumes twice.
      if (!fresh.length) throw Errors.invalidState('There is nobody new in this file');
      await this.saveImport(v, fresh, again);
    }
    return present(RecruitImportDto, {
      headers: read.headers,
      mapping,
      rows: rows.length,
      fresh: fresh.length,
      duplicates: again.length,
      invalid: problems.length - again.length,
      problems,
      imported: save,
    });
  }

  private async saveImport(v: AuthedViewer, fresh: Array<ImportRow & { openingId: string; sourceId: string }>, again: Array<{ date: string; openingId: string; sourceId: string }>) {
    const keyId = this.crypto.keyIdFor('pii');
    const candidates: Prisma.CandidateCreateManyInput[] = [];
    const applications: Prisma.JobApplicationCreateManyInput[] = [];
    const events: Prisma.RecruitEventCreateManyInput[] = [];
    const intake = new Map<string, { date: string; sourceId: string; openingId: string; count: number; duplicates: number }>();
    const tally = (date: string, sourceId: string, openingId: string, duplicate: boolean) => {
      const key = `${date}|${sourceId}|${openingId}`;
      const t = intake.get(key) ?? { date, sourceId, openingId, count: 0, duplicates: 0 };
      t.count++;
      if (duplicate) t.duplicates++;
      intake.set(key, t);
    };
    for (const r of fresh) {
      const candidateId = randomUUID();
      const applicationId = randomUUID();
      candidates.push({
        id: candidateId,
        name: r.name,
        ...(await this.sealed(r.phone, r.email ?? undefined)),
        keyId,
        location: r.location,
        currentCtc: r.currentCtc,
        expectedCtc: r.expectedCtc,
        noticePeriod: r.noticePeriod,
        createdById: v.userId,
      });
      applications.push({ id: applicationId, candidateId, openingId: r.openingId, sourceId: r.sourceId, receivedOn: dayDate(r.receivedOn!), createdById: v.userId });
      events.push({ applicationId, text: 'Resume received, from an imported file', toStage: 'RESUME_RECEIVED', byId: v.userId });
      if (r.notes) events.push({ applicationId, text: `Note from the file: ${r.notes}`, byId: v.userId });
      tally(r.receivedOn!, r.sourceId, r.openingId, false);
    }
    for (const d of again) tally(d.date, d.sourceId, d.openingId, true);
    try {
      await this.prisma.$transaction(
        async (tx) => {
          await tx.candidate.createMany({ data: candidates });
          await tx.jobApplication.createMany({ data: applications });
          await tx.recruitEvent.createMany({ data: events });
          for (const t of intake.values()) await this.countIntake(tx, dayDate(t.date), t.sourceId, t.openingId, t.count, t.duplicates);
          await this.audit.record(v.userId, 'CANDIDATE_IMPORT', 'Candidate', 'import', { added: fresh.length, duplicates: again.length }, tx);
        },
        { timeout: 60_000 },
      );
    } catch (e) {
      if (isUnique(e)) throw Errors.conflict('Someone added one of these candidates just now. Check the file again.');
      throw e;
    }
  }
}

const FIELD_WORDS: Record<keyof Omit<UpdateApplicationInput, 'reason'>, string> = {
  openingId: 'the position',
  sourceId: 'the source',
  ownerId: 'who looks after it',
  nextFollowUpOn: 'the follow-up date',
  taskGivenOn: 'the task',
  taskDueOn: 'the task',
  taskSubmittedOn: 'the task',
  taskFeedback: 'the task feedback',
  decision: 'the decision',
  decisionTakenOn: 'the decision',
  decisionConveyedOn: 'the decision',
  candidateConfirmed: 'the candidate confirmation',
  offerGivenOn: 'the offer',
  ctcOffered: 'the offer',
  negotiation: 'the negotiation',
  offerConfirmedOn: 'the offer',
  joiningOn: 'the joining date',
  agencyCharges: 'the agency charges',
};
