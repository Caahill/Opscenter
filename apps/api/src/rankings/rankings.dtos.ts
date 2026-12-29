// Ranking dashboard DTOs (PRD 6.4). Field rules: packages/policy/src/fields.ts, rankingSummary.* and rankingDetail.*.
import { defineDto } from '@opshub/policy';

export const RankingSummaryDto = defineDto('RankingSummary', {
  checkId: 'rankingSummary.checkId',
  clientId: 'rankingSummary.clientId',
  clientName: 'rankingSummary.clientName',
  department: 'rankingSummary.department',
  checkedOn: 'rankingSummary.checkedOn',
  baselineOn: 'rankingSummary.baselineOn',
  reportSentAt: 'rankingSummary.reportSentAt',
  keywords: 'rankingSummary.keywords',
  top3: 'rankingSummary.top3',
  top10: 'rankingSummary.top10',
  notRanking: 'rankingSummary.notRanking',
  improved: 'rankingSummary.improved',
  declined: 'rankingSummary.declined',
  unchanged: 'rankingSummary.unchanged',
  averagePosition: 'rankingSummary.averagePosition',
});

export const RankingDetailDto = defineDto('RankingDetail', {
  summary: 'rankingDetail.summary',
  keywordRows: 'rankingDetail.keywordRows',
  history: 'rankingDetail.history',
});

export const RankingRunDto = defineDto('RankingRun', {
  checkId: 'rankingRun.checkId',
  clientId: 'rankingRun.clientId',
  clientName: 'rankingRun.clientName',
  department: 'rankingRun.department',
  checkedOn: 'rankingRun.checkedOn',
  keywords: 'rankingRun.keywords',
  top10: 'rankingRun.top10',
  improved: 'rankingRun.improved',
  declined: 'rankingRun.declined',
  reportSentAt: 'rankingRun.reportSentAt',
});

export const RankingRunDetailDto = defineDto('RankingRunDetail', {
  run: 'rankingRunDetail.run',
  keywordRows: 'rankingRunDetail.keywordRows',
  source: 'rankingRunDetail.source',
  queueRunId: 'rankingRunDetail.queueRunId',
  failedRows: 'rankingRunDetail.failedRows',
  busy: 'rankingRunDetail.busy',
  reportId: 'rankingRunDetail.reportId',
  reportStatus: 'rankingRunDetail.reportStatus',
  verifiedFilename: 'rankingRunDetail.verifiedFilename',
});

export const RankingOverviewDto = defineDto('RankingOverview', {
  clients: 'rankingOverview.clients',
  runs: 'rankingOverview.runs',
  improved: 'rankingOverview.improved',
  declined: 'rankingOverview.declined',
  unchanged: 'rankingOverview.unchanged',
  keywords: 'rankingOverview.keywords',
  top3: 'rankingOverview.top3',
  top10: 'rankingOverview.top10',
  notRanking: 'rankingOverview.notRanking',
  averagePosition: 'rankingOverview.averagePosition',
  daily: 'rankingOverview.daily',
  recentRuns: 'rankingOverview.recentRuns',
});

export const RankingReportRowDto = defineDto('RankingReportRow', {
  checkId: 'rankingReportRow.checkId',
  reportId: 'rankingReportRow.reportId',
  clientId: 'rankingReportRow.clientId',
  clientName: 'rankingReportRow.clientName',
  department: 'rankingReportRow.department',
  checkedOn: 'rankingReportRow.checkedOn',
  status: 'rankingReportRow.status',
  sentAt: 'rankingReportRow.sentAt',
});

export const RankingReportDto = defineDto('RankingReport', {
  id: 'rankingReport.id',
  checkId: 'rankingReport.checkId',
  clientId: 'rankingReport.clientId',
  clientName: 'rankingReport.clientName',
  department: 'rankingReport.department',
  checkedOn: 'rankingReport.checkedOn',
  periodStart: 'rankingReport.periodStart',
  periodEnd: 'rankingReport.periodEnd',
  variant: 'rankingReport.variant',
  subject: 'rankingReport.subject',
  body: 'rankingReport.body',
  contactIds: 'rankingReport.contactIds',
  ccContactIds: 'rankingReport.ccContactIds',
  status: 'rankingReport.status',
  sendCount: 'rankingReport.sendCount',
  sentManually: 'rankingReport.sentManually',
  compareOptions: 'rankingReport.compareOptions',
  sentAt: 'rankingReport.sentAt',
  sentByName: 'rankingReport.sentByName',
  communicationId: 'rankingReport.communicationId',
  attachmentName: 'rankingReport.attachmentName',
  attachRanking: 'rankingReport.attachRanking',
  consolidated: 'rankingReport.consolidated',
  files: 'rankingReport.files',
  recipients: 'rankingReport.recipients',
});

