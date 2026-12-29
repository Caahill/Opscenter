// HR Recruitment (PRD 8, asked for by Vedika on 22 Dec 2026): candidates with duplicate detection by
// mobile number, calls, interviews, a 25-stage pipeline that mostly moves on its own, reminders and MIS.
import { z } from 'zod';

export const RECRUIT_STAGES = [
  'RESUME_RECEIVED',
  'NEEDS_REVIEW',
  'PENDING_CALL',
  'CONTACTED',
  'HR_SCHEDULED',
  'HR_COMPLETED',
  'HR_SHORTLISTED',
  'HR_REJECTED',
  'TECH_SCHEDULED',
  'TECH_COMPLETED',
  'TECH_SHORTLISTED',
  'TECH_REJECTED',
  'TASK_ASSIGNED',
  'TASK_SUBMITTED',
  'TASK_EVALUATION',
  'SELECTED',
  'OFFER_RELEASED',
  'NEGOTIATION',
  'OFFER_ACCEPTED',
  'OFFER_DECLINED',
  'JOINING_SCHEDULED',
  'JOINED',
  'REJECTED',
  'ON_HOLD',
  'WITHDRAWN',
] as const;
export type RecruitStage = (typeof RECRUIT_STAGES)[number];
export const RECRUIT_STAGE_LABELS: Record<RecruitStage, string> = {
  RESUME_RECEIVED: 'Resume received',
  NEEDS_REVIEW: 'Duplicate / needs review',
  PENDING_CALL: 'Pending first call',
  CONTACTED: 'Contacted',
  HR_SCHEDULED: 'HR round scheduled',
  HR_COMPLETED: 'HR round completed',
  HR_SHORTLISTED: 'HR shortlisted',
  HR_REJECTED: 'HR rejected',
  TECH_SCHEDULED: 'Technical round scheduled',
  TECH_COMPLETED: 'Technical round completed',
  TECH_SHORTLISTED: 'Technical shortlisted',
  TECH_REJECTED: 'Technical rejected',
  TASK_ASSIGNED: 'Task assigned',
  TASK_SUBMITTED: 'Task submitted',
  TASK_EVALUATION: 'Task evaluation',
  SELECTED: 'Selected',
  OFFER_RELEASED: 'Offer released',
  NEGOTIATION: 'Negotiation',
  OFFER_ACCEPTED: 'Offer accepted',
  OFFER_DECLINED: 'Offer declined',
  JOINING_SCHEDULED: 'Joining scheduled',
  JOINED: 'Joined',
  REJECTED: 'Rejected',
  ON_HOLD: 'On hold',
  WITHDRAWN: 'Withdrawn',
};
/** Out of the running: no reminders, and nothing moves them automatically. */
export const RECRUIT_CLOSED: readonly RecruitStage[] = ['HR_REJECTED', 'TECH_REJECTED', 'OFFER_DECLINED', 'JOINED', 'REJECTED', 'WITHDRAWN'];
export const RECRUIT_REJECTED: readonly RecruitStage[] = ['HR_REJECTED', 'TECH_REJECTED', 'REJECTED'];
/** Moving here needs a reason. */
export const RECRUIT_NEEDS_REASON: readonly RecruitStage[] = ['HR_REJECTED', 'TECH_REJECTED', 'REJECTED', 'OFFER_DECLINED', 'WITHDRAWN', 'ON_HOLD'];
/** Still to be reached by phone: the daily calling list, together with any follow-up that is due. */
export const RECRUIT_TO_CALL: readonly RecruitStage[] = ['RESUME_RECEIVED', 'PENDING_CALL'];

