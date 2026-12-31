// Phase 1B response shapes after the Policy Serializer. Restricted fields are optional because
// they are omitted for viewers who may not see them; contact fields may arrive as a label.
import type {
  ClientStatus,
  Department,
  Health,
  Priority,
  ProjectType,
  StatusType,
  StopReason,
  TaskSource,
  TaskType,
} from './enums';
import type { TaskTemplate } from './templates';

export interface ClientView {
  id: string;
  companyName?: string;
  website?: string | null;
  market?: string;
  status?: ClientStatus;
  pmId?: string;
  pmName?: string | null;
  salesOwnerId?: string | null;
  tags?: string[];
  createdAt?: string;
  projectCount?: number;
  contractValue?: string | null;
  taxId?: string | null;
  billingAddress?: string | null;
  emailDomains?: string[];
}

export interface ContactView {
  id: string;
  clientId?: string;
  role?: string;
  label?: string;
  name?: string;
  email?: string | null;
  phone?: string | null;
}

export interface GrantView {
  id: string;
  userId?: string;
  userName?: string;
  taskId?: string;
  taskTitle?: string;
  expiresAt?: string;
  revokedAt?: string | null;
}

export interface CredentialView {
  id: string;
  clientId?: string;
  system?: string;
  label?: string;
  grants?: GrantView[];
}

export interface CredentialRevealView {
  username?: string;
  password?: string;
  notes?: string | null;
}

export interface StageView {
  id: string;
  name: string;
  order: number;
  statusType: StatusType;
  phase: 'SETUP' | 'CYCLE';
  slaDays: number | null;
  checklist: Array<{ text: string; ownerRole?: string }>;
}

export interface PipelineView {
  id: string;
  department: Department;
  version: number;
  active: boolean;
  stages: StageView[];
  projectCount: number;
}

export interface PackageView {
  id: string;
  department: Department;
  name: string;
  setupTasks: TaskTemplate[];
  cycleTasks: TaskTemplate[];
  monthlyHours: string | null;
  active: boolean;
}

export interface ChecklistItemView {
  id: string;
  text?: string;
  done?: boolean;
  ownerRole?: string | null;
  stageId?: string | null;
}

export interface CommentView {
  id: string;
  authorId?: string;
  authorName?: string | null;
  body?: string;
  createdAt?: string;
}

export interface AttachmentView {
  id: string;
  taskId?: string | null;
  /** The phase (stage) the file belongs to (PRD 1.1 Phases). */
  stageId?: string | null;
  fileName?: string;
  contentType?: string;
  size?: number;
  source?: string;
  uploadedByName?: string | null;
  createdAt?: string;
}

export interface ActivityView {
  id: string;
  kind?: string;
  actorName?: string | null;
  from?: Record<string, unknown> | null;
  to?: Record<string, unknown> | null;
  at?: string;
}

export interface ProjectView {
  memberSendEnabled?: boolean;
  id: string;
  clientId?: string;
  clientName?: string;
  /** The client's website, shown on board cards. */
  clientWebsite?: string | null;
  department?: Department;
  pipelineId?: string;
  stageId?: string;
  stageName?: string;
  stageOrder?: number;
  stagePhase?: 'SETUP' | 'CYCLE';
  packageId?: string | null;
  packageName?: string | null;
  type?: ProjectType;
  statusType?: StatusType;
  startDate?: string | null;
  endDate?: string | null;
  renewalDate?: string | null;
  cycleDay?: number | null;
  health?: Health;
  holdReason?: string | null;
  stopReason?: StopReason | null;
  stopNote?: string | null;
  pmId?: string;
  pmName?: string | null;
  teamId?: string | null;
  teamName?: string | null;
  parentProjectId?: string | null;
  stageEnteredAt?: string;
  createdAt?: string;
  openTaskCount?: number;
  overdueTaskCount?: number;
  value?: string | null;
  billingCycle?: string | null;
  packageDetails?: string | null;
  duration?: string | null;
}

export interface ProjectDetailView extends ProjectView {
  stages?: StageView[];
  /** Client timeline, week by week (null until the PM sets a length). */
  timeline?: import('./timeline').ProjectTimelineView | null;
  timelineDays?: number | null;
  timelinePlan?: Array<{ stageId: string; days: number }> | null;
  /** Client reports (weekly or monthly) and where the next one stands. */
  reportFrequency?: 'WEEKLY' | 'MONTHLY' | null;
  reportDay?: number | null;
  report?: import('./reports').ReportStatus | null;
  checklist?: ChecklistItemView[];
  tasks?: TaskView[];
  attachments?: AttachmentView[];
  activity?: ActivityView[];
  related?: ProjectView[];
}

