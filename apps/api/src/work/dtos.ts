// Phase 1B response DTOs and mappers. Every property names a row in packages/policy fields.ts.
import type {
  ActivityLog,
  Attachment,
  ChecklistItem,
  Client,
  Contact,
  Credential,
  CredentialGrant,
  Package,
  Pipeline,
  Project,
  Stage,
  Task,
  TaskComment,
} from '@opshub/db';
import { alt, defineDto, label, present, type Presentable } from '@opshub/policy';
import { buildTimeline, reportStatus, type TimelinePlanInput } from '@opshub/shared';

/** Today in India (reports are due on SySpree's working day). */
const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
import type { CryptoService } from '../crypto/crypto.service';

type Names = Map<string, string>;

export const ClientDto = defineDto('Client', {
  id: 'client.id',
  companyName: 'client.companyName',
  website: 'client.website',
  market: 'client.market',
  status: 'client.status',
  pmId: 'client.pmId',
  pmName: 'client.pmName',
  salesOwnerId: 'client.salesOwnerId',
  tags: 'client.tags',
  createdAt: 'client.createdAt',
  projectCount: 'client.projectCount',
  contractValue: 'client.contractValue',
  taxId: 'client.taxId',
  billingAddress: 'client.billingAddress',
  emailDomains: 'client.emailDomains',
});

export function presentClient(c: Client & { _count?: { projects: number } }, names: Names, crypto: CryptoService) {
  return present(
    ClientDto,
    {
      id: c.id,
      companyName: c.companyName,
      website: c.website,
      market: c.market,
      status: c.status,
      pmId: c.pmId,
      pmName: names.get(c.pmId) ?? null,
      salesOwnerId: c.salesOwnerId,
      tags: c.tags,
      createdAt: c.createdAt,
      projectCount: c._count?.projects ?? null,
      contractValue: c.contractValue,
      taxId: c.taxIdEnc ? alt({ full: () => crypto.decryptWith('pii', c.taxIdEnc!, `client:${c.id}`) }) : null,
      billingAddress: c.billingAddressEnc ? alt({ full: () => crypto.decryptWith('pii', c.billingAddressEnc!, `client:${c.id}`) }) : null,
      emailDomains: c.emailDomains,
    },
    { clientPmId: c.pmId, entityId: c.id },
  );
}

export const ContactDto = defineDto('Contact', {
  id: 'contact.id',
  clientId: 'contact.clientId',
  role: 'contact.role',
  label: 'contact.label',
  name: 'contact.name',
  email: 'contact.email',
  phone: 'contact.phone',
});

export function presentContact(c: Contact, client: Pick<Client, 'companyName' | 'pmId'>, crypto: CryptoService) {
  const display = label(client.companyName, c.label);
  const open = (enc: Uint8Array | null) =>
    enc ? alt({ full: () => crypto.decrypt({ ciphertext: enc, keyId: c.keyId }, `contact:${c.id}`) }) : null;
  return present(
    ContactDto,
    {
      id: c.id,
      clientId: c.clientId,
      role: c.role,
      label: display,
      name: alt({ full: () => crypto.decrypt({ ciphertext: c.nameEnc, keyId: c.keyId }, `contact:${c.id}`) }),
      email: open(c.emailEnc),
      phone: open(c.phoneEnc),
    },
    { clientPmId: client.pmId, contactRole: c.role, entityId: c.id, label: display },
  );
}

export const GrantDto = defineDto('CredentialGrant', {
  id: 'grant.id',
  userId: 'grant.userId',
  userName: 'grant.userName',
  taskId: 'grant.taskId',
  taskTitle: 'grant.taskTitle',
  expiresAt: 'grant.expiresAt',
  revokedAt: 'grant.revokedAt',
});

export const CredentialDto = defineDto('Credential', {
  id: 'credential.id',
  clientId: 'credential.clientId',
  system: 'credential.system',
  label: 'credential.label',
  grants: 'credential.grants',
});