export const CALL_OUTCOMES = ['NOT_CALLED', 'CONNECTED', 'NOT_REACHABLE', 'NO_ANSWER', 'BUSY', 'CALL_BACK', 'INTERESTED', 'NOT_INTERESTED', 'NUMBER_INVALID'] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];
export const CALL_OUTCOME_LABELS: Record<CallOutcome, string> = {
  NOT_CALLED: 'Not called',
  CONNECTED: 'Connected',
  NOT_REACHABLE: 'Not reachable',
  NO_ANSWER: 'No answer',
  BUSY: 'Busy',
  CALL_BACK: 'Call back requested',
  INTERESTED: 'Interested',
  NOT_INTERESTED: 'Not interested',
  NUMBER_INVALID: 'Number invalid',
};
/** The person was spoken to. */
export const CALL_REACHED: readonly CallOutcome[] = ['CONNECTED', 'CALL_BACK', 'INTERESTED', 'NOT_INTERESTED'];

export const INTERVIEW_ROUNDS = ['HR', 'TECHNICAL', 'MANAGERIAL', 'FINAL', 'OTHER'] as const;
export type InterviewRound = (typeof INTERVIEW_ROUNDS)[number];
export const INTERVIEW_ROUND_LABELS: Record<InterviewRound, string> = { HR: 'HR round', TECHNICAL: 'Technical round', MANAGERIAL: 'Managerial round', FINAL: 'Final round', OTHER: 'Other' };
export const INTERVIEW_STATUSES = ['SCHEDULED', 'CONFIRMED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];
export const INTERVIEW_STATUS_LABELS: Record<InterviewStatus, string> = { SCHEDULED: 'Scheduled', CONFIRMED: 'Confirmed', RESCHEDULED: 'Rescheduled', COMPLETED: 'Completed', CANCELLED: 'Cancelled', NO_SHOW: 'No show' };
export const INTERVIEW_MODES = ['IN_OFFICE', 'VIDEO', 'PHONE'] as const;
export type InterviewMode = (typeof INTERVIEW_MODES)[number];
export const INTERVIEW_MODE_LABELS: Record<InterviewMode, string> = { IN_OFFICE: 'In office', VIDEO: 'Video call', PHONE: 'Phone' };
export const INTERVIEW_RESULTS = ['SHORTLISTED', 'REJECTED', 'ON_HOLD'] as const;
export type InterviewResult = (typeof INTERVIEW_RESULTS)[number];
export const INTERVIEW_RESULT_LABELS: Record<InterviewResult, string> = { SHORTLISTED: 'Shortlisted', REJECTED: 'Rejected', ON_HOLD: 'On hold' };

export const RECRUIT_SOURCE_KINDS = ['JOB_BOARD', 'CONSULTANCY', 'REFERRAL', 'DIRECT', 'SOCIAL', 'OTHER'] as const;
export type RecruitSourceKind = (typeof RECRUIT_SOURCE_KINDS)[number];
export const RECRUIT_SOURCE_KIND_LABELS: Record<RecruitSourceKind, string> = { JOB_BOARD: 'Job board', CONSULTANCY: 'Consultancy', REFERRAL: 'Referral', DIRECT: 'Direct', SOCIAL: 'Social media', OTHER: 'Other' };
export const OPENING_STATUSES = ['OPEN', 'ON_HOLD', 'CLOSED'] as const;
export type OpeningStatus = (typeof OPENING_STATUSES)[number];
export const OPENING_STATUS_LABELS: Record<OpeningStatus, string> = { OPEN: 'Open', ON_HOLD: 'On hold', CLOSED: 'Closed' };

// ---- Automatic stage moves ----

/**
 * Where an action takes the candidate: only ever forward, never out of a closed stage or a hold.
 * A person can still set any stage by hand.
 */
export function advanceStage(current: RecruitStage, target: RecruitStage | null): RecruitStage {
  if (!target || RECRUIT_CLOSED.includes(current) || current === 'ON_HOLD') return current;
  if (RECRUIT_CLOSED.includes(target) || target === 'ON_HOLD') return target;
  return RECRUIT_STAGES.indexOf(target) > RECRUIT_STAGES.indexOf(current) ? target : current;
}

export function stageAfterCall(current: RecruitStage, outcome: CallOutcome): RecruitStage {
  switch (outcome) {
    case 'CONNECTED':
    case 'CALL_BACK':
    case 'INTERESTED':
      return advanceStage(current, 'CONTACTED');
    case 'NOT_INTERESTED':
      return advanceStage(current, 'WITHDRAWN');
    case 'NUMBER_INVALID':
      // Back to review, only while nobody has reached them yet.
      return RECRUIT_TO_CALL.includes(current) ? 'NEEDS_REVIEW' : current;
    case 'NOT_REACHABLE':
    case 'NO_ANSWER':
    case 'BUSY':
      return advanceStage(current, 'PENDING_CALL');
    default:
      return current;
  }
}

export function stageAfterInterview(current: RecruitStage, i: { round: InterviewRound; status: InterviewStatus; result: InterviewResult | null }): RecruitStage {
  if (i.status === 'CANCELLED' || i.status === 'NO_SHOW') return current;
  if (i.status !== 'COMPLETED') return advanceStage(current, i.round === 'HR' ? 'HR_SCHEDULED' : i.round === 'TECHNICAL' ? 'TECH_SCHEDULED' : null);
  if (i.result === 'ON_HOLD') return advanceStage(current, 'ON_HOLD');
  if (i.result === 'REJECTED') return advanceStage(current, i.round === 'HR' ? 'HR_REJECTED' : i.round === 'TECHNICAL' ? 'TECH_REJECTED' : 'REJECTED');
  if (i.result === 'SHORTLISTED') return advanceStage(current, i.round === 'HR' ? 'HR_SHORTLISTED' : i.round === 'TECHNICAL' ? 'TECH_SHORTLISTED' : i.round === 'FINAL' ? 'SELECTED' : null);
  return advanceStage(current, i.round === 'HR' ? 'HR_COMPLETED' : i.round === 'TECHNICAL' ? 'TECH_COMPLETED' : null);
}

// ---- Mobile numbers ----

/**
 * The first usable number in a cell ("98765 43210 / 91234 56780"), or null. Numbers without a country
 * code are Indian mobiles; anything else needs a + and its country code.
 */
export function readMobile(raw: string): string | null {
  for (const part of raw.split(/[/,;|\n]|\bor\b/i)) {
    const t = part.trim().replace(/\.0$/, '');
    let d = t.replace(/\D/g, '');
    if (t.startsWith('+') || t.startsWith('00')) {
      if (t.startsWith('00')) d = d.slice(2);
      // "+91 098765 43210"
      if (d.startsWith('910') && d.length === 13) d = `91${d.slice(3)}`;
      if (d.startsWith('91') ? /^91[6-9]\d{9}$/.test(d) : /^[1-9]\d{7,14}$/.test(d)) return `+${d}`;
      continue;
    }
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    if (/^[6-9]\d{9}$/.test(d)) return `+91${d}`;
  }
  return null;
}

// ---- Inputs ----

const id = z.string().min(1).max(64);
const day = z.string().date();
const name = (max = 120) => z.string().trim().min(1).max(max);
const longText = z.string().trim().max(4000).nullable().optional();
const shortText = z.string().trim().max(200).nullable().optional();
/** Yearly amounts in INR unless the application says otherwise. */
const Money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, 'must be an amount like 450000').nullable().optional();
const Mobile = z.string().trim().max(40).refine((s) => readMobile(s) !== null, 'must be a mobile number: 10 digits, or + and the country code');
const some = <T extends z.ZodRawShape>(shape: T) => z.object(shape).partial().refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