export const RankingReportFileDto = defineDto('RankingReportFile', {
  id: 'rankingReportFile.id',
  fileName: 'rankingReportFile.fileName',
  contentType: 'rankingReportFile.contentType',
  size: 'rankingReportFile.size',
  createdAt: 'rankingReportFile.createdAt',
});

export const ConsolidatedHistoryDto = defineDto('ConsolidatedHistory', {
  fileName: 'consolidatedHistory.fileName',
  newestOn: 'consolidatedHistory.newestOn',
  dateColumns: 'consolidatedHistory.dateColumns',
  keywordCount: 'consolidatedHistory.keywordCount',
  source: 'consolidatedHistory.source',
  updatedAt: 'consolidatedHistory.updatedAt',
});

export const ConsolidatedInfoDto = defineDto('ConsolidatedInfo', {
  enabled: 'consolidatedInfo.enabled',
  ready: 'consolidatedInfo.ready',
  error: 'consolidatedInfo.error',
  fileName: 'consolidatedInfo.fileName',
  newColumnLabel: 'consolidatedInfo.newColumnLabel',
  dateColumns: 'consolidatedInfo.dateColumns',
  keywordCount: 'consolidatedInfo.keywordCount',
  added: 'consolidatedInfo.added',
  dropped: 'consolidatedInfo.dropped',
  history: 'consolidatedInfo.history',
});

export const FilePreviewDto = defineDto('FilePreview', { sheets: 'filePreview.sheets' });

export const RankingSlotDto = defineDto('RankingSlot', {
  id: 'rankingSlot.id',
  department: 'rankingSlot.department',
  own: 'rankingSlot.own',
  startsAt: 'rankingSlot.startsAt',
  durationMinutes: 'rankingSlot.durationMinutes',
  repeatDays: 'rankingSlot.repeatDays',
  state: 'rankingSlot.state',
  allClients: 'rankingSlot.allClients',
  clients: 'rankingSlot.clients',
  clientCount: 'rankingSlot.clientCount',
  note: 'rankingSlot.note',
  createdByName: 'rankingSlot.createdByName',
});

export const RankingSlotClashDto = defineDto('RankingSlotClash', {
  slotId: 'rankingSlotClash.slotId',
  department: 'rankingSlotClash.department',
  startsAt: 'rankingSlotClash.startsAt',
  durationMinutes: 'rankingSlotClash.durationMinutes',
});

export const RankingSlotOptionsDto = defineDto('RankingSlotOptions', {
  teams: 'rankingSlotOptions.teams',
});

export const RankingSlotCreatedDto = defineDto('RankingSlotCreated', {
  slot: 'rankingSlotCreated.slot',
  clashes: 'rankingSlotCreated.clashes',
});

export const RankingClientDto = defineDto('RankingClient', {
  clientId: 'rankingClient.clientId',
  clientName: 'rankingClient.clientName',
  department: 'rankingClient.department',
  website: 'rankingClient.website',
  active: 'rankingClient.active',
  variant: 'rankingClient.variant',
  contactIds: 'rankingClient.contactIds',
  ccContactIds: 'rankingClient.ccContactIds',
  notes: 'rankingClient.notes',
  lastRunOn: 'rankingClient.lastRunOn',
  runs: 'rankingClient.runs',
  recipients: 'rankingClient.recipients',
  baseline: 'rankingClient.baseline',
  consolidated: 'rankingClient.consolidated',
  reportConfirmed: 'rankingClient.reportConfirmed',
  consolidatedHistory: 'rankingClient.consolidatedHistory',
});

