// Ranking dashboard views (PRD 6.4).
import type { RankingDepartment, ReportVariant } from './schemas-rankings';

export interface RankingSummaryView {
  /** The latest run, for Download Excel. */
  checkId: string;
  clientId: string;
  clientName: string;
  department: RankingDepartment;
  checkedOn: string;
  baselineOn: string | null;
  reportSentAt: string | null;
  keywords: number;
  top3: number;
  top10: number;
  notRanking: number;
  /** Against the previous check. */
  improved: number;
  declined: number;
  unchanged: number;
  averagePosition: number | null;
}

export interface RankingKeywordView {
  keyword: string;
  position: number | null;
  previousPosition: number | null;
  baselinePosition: number | null;
  rankingUrl: string | null;
  /** Known for runs started in Ops Hub only. */
  locationName: string | null;
  languageName: string | null;
}

export interface RankingHistoryView {
  checkedOn: string;
  top3: number;
  top10: number;
  averagePosition: number | null;
}

export interface RankingDetailView {
  summary: RankingSummaryView;
  keywordRows: RankingKeywordView[];
  history: RankingHistoryView[];
}

/** One SERP Console run, as listed on the Runs tab. */
export interface RankingRunView {
  checkId: string;
  clientId: string;
  clientName: string;
  department: RankingDepartment;
  checkedOn: string;
  keywords: number;
  top10: number;
  improved: number;
  declined: number;
  reportSentAt: string | null;
}

/** Overview tab: totals over each client's latest run, and movement per run date. */
export interface RankingOverviewView {
  clients: number;
  runs: number;
  improved: number;
  declined: number;
  unchanged: number;
  keywords: number;
  top3: number;
  top10: number;
  notRanking: number;
  /** Mean of each client's average position. */
  averagePosition: number | null;
  daily: Array<{ date: string; improved: number; declined: number; unchanged: number }>;
  recentRuns: RankingRunView[];
}

/** A run's full keyword table (Runs tab, open a run). */
export interface RankingRunDetailView {
  run: RankingRunView;
  keywordRows: RankingKeywordView[];
  source: 'OPS_HUB' | 'SERP_CONSOLE';
  /** The Ops Hub run behind it: "Rerun failed" works on that one. */
  queueRunId: string | null;
  /** Keywords the run could not check, with the reason. */
  failedRows: Array<{ keyword: string; locationName: string; error: string | null }>;
  /** Being checked again ("Rerun failed"). */
  busy: boolean;
  reportId: string | null;
  reportStatus: 'DRAFT' | 'SENDING' | 'SENT' | 'REJECTED' | null;
  /** The last verified Excel uploaded, if any. */
  verifiedFilename: string | null;
}

/** Reports tab row: every run, with where its client email stands. */
export interface RankingReportRowView {
  checkId: string;
  reportId: string | null;
  clientId: string;
  clientName: string;
  department: RankingDepartment;
  checkedOn: string;
  /** NO_DRAFT, DRAFT, REJECTED, SENT (from Ops Hub), SENT_MANUALLY or SENT_ELSEWHERE (sent from SERP Console). */
  status: 'NO_DRAFT' | 'DRAFT' | 'REJECTED' | 'SENT' | 'SENT_MANUALLY' | 'SENT_ELSEWHERE';
  sentAt: string | null;
}

