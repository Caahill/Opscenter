// Content Tracker (PRD 1.5, from Loop): sections, kinds and the six steps a blog or page goes through.
import { z } from 'zod';

export const CONTENT_SECTIONS = ['SEO_PACKAGE', 'SEO_NON_PACKAGE', 'ADV_PACKAGE', 'ADV_NON_PACKAGE', 'PAGES', 'STOPPED'] as const;
export type ContentSection = (typeof CONTENT_SECTIONS)[number];
export const CONTENT_SECTION_LABELS: Record<ContentSection, string> = {
  SEO_PACKAGE: 'Package clients · SEO',
  SEO_NON_PACKAGE: 'Non-package clients · SEO',
  ADV_PACKAGE: 'Package clients · ADV SEO',
  ADV_NON_PACKAGE: 'Non-package clients · ADV SEO',
  PAGES: 'Web pages & content changes',
  STOPPED: 'Stopped / dead clients',
};
/** Tabs, like Loop's (and the sheet's): each holds one or two sections. */
export const CONTENT_TABS = [
  { key: 'seo', label: 'SEO', sections: ['SEO_PACKAGE', 'SEO_NON_PACKAGE'] },
  { key: 'adv', label: 'ADV SEO', sections: ['ADV_PACKAGE', 'ADV_NON_PACKAGE'] },
  { key: 'pages', label: 'Pages', sections: ['PAGES'] },
  { key: 'stopped', label: 'Stopped', sections: ['STOPPED'] },
] as const satisfies ReadonlyArray<{ key: string; label: string; sections: readonly ContentSection[] }>;
export type ContentTab = (typeof CONTENT_TABS)[number]['key'];

export const CONTENT_KINDS = ['BLOG', 'WEB_PAGES', 'NEW_PAGES', 'CONTENT_CHANGES'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];
export const CONTENT_KIND_LABELS: Record<ContentKind, string> = {
  BLOG: 'Blog',
  WEB_PAGES: 'Web pages',
  NEW_PAGES: 'New pages',
  CONTENT_CHANGES: 'Content changes',
};

/**
 * A blog's steps, in order. `label` is the pill; `next` is the button that ticks it; `title` the hover text.
 * No Index step (taken out by Vedika on 16 Dec 2026). Pages have no steps: a count and Done.
 */
export const CONTENT_STEPS = [
  { key: 'written', label: 'Written', next: 'Written', title: 'Blog Creation' },
  { key: 'images', label: 'Images', next: 'Images ready', title: 'Images for Blog' },
  { key: 'approval', label: 'Approval', next: 'Client approved', title: 'Client approval' },
  { key: 'uploaded', label: 'Upload', next: 'Uploaded', title: 'Uploading' },
  { key: 'completed', label: 'Done', next: 'Completed', title: 'Completed' },
] as const;
export type ContentStep = (typeof CONTENT_STEPS)[number]['key'];
export const CONTENT_STEP_KEYS = CONTENT_STEPS.map((s) => s.key) as [ContentStep, ...ContentStep[]];
/** Days with the client after which a blog shows in "waiting on client 5+ days". */
export const CONTENT_WAIT_DAYS = 5;

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month: use YYYY-MM');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD');
const ref = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().max(max);

export const ContentMonthQuery = z.object({ month: month.optional() });
export type ContentMonthQuery = z.infer<typeof ContentMonthQuery>;

const fields = {
  section: z.enum(CONTENT_SECTIONS),
  kind: z.enum(CONTENT_KINDS),
  writerId: ref.nullable().optional(),
  askedById: ref.nullable().optional(),
  words: text(40).nullable().optional(),
  dueDate: day.nullable().optional(),
  link: z.string().trim().url().max(500).nullable().optional().or(z.literal('').transform(() => null)),
  note: text(1000).nullable().optional(),
  hold: z.boolean().optional(),
};

export const CreateContentInput = z.object({
  month,
  clientId: ref,
  qty: z.number().int().min(1).max(200),
  ...fields,
});
export type CreateContentInput = z.infer<typeof CreateContentInput>;

export const UpdateContentInput = z
  .object({ clientId: ref, qty: z.number().int().min(1).max(200), done: z.number().int().min(0).max(200), ...fields })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type UpdateContentInput = z.infer<typeof UpdateContentInput>;

export const ContentStepInput = z.object({ step: z.enum(CONTENT_STEP_KEYS), on: z.boolean() });
export type ContentStepInput = z.infer<typeof ContentStepInput>;

export const CopyContentMonthInput = z.object({ from: month, to: month });
export type CopyContentMonthInput = z.infer<typeof CopyContentMonthInput>;

/** Loop Content Tracker import (Admin): the month the rows belong to, and whether to only preview. */
export const ContentImportInput = z.object({
  /** Optional: taken from the file (Loop writes the month in it) when left out. */
  month: month.optional(),
  dryRun: z.enum(['true', 'false']).transform((v) => v === 'true'),
});
export type ContentImportInput = z.infer<typeof ContentImportInput>;

export interface ContentImportView {
  month: string;
  dryRun: boolean;
  /** Rows read from the file (a blog asked for twice counts as two). */
  rows: number;
  /** Rows saved (0 on a preview). */
  created: number;
  /** Rows a real import adds (new rows; on a preview, also rows for clients another file adds first). */
  toAdd: number;
  /** Rows already in Ops Hub for that month, so not added again. */
  skipped: number;
  bySection: Array<{ section: ContentSection; rows: number }>;
  /** Client names in the file with no Ops Hub client: those rows are left out. */
  unmatchedClients: string[];
  /** Clients Ops Hub did not have: added by the import (on a preview, would be added). */
  newClients: string[];
  /** Writer or Asked by names with no active Ops Hub person: the row is kept, the name left empty. */
  unmatchedPeople: string[];
  /** Rows that could not be read, with the reason. */
  problems: string[];
}

export interface ContentItemView {
  id: string;
  month: string;
  section: ContentSection;
  clientId: string;
  clientName: string;
  kind: ContentKind;
  qty: number;
  done: number;
  words: string | null;
  writerId: string | null;
  writerName: string | null;
  askedById: string | null;
  askedByName: string | null;
  dueDate: string | null;
  /** When each step was ticked (ISO); a missing key is not done. */
  steps: Partial<Record<ContentStep, string>>;
  hold: boolean;
  note: string | null;
  link: string | null;
  sort: number;
}

export interface ContentPersonView {
  id: string;
  name: string;
}

export interface ContentMonthView {
  month: string;
  items: ContentItemView[];
  /** Last month's unfinished, not on hold: "Still pending from <month>". */
  carry: ContentItemView[];
  /** Unfinished, not on hold, from all months before this one. */
  earlierPending: number;
  clients: Array<{ id: string; name: string }>;
  writers: ContentPersonView[];
  askers: ContentPersonView[];
}
