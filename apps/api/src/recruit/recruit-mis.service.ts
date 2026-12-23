// Recruitment MIS and dashboard numbers (PRD 8), always worked out from the database.
// - Resumes come from the CV volume (ResumeIntake); people from Candidate. The two are never mixed.
// - Calls count by call date, interviews by interview date and only from interview rows, tasks and
//   offers by their own dates, stages by the day they were reached.
// - The tables per source, position and consultancy follow the candidates received in the period: how
//   far those people have got by now.
import { Injectable } from '@nestjs/common';
import { Prisma } from '@opshub/db';
import { present } from '@opshub/policy';
import {
  addDays,
  CALL_REACHED,
  dayDate,
  INTERVIEW_ROUND_LABELS,
  RECRUIT_REJECTED,
  RECRUIT_STAGE_LABELS,
  RECRUIT_STAGES,
  RECRUIT_TO_CALL,
  RECRUIT_TOTAL_LABELS,
  RECRUIT_TOTALS,
  ymd,
  type RecruitCount,
  type RecruitFunnelRow,
  type RecruitMisQuery,
  type RecruitMisView,
  type RecruitStage,
} from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { buildReportXlsx, ReportSheet } from '../worklog/report-xlsx';
import { RecruitMisDto } from './recruit.dto';
import { istStart } from './recruit.service';

const CONTACTED_ON: ReadonlySet<RecruitStage> = new Set(RECRUIT_STAGES.slice(RECRUIT_STAGES.indexOf('CONTACTED'), RECRUIT_STAGES.indexOf('JOINED') + 1));
const SHORTLISTED_ON: ReadonlySet<RecruitStage> = new Set([...CONTACTED_ON].filter((s) => !['CONTACTED', 'HR_SCHEDULED', 'HR_COMPLETED', 'HR_REJECTED'].includes(s)));
const OFFERED: ReadonlySet<RecruitStage> = new Set(['OFFER_RELEASED', 'NEGOTIATION', 'OFFER_ACCEPTED', 'OFFER_DECLINED', 'JOINING_SCHEDULED', 'JOINED']);

function counts(rows: Iterable<[string, number]>, byLabel = false): RecruitCount[] {
  const m = new Map<string, number>();
  for (const [k, n] of rows) m.set(k, (m.get(k) ?? 0) + n);
  return [...m].map(([label, count]) => ({ label, count })).sort((a, b) => (byLabel ? a.label.localeCompare(b.label) : b.count - a.count || a.label.localeCompare(b.label)));
}

@Injectable()
export class RecruitMisService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async compute(q: RecruitMisQuery): Promise<RecruitMisView> {
    const days = q.from || q.to ? { gte: q.from ? dayDate(q.from) : undefined, lte: q.to ? dayDate(q.to) : undefined } : undefined;
    const times = q.from || q.to ? { gte: q.from ? istStart(q.from) : undefined, lt: q.to ? istStart(ymd(addDays(dayDate(q.to), 1))) : undefined } : undefined;
    const opening = q.departmentId ? { departmentId: q.departmentId } : undefined;
    const app: Prisma.JobApplicationWhereInput = { openingId: q.openingId, sourceId: q.sourceId, stage: q.stage, opening };
    const reached = (stage: RecruitStage[]) => this.prisma.recruitEvent.findMany({ where: { toStage: { in: stage }, at: times, application: app }, select: { applicationId: true, toStage: true } });
    const countApps = (where: Prisma.JobApplicationWhereInput) => this.prisma.jobApplication.count({ where: { AND: [app, where] } });

