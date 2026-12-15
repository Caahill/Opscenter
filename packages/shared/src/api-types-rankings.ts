// Ranking dashboard views (PRD 6.4).
import type { RankingDepartment } from './schemas-rankings';

export interface RankingSummaryView {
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
}