export function presentCredential(
  c: Credential & { grants: Array<CredentialGrant & { taskTitle?: string | null }> },
  clientPmId: string,
  names: Names,
) {
  return present(
    CredentialDto,
    {
      id: c.id,
      clientId: c.clientId,
      system: c.system,
      label: c.label,
      grants: c.grants.map((g) =>
        present(
          GrantDto,
          {
            id: g.id,
            userId: g.userId,
            userName: names.get(g.userId) ?? null,
            taskId: g.taskId,
            taskTitle: g.taskTitle ?? null,
            expiresAt: g.expiresAt,
            revokedAt: g.revokedAt,
          },
          { clientPmId },
        ),
      ),
    },
    { clientPmId, entityId: c.id },
  );
}

export const CredentialRevealDto = defineDto('Credential', {
  username: 'credentialReveal.username',
  password: 'credentialReveal.password',
  notes: 'credentialReveal.notes',
});

export const StageDto = defineDto('Stage', {
  id: 'stage.id',
  name: 'stage.name',
  order: 'stage.order',
  statusType: 'stage.statusType',
  phase: 'stage.phase',
  slaDays: 'stage.slaDays',
  checklist: 'stage.checklist',
});

export const presentStage = (s: Stage) =>
  present(StageDto, {
    id: s.id,
    name: s.name,
    order: s.order,
    statusType: s.statusType,
    phase: s.phase,
    slaDays: s.slaDays,
    checklist: s.checklist,
  });

export const PipelineDto = defineDto('Pipeline', {
  id: 'pipeline.id',
  department: 'pipeline.department',
  version: 'pipeline.version',
  active: 'pipeline.active',
  stages: 'pipeline.stages',
  projectCount: 'pipeline.projectCount',
});

export const presentPipeline = (p: Pipeline & { stages: Stage[] }, projectCount: number) =>
  present(PipelineDto, {
    id: p.id,
    department: p.department,
    version: p.version,
    active: p.active,
    stages: [...p.stages].sort((a, b) => a.order - b.order).map(presentStage),
    projectCount,
  });

export const PackageDto = defineDto('Package', {
  id: 'package.id',
  department: 'package.department',
  name: 'package.name',
  setupTasks: 'package.setupTasks',
  cycleTasks: 'package.cycleTasks',
  monthlyHours: 'package.monthlyHours',
  active: 'package.active',
});

export const presentPackage = (p: Package) =>
  present(PackageDto, {
    id: p.id,
    department: p.department,
    name: p.name,
    setupTasks: p.setupTasks,
    cycleTasks: p.cycleTasks,
    monthlyHours: p.monthlyHours,
    active: p.active,
  });

export const ProjectDto = defineDto('Project', {
  id: 'project.id',
  clientId: 'project.clientId',
  clientName: 'project.clientName',
  clientWebsite: 'project.clientWebsite',
  department: 'project.department',
  pipelineId: 'project.pipelineId',
  stageId: 'project.stageId',
  stageName: 'project.stageName',
  stageOrder: 'project.stageOrder',
  stagePhase: 'project.stagePhase',
  packageId: 'project.packageId',
  packageName: 'project.packageName',
  type: 'project.type',
  statusType: 'project.statusType',
  startDate: 'project.startDate',
  endDate: 'project.endDate',
  renewalDate: 'project.renewalDate',
  cycleDay: 'project.cycleDay',
  health: 'project.health',
  holdReason: 'project.holdReason',
  stopReason: 'project.stopReason',
  stopNote: 'project.stopNote',
  pmId: 'project.pmId',
  pmName: 'project.pmName',
  teamId: 'project.teamId',
  teamName: 'project.teamName',
  parentProjectId: 'project.parentProjectId',
  stageEnteredAt: 'project.stageEnteredAt',
  createdAt: 'project.createdAt',
  openTaskCount: 'project.openTaskCount',
  overdueTaskCount: 'project.overdueTaskCount',
  value: 'project.value',
  billingCycle: 'project.billingCycle',
  packageDetails: 'project.packageDetails',
  duration: 'project.duration',
  memberSendEnabled: 'project.memberSendEnabled',
});

