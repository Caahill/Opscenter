// Ranking dashboard (PRD 6.4). SERP Console checks the positions; Ops Hub keeps a copy per client.
import { z } from 'zod';

export const RANKING_DEPARTMENTS = ['SEO', 'ADVANCED_SEO'] as const;
export type RankingDepartment = (typeof RANKING_DEPARTMENTS)[number];

const position = z.number().int().min(1).max(100).nullable();

/** One finished SERP Console run, as the sync reads it (Zod at the boundary, AGENTS.md). */
export const SerpConsoleRun = z.object({
  runId: z.string().trim().min(1).max(100),
  /** The client's website; matched to an Ops Hub client by domain. */
  domain: z.string().trim().min(1).max(200),
  department: z.enum(RANKING_DEPARTMENTS),
  checkedOn: z.string().date(),
  baselineOn: z.string().date().nullable(),
  reportSentAt: z.string().datetime({ offset: true }).nullable(),
  keywords: z
    .array(
      z.object({
        keyword: z.string().trim().min(1).max(300),
        position,
        previousPosition: position,
        baselinePosition: position,
        rankingUrl: z.string().trim().max(2000).nullable(),
      }),
    )
    .max(5000),
});
export type SerpConsoleRun = z.infer<typeof SerpConsoleRun>;

export const SerpConsoleFeed = z.object({ runs: z.array(SerpConsoleRun).max(1000) });
export type SerpConsoleFeed = z.infer<typeof SerpConsoleFeed>;

export const ListRankingsQuery = z.object({
  department: z.enum(RANKING_DEPARTMENTS).optional(),
  search: z.string().trim().max(100).optional(),
  /** Overview and Runs: one client only. */
  clientId: z.string().min(1).max(64).optional(),
});
export type ListRankingsQuery = z.infer<typeof ListRankingsQuery>;

/** Bare host of a website or domain, for matching ("https://www.Demo.example.com/" -> "demo.example.com"). */
export function bareDomain(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^www\./, '')
    .split(/[/?#]/)[0]!
    .replace(/:\d+$/, '');
}
