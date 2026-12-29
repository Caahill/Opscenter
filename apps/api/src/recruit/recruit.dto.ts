// HR Recruitment DTOs (PRD 8). Every property names a row in packages/policy fields.ts.
import { defineDto } from '@opshub/policy';

export const RecruitSourceDto = defineDto('RecruitSource', {
  id: 'recruitSource.id',
  name: 'recruitSource.name',
  kind: 'recruitSource.kind',
  aliases: 'recruitSource.aliases',
  active: 'recruitSource.active',
});

export const RecruitDepartmentDto = defineDto('RecruitDepartment', {
  id: 'recruitDepartment.id',
  name: 'recruitDepartment.name',
  active: 'recruitDepartment.active',
});

export const RecruitOpeningDto = defineDto('RecruitOpening', {
  id: 'recruitOpening.id',
  title: 'recruitOpening.title',
  departmentId: 'recruitOpening.departmentId',
  departmentName: 'recruitOpening.departmentName',
  openSince: 'recruitOpening.openSince',
  status: 'recruitOpening.status',
});

export const RecruitSettingsDto = defineDto('RecruitSettings', {
  sources: 'recruitSettings.sources',
  departments: 'recruitSettings.departments',
  openings: 'recruitSettings.openings',
  owners: 'recruitSettings.owners',
});

export const RecruitRowDto = defineDto('RecruitRow', {
  id: 'recruitRow.id',
  candidateId: 'recruitRow.candidateId',
  name: 'recruitRow.name',
  phone: 'recruitRow.phone',
  position: 'recruitRow.position',
  department: 'recruitRow.department',
  source: 'recruitRow.source',
  receivedOn: 'recruitRow.receivedOn',
  stage: 'recruitRow.stage',
  callCount: 'recruitRow.callCount',
  lastOutcome: 'recruitRow.lastOutcome',
  lastContactedAt: 'recruitRow.lastContactedAt',
  nextFollowUpOn: 'recruitRow.nextFollowUpOn',
  ownerId: 'recruitRow.ownerId',
  ownerName: 'recruitRow.ownerName',
});

export const RecruitListDto = defineDto('RecruitList', {
  total: 'recruitList.total',
  page: 'recruitList.page',
  pageSize: 'recruitList.pageSize',
  items: 'recruitList.items',
});

export const RecruitCallDto = defineDto('RecruitCall', {
  id: 'recruitCall.id',
  calledAt: 'recruitCall.calledAt',
  outcome: 'recruitCall.outcome',
  interest: 'recruitCall.interest',
  notes: 'recruitCall.notes',
  expectedCtc: 'recruitCall.expectedCtc',
  noticePeriod: 'recruitCall.noticePeriod',
  nextFollowUpOn: 'recruitCall.nextFollowUpOn',
  byName: 'recruitCall.byName',
});

export const RecruitInterviewDto = defineDto('RecruitInterview', {
  id: 'recruitInterview.id',
  applicationId: 'recruitInterview.applicationId',
  candidateId: 'recruitInterview.candidateId',
  candidateName: 'recruitInterview.candidateName',
  position: 'recruitInterview.position',
  department: 'recruitInterview.department',
  round: 'recruitInterview.round',
  at: 'recruitInterview.at',
  interviewer: 'recruitInterview.interviewer',
  mode: 'recruitInterview.mode',
  durationMinutes: 'recruitInterview.durationMinutes',
  podSpaceId: 'recruitInterview.podSpaceId',
  podName: 'recruitInterview.podName',
  status: 'recruitInterview.status',
  feedback: 'recruitInterview.feedback',
  result: 'recruitInterview.result',
  rejectionReason: 'recruitInterview.rejectionReason',
});

export const RecruitEventDto = defineDto('RecruitEvent', {
  id: 'recruitEvent.id',
  at: 'recruitEvent.at',
  text: 'recruitEvent.text',
  byName: 'recruitEvent.byName',
});