export type ProjectRow = Project & {
  client: Pick<Client, 'companyName' | 'pmId'> & { website?: string | null };
  stage: Stage;
  team: { name: string } | null;
  package: { name: string } | null;
};

export interface ProjectCounts {
  open: Map<string, number>;
  overdue: Map<string, number>;
}

function projectData(p: ProjectRow, names: Names, counts?: ProjectCounts) {
  return {
    id: p.id,
    clientId: p.clientId,
    clientName: p.client.companyName,
    clientWebsite: p.client.website ?? null,
    department: p.department,
    pipelineId: p.pipelineId,
    stageId: p.stageId,
    stageName: p.stage.name,
    stageOrder: p.stage.order,
    stagePhase: p.stage.phase,
    packageId: p.packageId,
    packageName: p.package?.name ?? null,
    type: p.type,
    statusType: p.statusType,
    startDate: p.startDate,
    endDate: p.endDate,
    renewalDate: p.renewalDate,
    cycleDay: p.cycleDay,
    health: p.health,
    holdReason: p.holdReason,
    stopReason: p.stopReason,
    stopNote: p.stopNote,
    pmId: p.pmId,
    pmName: names.get(p.pmId) ?? null,
    teamId: p.teamId,
    teamName: p.team?.name ?? null,
    parentProjectId: p.parentProjectId,
    stageEnteredAt: p.stageEnteredAt,
    createdAt: p.createdAt,
    openTaskCount: counts?.open.get(p.id) ?? null,
    overdueTaskCount: counts?.overdue.get(p.id) ?? null,
    value: p.value,
    billingCycle: p.billingCycle,
    packageDetails: p.packageDetails,
    duration: p.duration,
    memberSendEnabled: p.memberSendEnabled,
  };
}

/** Project value is PM-only on projects where the viewer is the project's assigned PM. */
export const presentProject = (p: ProjectRow, names: Names, counts?: ProjectCounts) =>
  present(ProjectDto, projectData(p, names, counts), { clientPmId: p.pmId, entityId: p.id });

export const ProjectDetailDto = defineDto('Project', {
  ...ProjectDto.fields,
  stages: 'project.stages',
  timeline: 'project.timeline',
  timelineDays: 'project.timelineDays',
  timelinePlan: 'project.timelinePlan',
  reportFrequency: 'project.reportFrequency',
  reportDay: 'project.reportDay',
  report: 'project.report',
  checklist: 'project.checklist',
  tasks: 'project.tasks',
  attachments: 'project.attachments',
  activity: 'project.activity',
  related: 'project.related',
});

export function presentProjectDetail(
  p: ProjectRow,
  names: Names,
  counts: ProjectCounts,
  parts: { stages: Stage[]; checklist: ChecklistItem[]; tasks: Presentable[]; attachments: Presentable[]; activity: Presentable[]; related: Presentable[] },
) {
  return present(
    ProjectDetailDto,
    {
      ...projectData(p, names, counts),
      stages: parts.stages.map(presentStage),
      timelineDays: p.timelineDays,
      timelinePlan: (p.timelinePlan as TimelinePlanInput | null) ?? null,
      timeline: buildTimeline({
        days: p.timelineDays,
        plan: (p.timelinePlan as TimelinePlanInput | null) ?? null,
        start: p.startDate ?? p.createdAt,
        stages: parts.stages,
        currentStageId: p.stageId,
      }),
      reportFrequency: p.reportFrequency,
      reportDay: p.reportDay,
      report: p.reportFrequency && p.reportDay ? reportStatus(p.reportFrequency, p.reportDay, istToday(), p.reportSentFor) : null,
      checklist: parts.checklist.map(presentChecklistItem),
      tasks: parts.tasks,
      attachments: parts.attachments,
      activity: parts.activity,
      related: parts.related,
    },
    { clientPmId: p.pmId, entityId: p.id },
  );
}