export interface RankingReportView {
  id: string;
  checkId: string;
  clientId: string;
  clientName: string;
  department: RankingDepartment;
  checkedOn: string;
  periodStart: string;
  periodEnd: string;
  variant: ReportVariant;
  subject: string;
  body: string;
  contactIds: string[];
  ccContactIds: string[];
  status: 'DRAFT' | 'SENDING' | 'SENT' | 'REJECTED';
  /** Times it went to the client; a corrected report is a draft again with 1 or more here. */
  sendCount: number;
  /** Marked as sent outside Ops Hub: no email went from here. */
  sentManually: boolean;
  /** "Compare against": the earlier runs and uploaded previous rankings to pick from, newest first. */
  compareOptions: Array<{ id: string; date: string; label: string }>;
  sentAt: string | null;
  sentByName: string | null;
  /** The sent email in the inbox. */
  communicationId: string | null;
  /** The Excel file that goes with the email (the consolidated one for a consolidated client). */
  attachmentName: string;
  /** False: only the added files go, without the ranking Excel. */
  attachRanking: boolean;
  /** The client gets the consolidated Excel (every past date as a column) instead of the two-date one. */
  consolidated: boolean;
  /** Files added to the email (PDF or Excel), sent with it. */
  files: RankingReportFileView[];
  /** The client's contacts to pick from: labels only, the API finds the addresses when sending. */
  recipients: Array<{ contactId: string; label: string; hasEmail: boolean }>;
}

export interface RankingReportFileView {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  createdAt: string;
}

/** What a report's consolidated Excel will hold, or why it cannot be built yet. */
export interface ConsolidatedInfoView {
  enabled: boolean;
  ready: boolean;
  /** Why it cannot be built (no history uploaded, history newer than the report, a file it cannot read). */
  error: string | null;
  fileName: string | null;
  newColumnLabel: string | null;
  dateColumns: number;
  keywordCount: number;
  /** Keywords in this run with no history yet. */
  added: string[];
  /** Keywords in the history this run does not track; left out. */
  dropped: string[];
  history: ConsolidatedHistoryView | null;
}

/** The client's last consolidated Excel, the one the next report builds on. */
export interface ConsolidatedHistoryView {
  fileName: string;
  newestOn: string;
  dateColumns: number;
  keywordCount: number;
  /** UPLOADED by the team, or SENT from a report. */
  source: 'UPLOADED' | 'SENT';
  updatedAt: string;
}

/** An attached Excel shown as a table (first 500 rows and 30 columns of each sheet). */
export interface FilePreviewView {
  sheets: Array<{ name: string; rows: string[][]; truncated: boolean }>;
}

/** An uploaded previous ranking (PRD 6.4). */
export interface RankingBaselineView {
  id: string;
  /** The date column used, YYYY-MM-DD. */
  baselineOn: string;
  sourceFilename: string;
  keywords: number;
  uploadedAt: string;
  uploadedByName: string | null;
}

export interface RankingBaselineUploadedView {
  client: RankingClientView;
  /** The date header the ranks were read from, and every date column found. */
  dateLabel: string;
  dates: string[];
}

/** A run slot. Another team's slot shows its time only, so nobody books over it. */
export interface RankingSlotView {
  id: string;
  department: RankingDepartment;
  /** The viewer's own team (or Admin and PMs): details and delete. */
  own: boolean;
  startsAt: string;
  durationMinutes: number;
  repeatDays: number | null;
  /** upcoming, open (now) or over. */
  state: 'upcoming' | 'open' | 'over';
  allClients: boolean;
  /** Client names, for the viewer's own team only. */
  clients: Array<{ id: string; name: string }> | null;
  clientCount: number | null;
  note: string | null;
  createdByName: string | null;
}

export interface RankingSlotClashView {
  slotId: string;
  department: RankingDepartment;
  startsAt: string;
  durationMinutes: number;
}

/** What the booking form needs: the teams the viewer may book for and their active clients. */
export interface RankingSlotOptionsView {
  teams: Array<{ department: RankingDepartment; clients: Array<{ id: string; name: string }> }>;
}

export interface RankingSlotCreatedView {
  slot: RankingSlotView;
  clashes: RankingSlotClashView[];
}

