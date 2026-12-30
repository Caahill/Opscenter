// Phase 1B inputs: clients, contacts, credentials, projects, tasks, boards, catalog.
import { z } from 'zod';
import { CONTACT_ROLES, CLIENT_STATUSES, DEPARTMENTS, PRIORITIES, PROJECT_TYPES, STATUS_TYPES, STOP_REASONS, TASK_TYPES } from './enums';
import { ChecklistTemplate, MARKETS, TaskTemplates } from './templates';
import { REPORT_FREQUENCIES, validReportDay } from './reports';
import { TimelinePlanInput } from './timeline';
import { DURATIONS } from './schemas-billing';

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

/** "2026-11-02" or a full ISO timestamp; stored as UTC. */
export const DateInput = z
  .union([z.string().date(), z.string().datetime({ offset: true })])
  .transform((s) => new Date(s.length === 10 ? `${s}T00:00:00.000Z` : s));

const Money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, 'must be an amount like 1200 or 1200.50');

export const ListClientsQuery = z.object({
  search: z.string().trim().max(80).optional(),
  market: z.enum(MARKETS).optional(),
  status: z.enum(CLIENT_STATUSES).optional(),
  pmId: id.optional(),
});
export type ListClientsQuery = z.infer<typeof ListClientsQuery>;

export const CreateClientInput = z.object({
  companyName: text(120),
  website: optionalText(200),
  market: z.enum(MARKETS),
  pmId: id.optional(),
  salesOwnerId: id.nullable().optional(),
  tags: z.array(text(30)).max(10).optional(),
  emailDomains: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, 'must be a domain like example.com')).max(10).optional(),
  taxId: optionalText(40),
  /** Printed on invoices. */
  billingAddress: optionalText(400),
  contractValue: Money.nullable().optional(),
});
export type CreateClientInput = z.infer<typeof CreateClientInput>;

export const UpdateClientInput = CreateClientInput.partial()
  .extend({ status: z.enum(CLIENT_STATUSES).optional() })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type UpdateClientInput = z.infer<typeof UpdateClientInput>;

export const CreateContactInput = z.object({
  role: z.enum(CONTACT_ROLES),
  label: text(60).optional(),
  name: text(120),
  email: z.string().trim().toLowerCase().email().max(254).nullable().optional(),
  phone: z.string().trim().regex(/^\+?[\d\s().-]{7,20}$/, 'must be a phone number').nullable().optional(),
});
export type CreateContactInput = z.infer<typeof CreateContactInput>;

export const UpdateContactInput = CreateContactInput.partial().refine((v) => Object.keys(v).length > 0, {
  message: 'Nothing to update',
});
export type UpdateContactInput = z.infer<typeof UpdateContactInput>;

export const CREDENTIAL_SYSTEMS = ['WEBSITE_ADMIN', 'HOSTING', 'GA', 'GSC', 'GMB', 'GOOGLE_ADS', 'META', 'OTHER'] as const;

export const CreateCredentialInput = z.object({
  system: z.enum(CREDENTIAL_SYSTEMS),
  label: text(80),
  username: text(200),
  password: z.string().min(1).max(500),
  notes: z.string().max(2000).optional(),
});
export type CreateCredentialInput = z.infer<typeof CreateCredentialInput>;

export const CreateGrantInput = z.object({ userId: id, taskId: id });
export type CreateGrantInput = z.infer<typeof CreateGrantInput>;