export const ChecklistItemDto = defineDto('ChecklistItem', {
  id: 'checklistItem.id',
  text: 'checklistItem.text',
  done: 'checklistItem.done',
  ownerRole: 'checklistItem.ownerRole',
  stageId: 'checklistItem.stageId',
});

export const presentChecklistItem = (c: ChecklistItem) =>
  present(ChecklistItemDto, { id: c.id, text: c.text, done: c.done, ownerRole: c.ownerRole, stageId: c.stageId });

export const TaskDto = defineDto('Task', {
  id: 'task.id',
  projectId: 'task.projectId',
  clientId: 'task.clientId',
  clientName: 'task.clientName',
  department: 'task.department',
  stageId: 'task.stageId',
  parentTaskId: 'task.parentTaskId',
  title: 'task.title',
  type: 'task.type',
  description: 'task.description',
  assigneeId: 'task.assigneeId',
  assigneeName: 'task.assigneeName',
  teamId: 'task.teamId',
  priority: 'task.priority',
  dueDate: 'task.dueDate',
  plannedDate: 'task.plannedDate',
  estimateH: 'task.estimateH',
  progressPct: 'task.progressPct',
  statusType: 'task.statusType',
  billable: 'task.billable',
  billableConfirmed: 'task.billableConfirmed',
  source: 'task.source',
  cycleMonth: 'task.cycleMonth',
  dependsOnId: 'task.dependsOnId',
  createdAt: 'task.createdAt',
  completedAt: 'task.completedAt',
  subtaskCount: 'task.subtaskCount',
  checklistDone: 'task.checklistDone',
  checklistTotal: 'task.checklistTotal',
  queuedAt: 'task.queuedAt',
  teamName: 'task.teamName',
  createdById: 'task.createdById',
  createdByName: 'task.createdByName',
});

export const TaskSummaryDto = defineDto('TaskSummary', {
  overdue: 'taskSummary.overdue',
  dueThisWeek: 'taskSummary.dueThisWeek',
  todo: 'taskSummary.todo',
  queue: 'taskSummary.queue',
  assigned: 'taskSummary.assigned',
});

export const TaskProjectOptionDto = defineDto('TaskProjectOption', {
  id: 'taskProjectOption.id',
  department: 'taskProjectOption.department',
  label: 'taskProjectOption.label',
});

export type TaskRow = Task & {
  project: Pick<Project, 'clientId' | 'department' | 'pmId'> & { client: { companyName: string } };
  assignee?: { name: string } | null;
};

export interface TaskCounts {
  subtasks: Map<string, number>;
  checklistDone: Map<string, number>;
  checklistTotal: Map<string, number>;
  /** User and team names for "assigned by" and the team queue; left out where not needed. */
  userNames?: Map<string, string>;
  teamNames?: Map<string, string>;
}

function taskData(t: TaskRow, counts?: TaskCounts) {
  return {
    id: t.id,
    projectId: t.projectId,
    clientId: t.project.clientId,
    clientName: t.project.client.companyName,
    department: t.project.department,
    stageId: t.stageId,
    parentTaskId: t.parentTaskId,
    title: t.title,
    type: t.type,
    description: t.description,
    assigneeId: t.assigneeId,
    assigneeName: t.assignee?.name ?? null,
    teamId: t.teamId,
    priority: t.priority,
    dueDate: t.dueDate,
    plannedDate: t.plannedDate,
    estimateH: t.estimateH,
    progressPct: t.progressPct,
    statusType: t.statusType,
    billable: t.billable,
    billableConfirmed: t.billableConfirmed,
    source: t.source,
    cycleMonth: t.cycleMonth,
    dependsOnId: t.dependsOnId,
    createdAt: t.createdAt,
    completedAt: t.completedAt,
    subtaskCount: counts?.subtasks.get(t.id) ?? 0,
    checklistDone: counts?.checklistDone.get(t.id) ?? 0,
    checklistTotal: counts?.checklistTotal.get(t.id) ?? 0,
    queuedAt: t.queuedAt,
    teamName: t.teamId ? (counts?.teamNames?.get(t.teamId) ?? null) : null,
    createdById: t.createdById,
    createdByName: t.createdById ? (counts?.userNames?.get(t.createdById) ?? null) : null,
  };
}