export const ApplicationDto = defineDto('Application', {
  id: 'application.id',
  openingId: 'application.openingId',
  position: 'application.position',
  department: 'application.department',
  openSince: 'application.openSince',
  sourceId: 'application.sourceId',
  source: 'application.source',
  consultancy: 'application.consultancy',
  receivedOn: 'application.receivedOn',
  stage: 'application.stage',
  stageReason: 'application.stageReason',
  ownerId: 'application.ownerId',
  ownerName: 'application.ownerName',
  nextFollowUpOn: 'application.nextFollowUpOn',
  taskGivenOn: 'application.taskGivenOn',
  taskDueOn: 'application.taskDueOn',
  taskSubmittedOn: 'application.taskSubmittedOn',
  taskFeedback: 'application.taskFeedback',
  decision: 'application.decision',
  decisionTakenOn: 'application.decisionTakenOn',
  decisionConveyedOn: 'application.decisionConveyedOn',
  candidateConfirmed: 'application.candidateConfirmed',
  offerGivenOn: 'application.offerGivenOn',
  ctcOffered: 'application.ctcOffered',
  currency: 'application.currency',
  negotiation: 'application.negotiation',
  offerConfirmedOn: 'application.offerConfirmedOn',
  joiningOn: 'application.joiningOn',
  agencyCharges: 'application.agencyCharges',
  calls: 'application.calls',
  interviews: 'application.interviews',
  events: 'application.events',
});

export const CandidateDto = defineDto('Candidate', {
  id: 'candidate.id',
  name: 'candidate.name',
  phone: 'candidate.phone',
  email: 'candidate.email',
  location: 'candidate.location',
  currentCtc: 'candidate.currentCtc',
  expectedCtc: 'candidate.expectedCtc',
  noticePeriod: 'candidate.noticePeriod',
  createdAt: 'candidate.createdAt',
  files: 'candidate.files',
  applications: 'candidate.applications',
});

export const CandidateAddedDto = defineDto('CandidateAdded', {
  created: 'candidateAdded.created',
  candidateId: 'candidateAdded.candidateId',
  existing: 'candidateAdded.existing',
});

export const PossibleDuplicateDto = defineDto('PossibleDuplicate', {
  name: 'possibleDuplicate.name',
  people: 'possibleDuplicate.people',
});

export const RecruitReminderDto = defineDto('RecruitReminder', {
  applicationId: 'recruitReminder.applicationId',
  candidateId: 'recruitReminder.candidateId',
  candidateName: 'recruitReminder.candidateName',
  position: 'recruitReminder.position',
  kind: 'recruitReminder.kind',
  anchor: 'recruitReminder.anchor',
  dueOn: 'recruitReminder.dueOn',
  when: 'recruitReminder.when',
  ownerName: 'recruitReminder.ownerName',
});

export const RecruitImportDto = defineDto('RecruitImport', {
  headers: 'recruitImport.headers',
  mapping: 'recruitImport.mapping',
  rows: 'recruitImport.rows',
  fresh: 'recruitImport.fresh',
  duplicates: 'recruitImport.duplicates',
  invalid: 'recruitImport.invalid',
  problems: 'recruitImport.problems',
  imported: 'recruitImport.imported',
});

export const RecruitMisDto = defineDto('RecruitMis', {
  totals: 'recruitMis.totals',
  agencyCharges: 'recruitMis.agencyCharges',
  currency: 'recruitMis.currency',
  byStage: 'recruitMis.byStage',
  bySource: 'recruitMis.bySource',
  byPosition: 'recruitMis.byPosition',
  byConsultancy: 'recruitMis.byConsultancy',
  rejectionReasons: 'recruitMis.rejectionReasons',
  interviewsByRound: 'recruitMis.interviewsByRound',
  interviewsByInterviewer: 'recruitMis.interviewsByInterviewer',
  interviewsByPosition: 'recruitMis.interviewsByPosition',
  interviewsByDepartment: 'recruitMis.interviewsByDepartment',
  resumesByDay: 'recruitMis.resumesByDay',
  resumesByMonth: 'recruitMis.resumesByMonth',
  resumesBySource: 'recruitMis.resumesBySource',
  resumesByPosition: 'recruitMis.resumesByPosition',
  resumesByDepartment: 'recruitMis.resumesByDepartment',
});