const sourceShape = { name: name(80), kind: z.enum(RECRUIT_SOURCE_KINDS), aliases: z.array(name(80)).max(40), active: z.boolean() };
export const RecruitSourceInput = z.object({ ...sourceShape, aliases: sourceShape.aliases.default([]), active: sourceShape.active.default(true) });
export type RecruitSourceInput = z.infer<typeof RecruitSourceInput>;
export const UpdateRecruitSourceInput = some(sourceShape);
export type UpdateRecruitSourceInput = z.infer<typeof UpdateRecruitSourceInput>;
export const RecruitDepartmentInput = z.object({ name: name(80) });
export type RecruitDepartmentInput = z.infer<typeof RecruitDepartmentInput>;
export const UpdateRecruitDepartmentInput = some({ name: name(80), active: z.boolean() });
export type UpdateRecruitDepartmentInput = z.infer<typeof UpdateRecruitDepartmentInput>;
const openingShape = { title: name(), departmentId: id, openSince: day.nullable(), status: z.enum(OPENING_STATUSES) };
export const RecruitOpeningInput = z.object({ ...openingShape, openSince: openingShape.openSince.optional(), status: openingShape.status.default('OPEN') });
export type RecruitOpeningInput = z.infer<typeof RecruitOpeningInput>;
export const UpdateRecruitOpeningInput = some(openingShape);
export type UpdateRecruitOpeningInput = z.infer<typeof UpdateRecruitOpeningInput>;