export const presentTask = (t: TaskRow, counts?: TaskCounts) =>
  present(TaskDto, taskData(t, counts), { clientPmId: t.project.pmId, entityId: t.id });

export const TaskDetailDto = defineDto('Task', {
  ...TaskDto.fields,
  checklist: 'task.checklist',
  subtasks: 'task.subtasks',
  comments: 'task.comments',
  attachments: 'task.attachments',
  activity: 'task.activity',
  credentials: 'task.credentials',
  canEdit: 'task.canEdit',
  sourceMessage: 'task.sourceMessage',
  billing: 'task.billing',
});

export function presentTaskDetail(
  t: TaskRow,
  counts: TaskCounts,
  parts: {
    checklist: ChecklistItem[];
    subtasks: Presentable[];
    comments: Presentable[];
    attachments: Presentable[];
    activity: Presentable[];
    credentials: Presentable[];
    canEdit: string[];
    sourceMessage: Presentable | null;
    billing: { requestId: string; status: string } | null;
  },
) {
  return present(
    TaskDetailDto,
    { ...taskData(t, counts), ...parts, checklist: parts.checklist.map(presentChecklistItem) },
    { clientPmId: t.project.pmId, entityId: t.id },
  );
}

export const CommentDto = defineDto('TaskComment', {
  id: 'comment.id',
  authorId: 'comment.authorId',
  authorName: 'comment.authorName',
  body: 'comment.body',
  createdAt: 'comment.createdAt',
});

export const presentComment = (c: TaskComment, names: Names) =>
  present(CommentDto, { id: c.id, authorId: c.authorId, authorName: names.get(c.authorId) ?? null, body: c.body, createdAt: c.createdAt });

export const AttachmentDto = defineDto('Attachment', {
  id: 'attachment.id',
  taskId: 'attachment.taskId',
  stageId: 'attachment.stageId',
  fileName: 'attachment.fileName',
  contentType: 'attachment.contentType',
  size: 'attachment.size',
  source: 'attachment.source',
  uploadedByName: 'attachment.uploadedByName',
  createdAt: 'attachment.createdAt',
});

export const presentAttachment = (a: Attachment, names: Names) =>
  present(AttachmentDto, {
    id: a.id,
    taskId: a.taskId,
    stageId: a.stageId,
    fileName: a.fileName,
    contentType: a.contentType,
    size: a.size,
    source: a.source,
    uploadedByName: a.uploadedById ? (names.get(a.uploadedById) ?? null) : null,
    createdAt: a.createdAt,
  });

export const ActivityDto = defineDto('ActivityLog', {
  id: 'activity.id',
  kind: 'activity.kind',
  actorName: 'activity.actorName',
  from: 'activity.from',
  to: 'activity.to',
  at: 'activity.at',
});

export const presentActivity = (a: ActivityLog, names: Names) =>
  present(ActivityDto, { id: a.id, kind: a.kind, actorName: a.actorId ? (names.get(a.actorId) ?? null) : null, from: a.from, to: a.to, at: a.at });

export const BoardColumnDto = defineDto('BoardColumn', {
  stageId: 'boardColumn.stageId',
  stageName: 'boardColumn.stageName',
  statusType: 'boardColumn.statusType',
  phase: 'boardColumn.phase',
  projects: 'boardColumn.projects',
});