export interface TaskView {
  id: string;
  projectId?: string;
  /** The phase (stage) the task belongs to (PRD 1.1 Phases). */
  stageId?: string | null;
  clientId?: string;
  clientName?: string;
  department?: Department;
  parentTaskId?: string | null;
  title?: string;
  type?: TaskType;
  description?: string | null;
  assigneeId?: string | null;
  assigneeName?: string | null;
  teamId?: string | null;
  priority?: Priority;
  dueDate?: string | null;
  plannedDate?: string | null;
  estimateH?: string | null;
  progressPct?: number;
  statusType?: StatusType;
  billable?: boolean;
  billableConfirmed?: boolean;
  source?: TaskSource;
  cycleMonth?: string | null;
  dependsOnId?: string | null;
  createdAt?: string;
  completedAt?: string | null;
  subtaskCount?: number;
  checklistDone?: number;
  checklistTotal?: number;
  /** Team queue: when it was given to the team, and which team. */
  queuedAt?: string | null;
  teamName?: string | null;
  /** Who gave the task (Loop "assigned by"). */
  createdById?: string | null;
  createdByName?: string | null;
}

export interface TaskDetailView extends TaskView {
  checklist?: ChecklistItemView[];
  subtasks?: TaskView[];
  comments?: CommentView[];
  attachments?: AttachmentView[];
  activity?: ActivityView[];
  credentials?: CredentialView[];
  canEdit?: string[];
  /** The client message the task was created from (PRD story: work from the exact request). */
  sourceMessage?: import('./api-types-inbox').MessageView | null;
  /** The billing request that bills this task (client's PM, Admin and Accounts only). */
  billing?: import('./api-types-billing').TaskBillingView | null;
}

export interface BoardColumnView {
  stageId: string;
  stageName: string;
  statusType: StatusType;
  phase: 'SETUP' | 'CYCLE';
  projects: ProjectView[];
}

/** One sidebar line per board: open projects in the viewer's scope. */
export interface BoardCountView {
  department: Department;
  open: number;
}

export interface BoardView {
  department: Department;
  pipelineVersion: number;
  columns: BoardColumnView[];
  /** Projects on this board the viewer may move to another stage. */
  movableIds: string[];
}

export interface Client360View {
  client: ClientView;
  contacts: ContactView[];
  projects: ProjectView[];
  openTasks: TaskView[];
  credentials: CredentialView[];
  /** Latest threads the viewer may see (Phase 1D). */
  communications: import('./api-types-inbox').ThreadSummaryView[];
  /** The viewer's billing requests for this client (Phase 1E). */
  billingRequests?: import('./api-types-billing').BillingRequestView[];
  renewals: ProjectView[];
}

/** The band at the top of My tasks. */
export interface TaskSummaryView {
  overdue: number;
  dueThisWeek: number;
  todo: number;
  queue: number;
  assigned: number;
}

export interface WorkLogView {
  id: string;
  userId: string;
  userName: string | null;
  date: string;
  clientId: string | null;
  clientName: string | null;
  projectId: string | null;
  taskId: string | null;
  title: string;
  notes: string | null;
  activityId: string | null;
  activityName: string | null;
  productId: string | null;
  productName: string | null;
  minutes: number;
  qty: number;
  statusType: 'ACTIVE' | 'DONE' | string;
  createdAt: string;
}

/** One row on the Clients list (Loop parity): open work, this month's progress and time spent. */
export interface ClientWorkView {
  clientId: string;
  /** Open tasks you can see on this client. */
  open: number;
  overdue: number;
  /** Tasks finished since the 1st of this month. */
  doneThisMonth: number;
  /** Minutes you logged on this client this month. */
  myMinutes: number;
  /** Last day anyone logged work on this client. */
  lastWorkedOn: string | null;
  /** Someone logged work or finished a task on it this month. */
  activeThisMonth: boolean;
  /** People with open tasks on it, at most four. */
  people: Array<{ id: string; name: string }>;
}

/** One day on the Daily Log strip. */
export interface MisDayView {
  date: string;
  minutes: number;
  entries: number;
  /** filled: 8 h or more; short: some time; missing: none on a working day; leave, holiday, weekend, future. */
  state: 'filled' | 'short' | 'missing' | 'leave' | 'half' | 'holiday' | 'weekend' | 'future';
  /** Minutes expected that day: 480, 240 on a half-day leave, 0 otherwise. */
  target: number;
  /** Leave the person marked themselves on the Daily Log; they may undo it. */
  ownMark: boolean;
}

export interface MisOptionsView {
  activities: Array<{ id: string; name: string }>;
  products: Array<{ id: string; name: string }>;
  /** Pre-selected product for the viewer's team. */
  defaultProductId: string | null;
  /** Client / project picker; empty for people without access to client names. */
  projects: Array<{ id: string; label: string }>;
}

/** Team MIS: who has filled it for the period. */
export interface MisPersonView {
  userId: string;
  name: string;
  teamName: string | null;
  entries: number;
  minutes: number;
  filledDays: number;
  missingDays: string[];
  shortDays: string[];
}