    const [apps, intake, calls, interviews, moves, tasksAssigned, tasksSubmitted, offers, offersAccepted, joinedRows, rejectedRows] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where: { ...app, receivedOn: days },
        select: {
          candidateId: true,
          stage: true,
          offerGivenOn: true,
          opening: { select: { title: true } },
          source: { select: { name: true, kind: true } },
          events: { where: { toStage: { not: null } }, select: { toStage: true } },
          _count: { select: { calls: { where: { outcome: { in: [...CALL_REACHED] } } } } },
        },
      }),
      this.prisma.resumeIntake.findMany({
        where: { date: days, openingId: q.openingId, sourceId: q.sourceId, opening },
        select: { date: true, count: true, duplicates: true, source: { select: { name: true } }, opening: { select: { title: true, department: { select: { name: true } } } } },
      }),
      this.prisma.recruitCall.findMany({ where: { calledAt: times, outcome: { not: 'NOT_CALLED' }, application: app }, select: { outcome: true, application: { select: { candidateId: true } } } }),
      this.prisma.recruitInterview.findMany({
        where: { at: times, application: app },
        select: { applicationId: true, round: true, status: true, result: true, interviewer: true, application: { select: { opening: { select: { title: true, department: { select: { name: true } } } } } } },
      }),
      reached(['HR_SHORTLISTED', 'TECH_SHORTLISTED']),
      countApps({ taskGivenOn: days ?? { not: null } }),
      countApps({ taskSubmittedOn: days ?? { not: null } }),
      countApps({ offerGivenOn: days ?? { not: null } }),
      countApps({ offerConfirmedOn: days ?? { not: null } }),
      this.prisma.jobApplication.findMany({ where: { AND: [app, { stage: 'JOINED', joiningOn: days }] }, select: { agencyCharges: true } }),
      this.prisma.jobApplication.findMany({ where: { AND: [app, { stage: { in: [...RECRUIT_REJECTED] }, stageAt: times }] }, select: { stageReason: true } }),
    ]);

    const live = interviews.filter((i) => i.status !== 'CANCELLED');
    const ofRound = (round: 'HR' | 'TECHNICAL') => live.filter((i) => i.round === round);
    /** Applications shortlisted in a round: by the interview result, or by picking the stage by hand. */
    const shortlisted = (round: 'HR' | 'TECHNICAL', stage: RecruitStage) =>
      new Set([...ofRound(round).filter((i) => i.result === 'SHORTLISTED').map((i) => i.applicationId), ...moves.filter((m) => m.toStage === stage).map((m) => m.applicationId)]).size;
    const spoke = calls.filter((c) => CALL_REACHED.includes(c.outcome));
    const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

    const funnel = (key: (a: (typeof apps)[number]) => string | null): RecruitFunnelRow[] => {
      const m = new Map<string, RecruitFunnelRow>();
      for (const a of apps) {
        const label = key(a);
        if (label === null) continue;
        const r = m.get(label) ?? { label, received: 0, contacted: 0, shortlisted: 0, offered: 0, joined: 0, rejected: 0 };
        const been = [a.stage, ...a.events.flatMap((e) => e.toStage ?? [])];
        r.received++;
        if (a._count.calls || been.some((s) => CONTACTED_ON.has(s))) r.contacted++;
        if (been.some((s) => SHORTLISTED_ON.has(s))) r.shortlisted++;
        if (a.offerGivenOn || been.some((s) => OFFERED.has(s))) r.offered++;
        if (a.stage === 'JOINED') r.joined++;
        if (RECRUIT_REJECTED.includes(a.stage)) r.rejected++;
        m.set(label, r);
      }
      return [...m.values()].sort((a, b) => b.received - a.received || a.label.localeCompare(b.label));
    };

    return {
      totals: {
        resumes: sum(intake.map((i) => i.count)),
        duplicates: sum(intake.map((i) => i.duplicates)),
        candidates: new Set(apps.map((a) => a.candidateId)).size,
        contacted: new Set(spoke.map((c) => c.application.candidateId)).size,
        callsPending: apps.filter((a) => RECRUIT_TO_CALL.includes(a.stage)).length,
        callsReached: spoke.length,
        callsMissed: calls.length - spoke.length,
        hrScheduled: ofRound('HR').length,
        hrCompleted: ofRound('HR').filter((i) => i.status === 'COMPLETED').length,
        hrShortlisted: shortlisted('HR', 'HR_SHORTLISTED'),
        techScheduled: ofRound('TECHNICAL').length,
        techShortlisted: shortlisted('TECHNICAL', 'TECH_SHORTLISTED'),
        tasksAssigned,
        tasksSubmitted,
        offers,
        offersAccepted,
        joined: joinedRows.length,
        rejected: rejectedRows.length,
      },
      agencyCharges: joinedRows.reduce((t, r) => t.plus(r.agencyCharges ?? 0), new Prisma.Decimal(0)).toFixed(2),
      currency: 'INR',
      byStage: RECRUIT_STAGES.map((stage) => ({ stage, count: apps.filter((a) => a.stage === stage).length })),
      bySource: funnel((a) => a.source.name),
      byPosition: funnel((a) => a.opening.title),
      byConsultancy: funnel((a) => (a.source.kind === 'CONSULTANCY' ? a.source.name : null)),
      rejectionReasons: counts(rejectedRows.map((r) => [r.stageReason ?? 'No reason given', 1])),
      interviewsByRound: counts(live.map((i) => [INTERVIEW_ROUND_LABELS[i.round], 1])),
      interviewsByInterviewer: counts(live.map((i) => [i.interviewer, 1])),
      interviewsByPosition: counts(live.map((i) => [i.application.opening.title, 1])),
      interviewsByDepartment: counts(live.map((i) => [i.application.opening.department.name, 1])),
      resumesByDay: counts(intake.map((i) => [ymd(i.date), i.count]), true),
      resumesByMonth: counts(intake.map((i) => [ymd(i.date).slice(0, 7), i.count]), true),
      resumesBySource: counts(intake.map((i) => [i.source.name, i.count])),
      resumesByPosition: counts(intake.map((i) => [i.opening.title, i.count])),
      resumesByDepartment: counts(intake.map((i) => [i.opening.department.name, i.count])),
    };
  }

  async mis(q: RecruitMisQuery) {
    return present(RecruitMisDto, { ...(await this.compute(q)) });
  }

  async export(v: AuthedViewer, q: RecruitMisQuery): Promise<Uint8Array> {
    const m = await this.compute(q);
    await this.audit.record(v.userId, 'EXPORT', 'RecruitMis', 'mis', { from: q.from ?? null, to: q.to ?? null });
    const none = 'Nothing in this period';
    const period = `${q.from ?? 'Start'} to ${q.to ?? 'today'}`;
    const funnelCols = ['Received', 'Contacted', 'Shortlisted', 'Offered', 'Joined', 'Rejected'].map((head) => ({ head, width: 12 }));
    const funnel = (s: ReportSheet, title: string, rows: RecruitFunnelRow[]) =>
      s.table(title, [{ head: 'Name', width: 32 }, ...funnelCols], rows.map((r) => [r.label, r.received, r.contacted, r.shortlisted, r.offered, r.joined, r.rejected]), none);
    const list = (s: ReportSheet, title: string, head: string, rows: RecruitCount[]) => s.table(title, [{ head, width: 32 }, { head: 'Count', width: 12 }], rows.map((r) => [r.label, r.count]), none);

    const summary = new ReportSheet('Recruitment MIS').line('Recruitment MIS', 'title').line(period, 'sub');
    summary.table('Totals', [{ head: 'What', width: 32 }, { head: 'Count', width: 12 }], RECRUIT_TOTALS.map((t) => [RECRUIT_TOTAL_LABELS[t], m.totals[t]]), none);
    summary.table('Cost', [{ head: 'What', width: 32 }, { head: 'Amount', width: 12 }], [[`Agency charges for people who joined (${m.currency})`, m.agencyCharges]], none);
    summary.table('Current stage', [{ head: 'Stage', width: 32 }, { head: 'Count', width: 12 }], m.byStage.filter((s) => s.count).map((s) => [RECRUIT_STAGE_LABELS[s.stage], s.count]), none);
    list(summary, 'Rejection reasons', 'Reason', m.rejectionReasons);
    const perf = new ReportSheet('Performance').line('Source, position and consultancy', 'title').line(period, 'sub');
    funnel(perf, 'By source', m.bySource);
    funnel(perf, 'By position', m.byPosition);
    funnel(perf, 'By consultancy', m.byConsultancy);
    const interviews = new ReportSheet('Interviews').line('Interview MIS', 'title').line(period, 'sub');
    list(interviews, 'By round', 'Round', m.interviewsByRound);
    list(interviews, 'By interviewer', 'Interviewer', m.interviewsByInterviewer);
    list(interviews, 'By position', 'Position', m.interviewsByPosition);
    list(interviews, 'By department', 'Department', m.interviewsByDepartment);
    const cv = new ReportSheet('CV MIS').line('CV MIS', 'title').line(period, 'sub');
    list(cv, 'By month', 'Month', m.resumesByMonth);
    list(cv, 'By day', 'Day', m.resumesByDay);
    list(cv, 'By source', 'Source', m.resumesBySource);
    list(cv, 'By position', 'Position', m.resumesByPosition);
    list(cv, 'By department', 'Department', m.resumesByDepartment);
    return buildReportXlsx([summary, perf, interviews, cv]);
  }
}