export const BoardCountDto = defineDto('BoardCount', {
  department: 'boardCount.department',
  open: 'boardCount.open',
});

export const BoardDto = defineDto('Board', {
  department: 'board.department',
  pipelineVersion: 'board.pipelineVersion',
  columns: 'board.columns',
  movableIds: 'board.movableIds',
});

export const Client360Dto = defineDto('Client', {
  client: 'client360.client',
  contacts: 'client360.contacts',
  projects: 'client360.projects',
  openTasks: 'client360.openTasks',
  credentials: 'client360.credentials',
  communications: 'client360.communications',
  billingRequests: 'client360.billingRequests',
  renewals: 'client360.renewals',
});

// ---- Daily Log and MIS (PRD 1.5 daily log) ----
export const WorkLogDto = defineDto('WorkLog', {
  id: 'workLog.id',
  userId: 'workLog.userId',
  userName: 'workLog.userName',
  date: 'workLog.date',
  clientId: 'workLog.clientId',
  clientName: 'workLog.clientName',
  projectId: 'workLog.projectId',
  taskId: 'workLog.taskId',
  title: 'workLog.title',
  notes: 'workLog.notes',
  activityId: 'workLog.activityId',
  activityName: 'workLog.activityName',
  productId: 'workLog.productId',
  productName: 'workLog.productName',
  minutes: 'workLog.minutes',
  qty: 'workLog.qty',
  statusType: 'workLog.statusType',
  createdAt: 'workLog.createdAt',
});

export const WorkLogResultDto = defineDto('WorkLogResult', {
  entry: 'workLogResult.entry',
  taskId: 'workLogResult.taskId',
  taskStatus: 'workLogResult.taskStatus',
  note: 'workLogResult.note',
});

export const MisDayDto = defineDto('MisDay', {
  date: 'misDay.date',
  minutes: 'misDay.minutes',
  entries: 'misDay.entries',
  state: 'misDay.state',
  target: 'misDay.target',
  ownMark: 'misDay.ownMark',
});

export const MisOptionsDto = defineDto('MisOptions', {
  activities: 'misOptions.activities',
  products: 'misOptions.products',
  defaultProductId: 'misOptions.defaultProductId',
  projects: 'misOptions.projects',
});

export const MisPersonDto = defineDto('MisPerson', {
  userId: 'misPerson.userId',
  name: 'misPerson.name',
  teamName: 'misPerson.teamName',
  entries: 'misPerson.entries',
  minutes: 'misPerson.minutes',
  filledDays: 'misPerson.filledDays',
  missingDays: 'misPerson.missingDays',
  shortDays: 'misPerson.shortDays',
});

export const MisRemindDto = defineDto('MisRemind', { reminded: 'misRemind.reminded' });

export const MisTeamDto = defineDto('MisTeam', {
  people: 'misTeam.people',
  entries: 'misTeam.entries',
});

// ---- Weekly Plan (PRD 1.5 weekly plan) ----
export const PlanItemDto = defineDto('PlanItem', {
  id: 'planItem.id',
  userId: 'planItem.userId',
  weekOf: 'planItem.weekOf',
  day: 'planItem.day',
  projectId: 'planItem.projectId',
  clientName: 'planItem.clientName',
  title: 'planItem.title',
  taskId: 'planItem.taskId',
  statusType: 'planItem.statusType',
  state: 'planItem.state',
  minutes: 'planItem.minutes',
  handoff: 'planItem.handoff',
});

export const MyPlanDto = defineDto('MyPlan', {
  weekOf: 'myPlan.weekOf',
  days: 'myPlan.days',
  lastDay: 'myPlan.lastDay',
  items: 'myPlan.items',
  leftLastWeek: 'myPlan.leftLastWeek',
  dueNotPlanned: 'myPlan.dueNotPlanned',
});

