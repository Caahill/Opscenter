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