export const CreateProjectInput = z.object({
  clientId: id,
  department: z.enum(DEPARTMENTS),
  packageId: id.nullable().optional(),
  type: z.enum(PROJECT_TYPES).optional(),
  teamId: id.nullable().optional(),
  pmId: id.optional(),
  startDate: DateInput.optional(),
  endDate: DateInput.nullable().optional(),
  renewalDate: DateInput.nullable().optional(),
  cycleDay: z.number().int().min(1).max(31).nullable().optional(),
  value: Money.nullable().optional(),
  billingCycle: optionalText(40),
  packageDetails: optionalText(2000),
  duration: z.enum(DURATIONS).nullable().optional(),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInput>;

export const UpdateProjectInput = z
  .object({
    teamId: id.nullable(),
    pmId: id,
    packageId: id.nullable(),
    startDate: DateInput.nullable(),
    endDate: DateInput.nullable(),
    renewalDate: DateInput.nullable(),
    cycleDay: z.number().int().min(1).max(31).nullable(),
    health: z.enum(['ON_TRACK', 'AT_RISK', 'BLOCKED']),
    /** Pause or resume at any stage. STOPPED goes through /stop. */
    statusType: z.enum(['ACTIVE', 'WAITING_ON_CLIENT', 'ON_HOLD']),
    holdReason: optionalText(200),
    value: Money.nullable(),
    /** Payment terms (PAYMENT_TERMS), for the invoice. */
    billingCycle: optionalText(40),
    /** What the package covers, for the invoice (22 Dec 2026). */
    packageDetails: optionalText(2000),
    duration: z.enum(DURATIONS).nullable(),
    /** PRD OQ10: Team Members may email this client from a shared mailbox. Off by default. */
    memberSendEnabled: z.boolean(),
    /** Client timeline: how many days the project should take (10, 20, 30, 60 or any). */
    timelineDays: z.number().int().min(1).max(365).nullable(),
    /** Days per stage, when the PM sets them; null goes back to spreading the length. */
    timelinePlan: TimelinePlanInput.nullable(),
    /** Client reports: weekly or monthly, null for none. */
    reportFrequency: z.enum(REPORT_FREQUENCIES).nullable(),
    /** 1-7 (Monday-Sunday) for weekly, 1-31 for monthly. */
    reportDay: z.number().int().min(1).max(31).nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' })
  .refine((v) => !v.reportFrequency || (v.reportDay != null && validReportDay(v.reportFrequency, v.reportDay)), { message: 'reportDay: pick a weekday (1-7) for weekly or a day of the month (1-31) for monthly' });
export type UpdateProjectInput = z.infer<typeof UpdateProjectInput>;

export const MoveStageInput = z.object({
  stageId: id,
  /** Move on although the current stage checklist is incomplete; logged as an override. */
  override: z.boolean().optional(),
  /** Needed to move into an on-hold stage ("Pending or On Hold"). */
  holdReason: optionalText(200),
  /** Needed to move into a stopped stage ("Stop Work"), like POST /stop. */
  stopReason: z.enum(STOP_REASONS).optional(),
  stopNote: optionalText(500),
});
export type MoveStageInput = z.infer<typeof MoveStageInput>;

export const StopProjectInput = z.object({ reason: z.enum(STOP_REASONS), note: optionalText(500) });
export type StopProjectInput = z.infer<typeof StopProjectInput>;

export const HandoffInput = z.object({
  targets: z
    .array(
      z.object({
        department: z.enum(DEPARTMENTS),
        packageId: id.nullable().optional(),
        teamId: id.nullable().optional(),
        startDate: DateInput.optional(),
        cycleDay: z.number().int().min(1).max(31).nullable().optional(),
      }),
    )
    .min(1)
    .max(8),
});
export type HandoffInput = z.infer<typeof HandoffInput>;

export const ListProjectsQuery = z.object({
  clientId: id.optional(),
  department: z.enum(DEPARTMENTS).optional(),
  statusType: z.enum(STATUS_TYPES).optional(),
});
export type ListProjectsQuery = z.infer<typeof ListProjectsQuery>;

export const BoardQuery = z.object({
  pmId: id.optional(),
  assigneeId: id.optional(),
  market: z.enum(MARKETS).optional(),
  health: z.enum(['ON_TRACK', 'AT_RISK', 'BLOCKED']).optional(),
  priority: z.enum(PRIORITIES).optional(),
  packageId: id.optional(),
  /** Stopped and finished projects are archived history, hidden unless asked for. */
  includeClosed: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});
export type BoardQuery = z.infer<typeof BoardQuery>;

export const CreateTaskInput = z.object({
  projectId: id,
  parentTaskId: id.nullable().optional(),
  title: text(200),
  type: z.enum(TASK_TYPES).default('DELIVERABLE'),
  description: z.string().max(10_000).nullable().optional(),
  assigneeId: id.nullable().optional(),
  teamId: id.nullable().optional(),
  priority: z.enum(PRIORITIES).default('NORMAL'),
  dueDate: DateInput.nullable().optional(),
  plannedDate: DateInput.nullable().optional(),
  estimateH: z.number().min(0).max(400).nullable().optional(),
  billable: z.boolean().optional(),
  dependsOnId: id.nullable().optional(),
  /** Give the task to the whole of `teamId` (team queue): nobody owns it until someone takes it. */
  queue: z.boolean().optional(),
});
export type CreateTaskInput = z.infer<typeof CreateTaskInput>;

/** Fields a Team Member may change on their own tasks (PRD access matrix). */
export const MEMBER_TASK_FIELDS = ['statusType', 'progressPct'] as const;

export const UpdateTaskInput = z
  .object({
    title: text(200),
    type: z.enum(TASK_TYPES),
    description: z.string().max(10_000).nullable(),
    assigneeId: id.nullable(),
    teamId: id.nullable(),
    priority: z.enum(PRIORITIES),
    dueDate: DateInput.nullable(),
    plannedDate: DateInput.nullable(),
    estimateH: z.number().min(0).max(400).nullable(),
    progressPct: z.number().int().min(0).max(100),
    statusType: z.enum(STATUS_TYPES),
    dependsOnId: id.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type UpdateTaskInput = z.infer<typeof UpdateTaskInput>;

export const ListTasksQuery = z.object({
  projectId: id.optional(),
  department: z.enum(DEPARTMENTS).optional(),
  /** Due-date window, for the board calendar. */
  dueFrom: z.string().date().optional(),
  dueTo: z.string().date().optional(),
  assigneeId: id.optional(),
  statusType: z.enum(STATUS_TYPES).optional(),
  open: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  /** Tasks hub filters (PRD 1.5 task hub). */
  clientId: id.optional(),
  priority: z.enum(PRIORITIES).optional(),
  /** Matches the task title or the client's company name. */
  search: z.string().trim().min(1).max(100).optional(),
  /** Leave out subtasks; they show as a count on their parent. */
  topLevel: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  /** priority: priority then due date (default). due: due date first. recent: newest first. */
  sort: z.enum(['priority', 'due', 'recent']).default('priority'),
  limit: z.coerce.number().int().min(1).max(500).default(500),
});
export type ListTasksQuery = z.infer<typeof ListTasksQuery>;

/**
 * My tasks. `range` is the original today / this week list. `view` is the Loop-style home:
 * todo (mine, open), queue (my team's unclaimed tasks), assigned (tasks I gave to others, open or
 * closed in the last 30 days) and done (mine, closed in the last 30 days).
 */
export const MyTasksQuery = z.object({
  range: z.enum(['today', 'week']).default('week'),
  view: z.enum(['todo', 'queue', 'assigned', 'done']).optional(),
});

/** Hand a task you gave to someone else, or to a team queue. Exactly one of the two. */
export const ReassignTaskInput = z
  .object({ assigneeId: id.nullable().optional(), teamId: id.nullable().optional() })
  .refine((v) => Boolean(v.assigneeId) !== Boolean(v.teamId), { message: 'Pick a person or a team' });
export type ReassignTaskInput = z.infer<typeof ReassignTaskInput>;
export type MyTasksQuery = z.infer<typeof MyTasksQuery>;

export const ChecklistItemInput = z.object({ text: text(200) });
export const UpdateChecklistItemInput = z
  .object({ text: text(200), done: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export const CommentInput = z.object({ body: z.string().trim().min(1).max(5000) });

export const CreatePipelineVersionInput = z.object({
  department: z.enum(DEPARTMENTS),
  stages: z
    .array(
      z.object({
        name: text(80),
        statusType: z.enum(STATUS_TYPES),
        phase: z.enum(['SETUP', 'CYCLE']),
        slaDays: z.number().int().min(1).max(365).nullable().optional(),
        checklist: ChecklistTemplate.optional(),
      }),
    )
    .min(2)
    .max(30)
    .refine((stages) => stages.some((s) => s.statusType === 'DONE'), { message: 'needs at least one Done stage' })
    .refine((stages) => new Set(stages.map((s) => s.name.toLowerCase())).size === stages.length, {
      message: 'stage names must be unique',
    }),
});
export type CreatePipelineVersionInput = z.infer<typeof CreatePipelineVersionInput>;

export const UpsertPackageInput = z.object({
  department: z.enum(DEPARTMENTS),
  name: text(120),
  setupTasks: TaskTemplates,
  cycleTasks: TaskTemplates,
  monthlyHours: z.number().min(0).max(400).nullable().optional(),
  active: z.boolean().optional(),
});
export type UpsertPackageInput = z.infer<typeof UpsertPackageInput>;

// ---- Daily Log and MIS (PRD 1.5 daily log, Loop parity) ----

const Day = z.string().date();
/** One entry can be at most a working day. */
export const MIS_FULL_DAY_MINUTES = 480;

export const WorkLogInput = z.object({
  date: Day,
  /** Leave out for "No client". */
  projectId: id.nullable().optional(),
  /** The task this work was on; its status follows the entry's status. */
  taskId: id.nullable().optional(),
  title: text(300),
  notes: optionalText(2000),
  activityId: id,
  productId: id,
  /** Minutes spent. Not needed for a "To do" entry, which becomes your own task instead. */
  minutes: z.number().int().min(0).max(MIS_FULL_DAY_MINUTES).default(0),
  qty: z.number().int().min(1).max(999).default(1),
  /** NOT_STARTED ("To do") puts it on My tasks as your own task instead of the log. */
  statusType: z.enum(['NOT_STARTED', 'ACTIVE', 'DONE']).default('DONE'),
});
export type WorkLogInput = z.infer<typeof WorkLogInput>;

export const UpdateWorkLogInput = z
  .object({
    date: Day,
    projectId: id.nullable(),
    title: text(300),
    notes: optionalText(2000),
    activityId: id,
    productId: id,
    minutes: z.number().int().min(1).max(MIS_FULL_DAY_MINUTES),
    qty: z.number().int().min(1).max(999),
    statusType: z.enum(['ACTIVE', 'DONE']),
  })
  .partial();
export type UpdateWorkLogInput = z.infer<typeof UpdateWorkLogInput>;

/** A date range, at most 92 days. */
export const MisRangeQuery = z
  .object({ from: Day, to: Day, teamId: id.optional(), userId: id.optional() })
  .refine((q) => q.from <= q.to, { message: 'from must be on or before to' })
  .refine((q) => Date.parse(q.to) - Date.parse(q.from) <= 92 * 86_400_000, { message: 'Pick at most 3 months' });
export type MisRangeQuery = z.infer<typeof MisRangeQuery>;

/** Remind people whose Daily Log is not complete on `date`: one person, or everyone in the viewer's team. */
export const MisRemindInput = z.object({ date: Day, userId: id.optional() });
export type MisRemindInput = z.infer<typeof MisRemindInput>;

// ---- Weekly Plan (PRD 1.5 weekly plan, Loop parity) ----

export const PlanItemInput = z.object({
  /** Monday of the week. */
  weekOf: Day,
  /** The day to work on it; leave out for "any day this week". */
  day: Day.nullable().optional(),
  /** Leave out for "No client". A priority on a project is also your own To do task. */
  projectId: id.nullable().optional(),
  title: text(300),
});
export type PlanItemInput = z.infer<typeof PlanItemInput>;

export const UpdatePlanItemInput = z
  .object({
    day: Day.nullable(),
    title: text(300),
    statusType: z.enum(['NOT_STARTED', 'ACTIVE', 'DONE']),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type UpdatePlanItemInput = z.infer<typeof UpdatePlanItemInput>;

/** "Assign to Web": hand the next step of a finished priority to a team queue or a person. */
export const PlanHandoffInput = z
  .object({
    teamId: id.optional(),
    assigneeId: id.optional(),
    title: text(200).optional(),
    description: z.string().max(10_000).nullable().optional(),
    dueDate: DateInput.nullable().optional(),
  })
  .refine((v) => Boolean(v.teamId) !== Boolean(v.assigneeId), { message: 'Give it to one team or one person' });
export type PlanHandoffInput = z.infer<typeof PlanHandoffInput>;

export const PlanWeekQuery = z.object({ week: Day, teamId: id.optional() });
export type PlanWeekQuery = z.infer<typeof PlanWeekQuery>;

// ---- Team dashboard (PRD 1.5 team dashboard) ----
export const TeamDashQuery = z.object({ week: Day, teamId: id.optional(), userId: id.optional(), clientId: id.optional() });
export type TeamDashQuery = z.infer<typeof TeamDashQuery>;