export const TeamPlanPersonDto = defineDto('TeamPlanPerson', {
  userId: 'teamPlanPerson.userId',
  name: 'teamPlanPerson.name',
  teamName: 'teamPlanPerson.teamName',
  items: 'teamPlanPerson.items',
});

// ---- Clients list work numbers (PRD 1.5, Loop parity) ----
export const ClientWorkDto = defineDto('ClientWork', {
  clientId: 'clientWork.clientId',
  open: 'clientWork.open',
  overdue: 'clientWork.overdue',
  doneThisMonth: 'clientWork.doneThisMonth',
  myMinutes: 'clientWork.myMinutes',
  lastWorkedOn: 'clientWork.lastWorkedOn',
  activeThisMonth: 'clientWork.activeThisMonth',
  people: 'clientWork.people',
});

// ---- Team dashboard (PRD 1.5 team dashboard) ----
export const DashCountsDto = defineDto('DashCounts', {
  minutes: 'dashCounts.minutes',
  entries: 'dashCounts.entries',
  open: 'dashCounts.open',
  progress: 'dashCounts.progress',
  waiting: 'dashCounts.waiting',
  finished: 'dashCounts.finished',
  overdue: 'dashCounts.overdue',
});

export const DashTeamDto = defineDto('DashTeam', {
  teamId: 'dashTeam.teamId',
  name: 'dashTeam.name',
  queued: 'dashTeam.queued',
  counts: 'dashTeam.counts',
});

export const DashTaskDto = defineDto('DashTask', {
  id: 'dashTask.id',
  title: 'dashTask.title',
  clientName: 'dashTask.clientName',
  statusType: 'dashTask.statusType',
  assigneeName: 'dashTask.assigneeName',
  queueName: 'dashTask.queueName',
  givenByName: 'dashTask.givenByName',
  dueDate: 'dashTask.dueDate',
  overdue: 'dashTask.overdue',
  createdAt: 'dashTask.createdAt',
  completedAt: 'dashTask.completedAt',
  updates: 'dashTask.updates',
});

export const DashPersonDto = defineDto('DashPerson', {
  userId: 'dashPerson.userId',
  name: 'dashPerson.name',
  teamName: 'dashPerson.teamName',
  counts: 'dashPerson.counts',
  todayMinutes: 'dashPerson.todayMinutes',
  todayGoal: 'dashPerson.todayGoal',
  onLeave: 'dashPerson.onLeave',
  now: 'dashPerson.now',
  tasks: 'dashPerson.tasks',
  logs: 'dashPerson.logs',
});

export const TeamDashDto = defineDto('TeamDash', {
  weekOf: 'teamDash.weekOf',
  lastDay: 'teamDash.lastDay',
  today: 'teamDash.today',
  counts: 'teamDash.counts',
  teams: 'teamDash.teams',
  people: 'teamDash.people',
  gaveOut: 'teamDash.gaveOut',
});

// ---- Reminders (PRD 1.5 reminders) ----
export const NudgeTaskDto = defineDto('NudgeTask', {
  id: 'nudgeTask.id',
  title: 'nudgeTask.title',
  clientName: 'nudgeTask.clientName',
  dueDate: 'nudgeTask.dueDate',
  when: 'nudgeTask.when',
});

export const MyNudgesDto = defineDto('MyNudges', {
  today: 'myNudges.today',
  workingDay: 'myNudges.workingDay',
  onLeave: 'myNudges.onLeave',
  todayMinutes: 'myNudges.todayMinutes',
  todayGoal: 'myNudges.todayGoal',
  prevDay: 'myNudges.prevDay',
  prevMinutes: 'myNudges.prevMinutes',
  prevGoal: 'myNudges.prevGoal',
  hasPlan: 'myNudges.hasPlan',
  tasks: 'myNudges.tasks',
  openCount: 'myNudges.openCount',
  stuck: 'myNudges.stuck',
  staleQueues: 'myNudges.staleQueues',
  contentDay: 'myNudges.contentDay',
});