/** Client management row: an SEO or Advanced SEO client of the viewer's team and its ranking settings. */
export interface RankingClientView {
  clientId: string;
  clientName: string;
  department: RankingDepartment;
  /** The website runs are matched by. Null means SERP Console runs cannot be matched. */
  website: string | null;
  active: boolean;
  variant: ReportVariant;
  contactIds: string[];
  ccContactIds: string[];
  notes: string | null;
  lastRunOn: string | null;
  runs: number;
  /** The client's contacts to pick from, by label. */
  recipients: Array<{ contactId: string; label: string; hasEmail: boolean }>;
  /** The previous ranking runs started in Ops Hub compare with; null means the client's first run. */
  baseline: RankingBaselineView | null;
  /** Sends the consolidated Excel instead of the two-date one. */
  consolidated: boolean;
  /** The team has confirmed which report the client gets. */
  reportConfirmed: boolean;
  /** The last consolidated Excel the client received, if uploaded. */
  consolidatedHistory: ConsolidatedHistoryView | null;
}

/** New run (PRD 6.4): a run started in Ops Hub. */
export interface RankingQueueRunView {
  id: string;
  clientId: string;
  clientName: string;
  department: RankingDepartment;
  sourceFilename: string;
  /** UPLOADED waits for "Start run". */
  status: 'UPLOADED' | 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELLED';
  /** Goes before the others in line. */
  urgent: boolean;
  urgentReason: string | null;
  totalRows: number;
  done: number;
  failed: number;
  /** Runs ahead of a queued one; null once it has started. */
  inLine: number | null;
  fromSlot: boolean;
  createdByName: string | null;
  queuedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  /** The finished run on the Runs tab. */
  checkId: string | null;
}

/** One run in the shared line. Another team's run shows its team only, not the client. */
export interface RankingLineView {
  /** 0 is being checked now. */
  position: number;
  department: RankingDepartment;
  own: boolean;
  runId: string | null;
  clientName: string | null;
  running: boolean;
  urgent: boolean;
  urgentReason: string | null;
  checked: number;
  totalRows: number;
}

/** A keyword Excel, read before the run is made. */
export interface RankingFileCheckView {
  rows: number;
  columns: string[];
  problems: Array<{ rowNumber: number; reason: string }>;
  problemCount: number;
}

export interface RankingQueueRowView {
  rowNumber: number;
  keyword: string;
  locationName: string;
  languageName: string;
  status: 'PENDING' | 'DONE' | 'FAILED';
  /** "7" or "Not in 100". */
  rank: string | null;
  rankingUrl: string | null;
  attempts: number;
  error: string | null;
}

export interface RankingQueueDetailView {
  run: RankingQueueRunView;
  rows: RankingQueueRowView[];
}

export interface RankingRunCreatedView {
  run: RankingQueueRunView;
  /** Rows of the file that were left out, with the reason. */
  problems: Array<{ rowNumber: number; reason: string }>;
}

export interface RankingSlotStartView {
  started: Array<{ clientId: string; clientName: string; runId: string; keywords: number }>;
  skipped: Array<{ clientId: string; clientName: string; reason: string }>;
}

/** Rankings Status (PRD 6.4, Admin only): is the ranking tooling working. */
export interface RankingStatusView {
  /** Where Ops Hub runs get their ranks; fake is invented positions, for local use only. */
  rankProvider: 'serper' | 'dataforseo' | 'fake';
  /** False in production until a rank source is set: runs are refused. */
  canRun: boolean;
  serpConsoleMode: 'live' | 'fake';
  /** The newest run copied from SERP Console, and how many there are. */
  serpConsoleLastSyncAt: string | null;
  serpConsoleRuns: number;
  queued: number;
  running: number;
  /** When the oldest queued run was added. */
  oldestQueuedAt: string | null;
  /** True when a run has waited over 30 minutes with nothing running: the worker may be down. */
  stuck: boolean;
  /** Runs started in Ops Hub in the last 7 days. */
  week: { runsDone: number; runsFailed: number; keywordsChecked: number; keywordsFailed: number };
  /** Runs of the last 14 days where some or all keywords could not be checked, newest first. */
  problems: Array<{ runId: string; clientName: string; department: RankingDepartment; status: 'DONE' | 'FAILED'; failed: number; totalRows: number; completedAt: string | null; lastError: string | null }>;
}
