// Ranking dashboard (PRD 6.4). SERP Console checks the positions; Ops Hub keeps a copy per client.
import { z } from 'zod';

export const RANKING_DEPARTMENTS = ['SEO', 'ADVANCED_SEO'] as const;
export type RankingDepartment = (typeof RANKING_DEPARTMENTS)[number];

/** Ops Hub tracks the top 100: a rank SERP Console saved below that reads as "Not in 100", never as an error. */
const position = z
  .number()
  .int()
  .min(1)
  .nullable()
  .transform((p) => (p !== null && p > 100 ? null : p));

/** One finished SERP Console run, as the sync reads it (Zod at the boundary, AGENTS.md). */
export const SerpConsoleRun = z.object({
  runId: z.string().trim().min(1).max(100),
  /** The client's website; matched to an Ops Hub client by domain. */
  domain: z.string().trim().max(200),
  /** Used when no client has that website: matched to the company name. */
  clientName: z.string().trim().max(200).optional(),
  department: z.enum(RANKING_DEPARTMENTS),
  checkedOn: z.string().date(),
  baselineOn: z.string().date().nullable(),
  /** The day of the ranks in previousPosition; null when there is nothing to compare with. */
  comparedOn: z.string().date().nullish(),
  /** The day these ranks became the client's baseline (report sent or imported); null for every other run. */
  clientReportOn: z.string().date().nullish(),
  sourceFilename: z.string().trim().max(200).nullish(),
  reportSentAt: z.string().datetime({ offset: true }).nullable(),
  keywords: z
    .array(
      z.object({
        keyword: z.string().trim().min(1).max(300),
        position,
        previousPosition: position,
        /** In the comparison, even when not in the top 100 then. */
        previousListed: z.boolean().optional(),
        baselinePosition: position,
        rankingUrl: z.string().trim().max(2000).nullable(),
        // The keyword Excel's own columns, in the file's order.
        fullUrl: z.string().trim().max(2000).nullish(),
        targetUrl: z.string().trim().max(2000).nullish(),
        locationName: z.string().trim().max(300).nullish(),
        seDomain: z.string().trim().max(100).nullish(),
        languageName: z.string().trim().max(100).nullish(),
      }),
    )
    .max(5000),
});
export type SerpConsoleRun = z.infer<typeof SerpConsoleRun>;

/**
 * One page of the feed; nextPage is null (or left out) on the last one. The runs are checked one by one with
 * SerpConsoleRun, so one bad run is skipped and counted instead of stopping the whole copy.
 */
export const SerpConsoleFeed = z.object({ runs: z.array(z.unknown()).max(1000), nextPage: z.number().int().positive().nullable().optional() });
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

/** Email templates for a ranking report, as in SERP Console: the regular one and the Google Analytics one. */
export const REPORT_VARIANTS = ['REGULAR', 'GA'] as const;
export type ReportVariant = (typeof REPORT_VARIANTS)[number];

const contactIds = z.array(z.string().min(1).max(64)).max(20);