// New run (PRD 6.4): runs started in Ops Hub and their keywords.
export const RankingQueueRunDto = defineDto('RankingQueueRun', {
  id: 'rankingQueueRun.id',
  clientId: 'rankingQueueRun.clientId',
  clientName: 'rankingQueueRun.clientName',
  department: 'rankingQueueRun.department',
  sourceFilename: 'rankingQueueRun.sourceFilename',
  status: 'rankingQueueRun.status',
  urgent: 'rankingQueueRun.urgent',
  urgentReason: 'rankingQueueRun.urgentReason',
  totalRows: 'rankingQueueRun.totalRows',
  done: 'rankingQueueRun.done',
  failed: 'rankingQueueRun.failed',
  inLine: 'rankingQueueRun.inLine',
  fromSlot: 'rankingQueueRun.fromSlot',
  createdByName: 'rankingQueueRun.createdByName',
  queuedAt: 'rankingQueueRun.queuedAt',
  startedAt: 'rankingQueueRun.startedAt',
  completedAt: 'rankingQueueRun.completedAt',
  checkId: 'rankingQueueRun.checkId',
});

export const RankingQueueRowDto = defineDto('RankingQueueRow', {
  rowNumber: 'rankingQueueRow.rowNumber',
  keyword: 'rankingQueueRow.keyword',
  locationName: 'rankingQueueRow.locationName',
  languageName: 'rankingQueueRow.languageName',
  status: 'rankingQueueRow.status',
  rank: 'rankingQueueRow.rank',
  rankingUrl: 'rankingQueueRow.rankingUrl',
  attempts: 'rankingQueueRow.attempts',
  error: 'rankingQueueRow.error',
});

export const RankingLineDto = defineDto('RankingLine', {
  position: 'rankingLine.position',
  department: 'rankingLine.department',
  own: 'rankingLine.own',
  runId: 'rankingLine.runId',
  clientName: 'rankingLine.clientName',
  running: 'rankingLine.running',
  urgent: 'rankingLine.urgent',
  urgentReason: 'rankingLine.urgentReason',
  checked: 'rankingLine.checked',
  totalRows: 'rankingLine.totalRows',
});

export const RankingFileCheckDto = defineDto('RankingFileCheck', {
  rows: 'rankingFileCheck.rows',
  columns: 'rankingFileCheck.columns',
  problems: 'rankingFileCheck.problems',
  problemCount: 'rankingFileCheck.problemCount',
});

export const RankingQueueDetailDto = defineDto('RankingQueueDetail', {
  run: 'rankingQueueDetail.run',
  rows: 'rankingQueueDetail.rows',
});

export const RankingRunCreatedDto = defineDto('RankingRunCreated', {
  run: 'rankingRunCreated.run',
  problems: 'rankingRunCreated.problems',
});

export const RankingSlotStartDto = defineDto('RankingSlotStart', {
  started: 'rankingSlotStart.started',
  skipped: 'rankingSlotStart.skipped',
});

export const RankingBaselineDto = defineDto('RankingBaseline', {
  id: 'rankingBaseline.id',
  baselineOn: 'rankingBaseline.baselineOn',
  sourceFilename: 'rankingBaseline.sourceFilename',
  keywords: 'rankingBaseline.keywords',
  uploadedAt: 'rankingBaseline.uploadedAt',
  uploadedByName: 'rankingBaseline.uploadedByName',
});

export const RankingBaselineUploadedDto = defineDto('RankingBaselineUploaded', {
  client: 'rankingBaselineUploaded.client',
  dateLabel: 'rankingBaselineUploaded.dateLabel',
  dates: 'rankingBaselineUploaded.dates',
});

export const RankingStatusDto = defineDto('RankingStatus', {
  rankProvider: 'rankingStatus.rankProvider',
  canRun: 'rankingStatus.canRun',
  serpConsoleMode: 'rankingStatus.serpConsoleMode',
  serpConsoleLastSyncAt: 'rankingStatus.serpConsoleLastSyncAt',
  serpConsoleRuns: 'rankingStatus.serpConsoleRuns',
  queued: 'rankingStatus.queued',
  running: 'rankingStatus.running',
  oldestQueuedAt: 'rankingStatus.oldestQueuedAt',
  stuck: 'rankingStatus.stuck',
  week: 'rankingStatus.week',
  problems: 'rankingStatus.problems',
});
