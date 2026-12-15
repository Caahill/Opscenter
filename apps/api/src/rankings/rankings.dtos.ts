// Ranking dashboard DTOs (PRD 6.4). Field rules: packages/policy/src/fields.ts, rankingSummary.* and rankingDetail.*.
import { defineDto } from '@opshub/policy';

export const RankingSummaryDto = defineDto('RankingSummary', {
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
  averagePosition: 'rankingSummary.averagePosition',
});

export const RankingDetailDto = defineDto('RankingDetail', {
  summary: 'rankingDetail.summary',
  keywordRows: 'rankingDetail.keywordRows',
  history: 'rankingDetail.history',
});