const candidateShape = {
  name: name(),
  phone: Mobile,
  email: z.string().trim().toLowerCase().email().max(254).nullable().optional(),
  location: shortText,
  currentCtc: Money,
  expectedCtc: Money,
  noticePeriod: shortText,
};
export const AddApplicationInput = z.object({ openingId: id, sourceId: id, receivedOn: day.optional(), ownerId: id.nullable().optional() });
export type AddApplicationInput = z.infer<typeof AddApplicationInput>;
export const AddCandidateInput = AddApplicationInput.extend(candidateShape);
export type AddCandidateInput = z.infer<typeof AddCandidateInput>;
export const UpdateCandidateInput = some(candidateShape);
export type UpdateCandidateInput = z.infer<typeof UpdateCandidateInput>;

export const DECISIONS = ['SELECTED', 'REJECTED'] as const;
export const UpdateApplicationInput = some({
  openingId: id,
  sourceId: id,
  ownerId: id.nullable(),
  nextFollowUpOn: day.nullable(),
  taskGivenOn: day.nullable(),
  taskDueOn: day.nullable(),
  taskSubmittedOn: day.nullable(),
  taskFeedback: longText,
  decision: z.enum(DECISIONS).nullable(),
  decisionTakenOn: day.nullable(),
  decisionConveyedOn: day.nullable(),
  candidateConfirmed: z.boolean().nullable(),
  offerGivenOn: day.nullable(),
  ctcOffered: Money,
  negotiation: longText,
  offerConfirmedOn: day.nullable(),
  joiningOn: day.nullable(),
  agencyCharges: Money,
  /** Why, when the decision is Rejected. */
  reason: z.string().trim().min(1).max(500),
}).refine((v) => v.decision !== 'REJECTED' || v.reason, { message: 'Give a reason for the rejection', path: ['reason'] });
export type UpdateApplicationInput = z.infer<typeof UpdateApplicationInput>;

export const SetStageInput = z
  .object({ stage: z.enum(RECRUIT_STAGES), reason: z.string().trim().min(1).max(500).optional() })
  .refine((v) => !RECRUIT_NEEDS_REASON.includes(v.stage) || v.reason, { message: 'Give a reason', path: ['reason'] });
export type SetStageInput = z.infer<typeof SetStageInput>;