/** Edit a report draft. Changing the template rewrites the subject and body from it. */
export const UpdateRankingReportInput = z
  .object({
    variant: z.enum(REPORT_VARIANTS).optional(),
    subject: z.string().trim().min(1).max(250).optional(),
    body: z.string().trim().min(1).max(20_000).optional(),
    contactIds: contactIds.optional(),
    ccContactIds: contactIds.optional(),
    /** False sends only the added files, without the ranking Excel. */
    attachRanking: z.boolean().optional(),
    /** The client's setting: consolidated Excel for this report and every later one. */
    consolidated: z.boolean().optional(),
    /** "Compare against": an id from the report's compareOptions. */
    compareWith: z.string().min(1).max(80).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type UpdateRankingReportInput = z.infer<typeof UpdateRankingReportInput>;

export const SendRankingReportInput = z.object({
  mailboxId: z.string().min(1).max(64).optional(),
  /** Send although an earlier report with this subject went to the client ("Send anyway"). */
  sameSubject: z.boolean().optional(),
});
export type SendRankingReportInput = z.infer<typeof SendRankingReportInput>;

/** Book a run slot (PRD 6.4), like SERP Console's "Book a run slot". */
export const SLOT_DURATIONS = [60, 120, 180, 240, 360] as const;
export const CreateRankingSlotInput = z.object({
  department: z.enum(RANKING_DEPARTMENTS),
  startsAt: z.string().datetime({ offset: true }),
  durationMinutes: z.number().int().refine((n) => (SLOT_DURATIONS as readonly number[]).includes(n), { message: 'Length must be 1, 2, 3, 4 or 6 hours' }),
  /** Null once, 7 every week, 15 every 15 days. */
  repeatDays: z.union([z.literal(7), z.literal(15)]).nullable().default(null),
  clientIds: z.array(z.string().min(1).max(64)).max(200).default([]),
  note: z.string().trim().max(200).optional(),
});
export type CreateRankingSlotInput = z.infer<typeof CreateRankingSlotInput>;

export const SlotClashQuery = z.object({
  department: z.enum(RANKING_DEPARTMENTS),
  startsAt: z.string().datetime({ offset: true }),
  durationMinutes: z.coerce.number().int().min(15).max(720),
});
export type SlotClashQuery = z.infer<typeof SlotClashQuery>;

/** Ranking settings for one client in one team (PRD 6.4 Client management). */
export const UpdateRankingClientInput = z.object({
  department: z.enum(RANKING_DEPARTMENTS),
  active: z.boolean(),
  variant: z.enum(REPORT_VARIANTS),
  contactIds: z.array(z.string().min(1).max(64)).max(20).default([]),
  ccContactIds: z.array(z.string().min(1).max(64)).max(20).default([]),
  notes: z.string().trim().max(1000).optional(),
  /** Consolidated Excel instead of the two-date report; left as it is when not sent. */
  consolidated: z.boolean().optional(),
  reportConfirmed: z.boolean().optional(),
});
export type UpdateRankingClientInput = z.infer<typeof UpdateRankingClientInput>;

/** New run (PRD 6.4): the form fields sent with the keyword Excel. */
export const CreateRankingRunInput = z.object({
  clientId: z.string().min(1),
  department: z.enum(RANKING_DEPARTMENTS),
});
export type CreateRankingRunInput = z.infer<typeof CreateRankingRunInput>;

/** Start run, and Move to front: an urgent run goes first, and every team sees why. */
export const urgentReason = z.string().trim().min(3, 'Say why it is urgent (at least 3 characters)').max(200);
export const StartRankingRunInput = z
  .object({ urgent: z.boolean().default(false), reason: urgentReason.optional() })
  .refine((v) => !v.urgent || v.reason, { message: 'Say why it is urgent', path: ['reason'] });
export type StartRankingRunInput = z.infer<typeof StartRankingRunInput>;
export const UrgentRankingRunInput = z.object({ reason: urgentReason });
export type UrgentRankingRunInput = z.infer<typeof UrgentRankingRunInput>;

/** Upload verified Excel: `resend` confirms correcting a report the client already has. */
export const VerifiedRankingInput = z.object({ resend: z.enum(['true', 'false']).default('false') });
export type VerifiedRankingInput = z.infer<typeof VerifiedRankingInput>;

/** Mark as sent manually: the day the client got the report. */
export const ManualSendInput = z.object({ sentOn: z.string().date() });
export type ManualSendInput = z.infer<typeof ManualSendInput>;

/** Bulk "Set report type" and the Pause / Activate button on Clients. */
export const RANKING_REPORT_TYPES = ['STANDARD', 'CONSOLIDATED', 'NOT_CONFIRMED'] as const;
export type RankingReportType = (typeof RANKING_REPORT_TYPES)[number];
export const BulkRankingClientsInput = z.object({
  clients: z.array(z.object({ clientId: z.string().min(1).max(64), department: z.enum(RANKING_DEPARTMENTS) })).min(1).max(500),
  set: z.union([z.object({ reportType: z.enum(RANKING_REPORT_TYPES) }).strict(), z.object({ active: z.boolean() }).strict()]),
});
export type BulkRankingClientsInput = z.infer<typeof BulkRankingClientsInput>;

/** Upload previous ranking (PRD 6.4): the form field sent with the old report Excel. */
export const UploadRankingBaselineInput = z.object({ department: z.enum(RANKING_DEPARTMENTS) });
export type UploadRankingBaselineInput = z.infer<typeof UploadRankingBaselineInput>;

/** Files on a report email (PRD 6.4 Attachments), like SERP Console: at most 5, PDF or Excel. */
export const MAX_REPORT_FILES = 5;