/** Who was reminded to fill their Daily Log. */
export interface MisRemindView {
  reminded: string[];
}

/** One priority on a Weekly Plan. */
export interface PlanItemView {
  id: string;
  userId: string;
  weekOf: string;
  /** Planned day, or null for any day this week. */
  day: string | null;
  projectId: string | null;
  clientName: string | null;
  title: string;
  /** Your own To do task for it (client priorities). */
  taskId: string | null;
  statusType: 'NOT_STARTED' | 'ACTIVE' | 'DONE' | string;
  /** done; wip: time logged, not done; missed: week over, nothing logged; open. */
  state: 'done' | 'wip' | 'missed' | 'open';
  /** Minutes in the MIS this week for this priority. */
  minutes: number;
  /** The next step handed to a team or person. */
  handoff: { taskId: string; toName: string; waiting: boolean; statusType: string } | null;
}

export interface MyPlanView {
  weekOf: string;
  /** Working days of the week, Monday first. */
  days: string[];
  /** Due date for "any day" priorities: the last working day. */
  lastDay: string;
  items: PlanItemView[];
  /** Open priorities left from last week. */
  leftLastWeek: number;
  /** Your open tasks due this week that are not in the plan. */
  dueNotPlanned: number;
}

export interface TeamPlanPersonView {
  userId: string;
  name: string;
  teamName: string | null;
  items: PlanItemView[];
}

// ---- Team dashboard (PRD 1.5 team dashboard, Loop parity) ----
/** Work logged in the week, plus assigned tasks as they stand now. */
export interface DashCountsView {
  minutes: number;
  entries: number;
  open: number;
  progress: number;
  waiting: number;
  /** Tasks finished in the week. */
  finished: number;
  overdue: number;
}

export interface DashTeamView {
  teamId: string;
  name: string;
  /** Tasks waiting in the team queue for someone to take them. */
  queued: number;
  counts: DashCountsView;
}

export interface DashTaskView {
  id: string;
  title: string;
  clientName: string | null;
  statusType: string;
  assigneeName: string | null;
  /** Team queue the task waits in, when nobody has taken it yet. */
  queueName: string | null;
  givenByName: string | null;
  dueDate: string | null;
  overdue: boolean;
  createdAt: string;
  completedAt: string | null;
  /** What happened to it in the week, e.g. "10 Dec Manoj: moved to Done". */
  updates: string[];
}

export interface DashPersonView {
  userId: string;
  name: string;
  teamName: string | null;
  counts: DashCountsView;
  todayMinutes: number;
  /** 480, or 240 on a half day; 0 when off today. */
  todayGoal: number;
  onLeave: boolean;
  /** What they are working on (an open task) or the last thing they logged. */
  now: { kind: 'task' | 'log'; title: string; clientName: string | null; date: string | null } | null;
  tasks: DashTaskView[];
  logs: WorkLogView[];
}

export interface TeamDashView {
  weekOf: string;
  lastDay: string;
  today: string;
  counts: DashCountsView;
  teams: DashTeamView[];
  people: DashPersonView[];
  /** With a team picked: tasks that team gave to other teams this week. */
  gaveOut: DashTaskView[];
}

// ---- Reminders (PRD 1.5 reminders, Loop parity) ----
export interface NudgeTaskView {
  id: string;
  title: string;
  clientName: string | null;
  dueDate: string | null;
  /** overdue, today, tomorrow, or later (also no due date). */
  when: 'overdue' | 'today' | 'tomorrow' | 'later';
}

/** What the Good morning card and the 10 am / 2 pm / 6 pm reminders need, for the signed-in person. */
export interface MyNudgesView {
  today: string;
  workingDay: boolean;
  onLeave: boolean;
  todayMinutes: number;
  todayGoal: number;
  /** The last working day before today you were not on leave. */
  prevDay: string;
  prevMinutes: number;
  prevGoal: number;
  hasPlan: boolean;
  /** Your open tasks, soonest due first. */
  tasks: NudgeTaskView[];
  openCount: number;
  /**
   * Tasks you gave someone else that are 3 or more days overdue. Left out for roles that do not see
   * the client directory (HR), so always treat it as possibly missing.
   */
  stuck?: Array<{ id: string; title: string; assigneeName: string; dueDate: string; daysLate: number }>;
  /** Team queues with tasks nobody took for over a day: your team, or every team for Admin. */
  staleQueues: Array<{ teamName: string; count: number; mine: boolean }>;
  /**
   * Content request day (the 5th and 25th, or the next working day): SEO and Advanced SEO teams are
   * asked what they need ('ask'); the Content team reviews what came in ('review'). Null on other days.
   */
  contentDay: { role: 'ask' | 'review'; requests: number } | null;
}