export const LogCallInput = z
  .object({
    calledAt: z.string().datetime({ offset: true }).optional(),
    outcome: z.enum(CALL_OUTCOMES),
    interest: z.enum(['HIGH', 'MEDIUM', 'LOW']).nullable().optional(),
    notes: longText,
    expectedCtc: Money,
    noticePeriod: shortText,
    nextFollowUpOn: day.nullable().optional(),
    /** Left out: the stage follows the outcome. */
    stage: z.enum(RECRUIT_STAGES).optional(),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .refine((v) => v.outcome !== 'CALL_BACK' || v.nextFollowUpOn, { message: 'Pick the day to call back', path: ['nextFollowUpOn'] })
  .refine((v) => !v.stage || !RECRUIT_NEEDS_REASON.includes(v.stage) || v.reason, { message: 'Give a reason', path: ['reason'] });
export type LogCallInput = z.infer<typeof LogCallInput>;

// Pods (PRD 9): an in-office interview can book a pod for its length; moving or cancelling the
// interview moves or cancels the booking. podSpaceId null on update gives the pod back.
const interviewMinutes = z.coerce.number().int().min(15).max(480).multipleOf(15);
export const ScheduleInterviewInput = z
  .object({
    round: z.enum(INTERVIEW_ROUNDS),
    at: z.string().datetime({ offset: true }),
    interviewer: name(),
    mode: z.enum(INTERVIEW_MODES),
    durationMinutes: interviewMinutes.default(60),
    podSpaceId: id.nullish(),
  })
  .refine((v) => !v.podSpaceId || v.mode === 'IN_OFFICE', { message: 'A pod is only for in-office interviews', path: ['podSpaceId'] });
export type ScheduleInterviewInput = z.infer<typeof ScheduleInterviewInput>;
export const UpdateInterviewInput = some({
  at: z.string().datetime({ offset: true }),
  interviewer: name(),
  mode: z.enum(INTERVIEW_MODES),
  durationMinutes: interviewMinutes,
  podSpaceId: id.nullable(),
  status: z.enum(INTERVIEW_STATUSES),
  feedback: longText,
  result: z.enum(INTERVIEW_RESULTS).nullable(),
  rejectionReason: z.string().trim().min(1).max(500).nullable(),
}).refine((v) => !v.result || v.result === 'SHORTLISTED' || v.rejectionReason, { message: 'Give a reason', path: ['rejectionReason'] });
export type UpdateInterviewInput = z.infer<typeof UpdateInterviewInput>;

const blankable = <T extends z.ZodTypeAny>(t: T) => z.preprocess((v) => (v === '' ? undefined : v), t.optional());
const filters = { from: blankable(day), to: blankable(day), openingId: blankable(id), departmentId: blankable(id), sourceId: blankable(id) };
export const ListCandidatesQuery = z.object({
  ...filters,
  q: blankable(z.string().trim().max(100)),
  stage: blankable(z.enum(RECRUIT_STAGES)),
  ownerId: blankable(id),
  view: z.enum(['all', 'calling', 'open']).default('all'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type ListCandidatesQuery = z.infer<typeof ListCandidatesQuery>;
export const ListInterviewsQuery = z.object({ from: blankable(day), to: blankable(day), round: blankable(z.enum(INTERVIEW_ROUNDS)) });
export type ListInterviewsQuery = z.infer<typeof ListInterviewsQuery>;
export const RecruitMisQuery = z.object({ ...filters, stage: blankable(z.enum(RECRUIT_STAGES)) });
export type RecruitMisQuery = z.infer<typeof RecruitMisQuery>;

export const RecruitIntakeInput = z.object({ date: day, sourceId: id, openingId: id, count: z.number().int().min(1).max(5000) });
export type RecruitIntakeInput = z.infer<typeof RecruitIntakeInput>;

// ---- Reminders ----

export const RECRUIT_REMINDERS = ['FIRST_CALL', 'FOLLOW_UP', 'INTERVIEW', 'INTERVIEW_CONFIRM', 'FEEDBACK', 'TASK', 'OFFER', 'JOINING'] as const;
export type RecruitReminderKind = (typeof RECRUIT_REMINDERS)[number];
export const RECRUIT_REMINDER_LABELS: Record<RecruitReminderKind, string> = {
  FIRST_CALL: 'Not contacted yet',
  FOLLOW_UP: 'Follow-up call due',
  INTERVIEW: 'Interview coming up',
  INTERVIEW_CONFIRM: 'Interview not confirmed',
  FEEDBACK: 'Interview feedback missing',
  TASK: 'Task not submitted',
  OFFER: 'Offer waiting for an answer',
  JOINING: 'Joining date',
};
export const ReminderActionInput = z.object({
  applicationId: id,
  kind: z.enum(RECRUIT_REMINDERS),
  /** The reminder's own key, as listed. A new call, interview or date makes a new one. */
  anchor: z.string().min(1).max(100),
  /** Move it to this day; leave out to mark it done. */
  until: day.nullable().optional(),
});
export type ReminderActionInput = z.infer<typeof ReminderActionInput>;

// ---- Import ----

export const IMPORT_FIELDS = ['name', 'phone', 'email', 'position', 'source', 'receivedOn', 'location', 'currentCtc', 'expectedCtc', 'noticePeriod', 'notes'] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  name: 'Name',
  phone: 'Mobile number',
  email: 'Email',
  position: 'Position',
  source: 'Source',
  receivedOn: 'Date received',
  location: 'Location',
  currentCtc: 'Current CTC',
  expectedCtc: 'Expected CTC',
  noticePeriod: 'Notice period',
  notes: 'Notes',
};
export const RecruitImportInput = z.object({
  /** Column number (0 first) for each field. Left out: guessed from the headings. */
  mapping: z.record(z.enum(IMPORT_FIELDS), z.number().int().min(0).max(200)).optional(),
  /** Used where a row has no position or source of its own, or one that is not in Settings. */
  openingId: id.nullable().optional(),
  sourceId: id.nullable().optional(),
});
export type RecruitImportInput = z.infer<typeof RecruitImportInput>;

// ---- Views ----

export interface RecruitSourceView {
  id: string;
  name: string;
  kind: RecruitSourceKind;
  aliases: string[];
  active: boolean;
}
export interface RecruitDepartmentView {
  id: string;
  name: string;
  active: boolean;
}
export interface RecruitOpeningView {
  id: string;
  title: string;
  departmentId: string;
  departmentName: string;
  openSince: string | null;
  status: OpeningStatus;
}
export interface RecruitSettingsView {
  sources: RecruitSourceView[];
  departments: RecruitDepartmentView[];
  openings: RecruitOpeningView[];
  owners: Array<{ id: string; name: string }>;
}
export interface RecruitRowView {
  id: string;
  candidateId: string;
  name: string;
  phone: string | null;
  position: string;
  department: string;
  source: string;
  receivedOn: string;
  stage: RecruitStage;
  callCount: number;
  lastOutcome: CallOutcome | null;
  lastContactedAt: string | null;
  nextFollowUpOn: string | null;
  ownerId: string | null;
  ownerName: string | null;
}
export interface RecruitListView {
  total: number;
  page: number;
  pageSize: number;
  items: RecruitRowView[];
}
export interface RecruitCallView {
  id: string;
  calledAt: string;
  outcome: CallOutcome;
  interest: 'HIGH' | 'MEDIUM' | 'LOW' | null;
  notes: string | null;
  expectedCtc: string | null;
  noticePeriod: string | null;
  nextFollowUpOn: string | null;
  byName: string | null;
}
export interface RecruitInterviewView {
  id: string;
  applicationId: string;
  candidateId: string;
  candidateName: string;
  position: string;
  department: string;
  round: InterviewRound;
  at: string;
  interviewer: string;
  mode: InterviewMode;
  durationMinutes: number;
  /** The pod booked for it (PRD 9), or null. */
  podSpaceId: string | null;
  podName: string | null;
  status: InterviewStatus;
  feedback: string | null;
  result: InterviewResult | null;
  rejectionReason: string | null;
}
export interface RecruitEventView {
  id: string;
  at: string;
  text: string;
  byName: string | null;
}
export interface RecruitApplicationView {
  id: string;
  openingId: string;
  position: string;
  department: string;
  openSince: string | null;
  sourceId: string;
  source: string;
  consultancy: string | null;
  receivedOn: string;
  stage: RecruitStage;
  stageReason: string | null;
  ownerId: string | null;
  ownerName: string | null;
  nextFollowUpOn: string | null;
  taskGivenOn: string | null;
  taskDueOn: string | null;
  taskSubmittedOn: string | null;
  taskFeedback: string | null;
  decision: (typeof DECISIONS)[number] | null;
  decisionTakenOn: string | null;
  decisionConveyedOn: string | null;
  candidateConfirmed: boolean | null;
  offerGivenOn: string | null;
  ctcOffered: string | null;
  currency: string;
  negotiation: string | null;
  offerConfirmedOn: string | null;
  joiningOn: string | null;
  agencyCharges: string | null;
  calls: RecruitCallView[];
  interviews: RecruitInterviewView[];
  events: RecruitEventView[];
}
export interface RecruitCandidateView {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  location: string | null;
  currentCtc: string | null;
  expectedCtc: string | null;
  noticePeriod: string | null;
  createdAt: string;
  files: Array<{ id: string; name: string; size: number; at: string }>;
  applications: RecruitApplicationView[];
}
/** The person already in the database, shown instead of adding them twice. */
export interface ExistingCandidate {
  candidateId: string;
  name: string;
  position: string | null;
  source: string | null;
  lastContactedAt: string | null;
  stage: RecruitStage | null;
}
export interface AddCandidateView {
  created: boolean;
  candidateId: string;
  existing: ExistingCandidate | null;
}
export interface PossibleDuplicateView {
  name: string;
  people: Array<{ candidateId: string; phoneLast4: string | null; position: string | null; stage: RecruitStage | null; addedOn: string }>;
}
export interface RecruitReminderView {
  applicationId: string;
  candidateId: string;
  candidateName: string;
  position: string;
  kind: RecruitReminderKind;
  anchor: string;
  dueOn: string;
  when: 'OVERDUE' | 'TODAY' | 'UPCOMING';
  ownerName: string | null;
}
export interface RecruitImportView {
  headers: string[];
  mapping: Partial<Record<ImportField, number>>;
  rows: number;
  fresh: number;
  duplicates: number;
  invalid: number;
  /** Rows left out, with why. Row is the row number in the file. */
  problems: Array<{ row: number; name: string; kind: 'DUPLICATE' | 'INVALID'; why: string }>;
  /** True once saved. */
  imported: boolean;
}
export interface RecruitCount {
  label: string;
  count: number;
}
export interface RecruitFunnelRow {
  label: string;
  received: number;
  contacted: number;
  shortlisted: number;
  offered: number;
  joined: number;
  rejected: number;
}
export interface RecruitMisView {
  totals: Record<RecruitTotal, number>;
  agencyCharges: string;
  currency: string;
  byStage: Array<{ stage: RecruitStage; count: number }>;
  bySource: RecruitFunnelRow[];
  byPosition: RecruitFunnelRow[];
  byConsultancy: RecruitFunnelRow[];
  rejectionReasons: RecruitCount[];
  interviewsByRound: RecruitCount[];
  interviewsByInterviewer: RecruitCount[];
  interviewsByPosition: RecruitCount[];
  interviewsByDepartment: RecruitCount[];
  resumesByDay: RecruitCount[];
  resumesByMonth: RecruitCount[];
  resumesBySource: RecruitCount[];
  resumesByPosition: RecruitCount[];
  resumesByDepartment: RecruitCount[];
}
export const RECRUIT_TOTALS = [
  'resumes',
  'duplicates',
  'candidates',
  'contacted',
  'callsPending',
  'callsReached',
  'callsMissed',
  'hrScheduled',
  'hrCompleted',
  'hrShortlisted',
  'techScheduled',
  'techShortlisted',
  'tasksAssigned',
  'tasksSubmitted',
  'offers',
  'offersAccepted',
  'joined',
  'rejected',
] as const;
export type RecruitTotal = (typeof RECRUIT_TOTALS)[number];
export const RECRUIT_TOTAL_LABELS: Record<RecruitTotal, string> = {
  resumes: 'Resumes received',
  duplicates: 'Duplicate resumes',
  candidates: 'Unique candidates',
  contacted: 'Candidates contacted',
  callsPending: 'Calls pending',
  callsReached: 'Successful calls',
  callsMissed: 'Unsuccessful calls',
  hrScheduled: 'HR interviews',
  hrCompleted: 'HR interviews completed',
  hrShortlisted: 'HR shortlisted',
  techScheduled: 'Technical interviews',
  techShortlisted: 'Technical shortlisted',
  tasksAssigned: 'Tasks assigned',
  tasksSubmitted: 'Tasks submitted',
  offers: 'Offers released',
  offersAccepted: 'Offers accepted',
  joined: 'Joined',
  rejected: 'Rejected',
};
