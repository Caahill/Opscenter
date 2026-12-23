// Admin > Import: one screen for the one-time moves into Ops Hub. Drop every file at once; each is
// recognised by itself and run in order: staff, then ClickUp (clients, projects, tasks), then Loop's
// Content Tracker months. Preview first; nothing is saved until Import.
import { z } from 'zod';
import type { ContentImportView } from './content';
import { ROLES, type Role } from './enums';

export const IMPORT_KINDS = ['STAFF', 'CLICKUP', 'CONTENT'] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];
export const IMPORT_KIND_LABELS: Record<ImportKind, string> = {
  STAFF: 'Staff list',
  CLICKUP: 'ClickUp export',
  CONTENT: 'Loop Content Tracker',
};

export interface StaffImportRow {
  line: number;
  name: string;
  position: string;
  /** Filled in as firstname@<staff domain> when the sheet has no email; Admin checks it. */
  email: string;
  role: Role;
  teamId: string | null;
  /** EXISTS: someone with this name or email is already in Ops Hub, so the row is skipped. */
  status: 'NEW' | 'EXISTS';
  /** Why Admin should look at this row (team or role guessed, email guessed), or null. */
  check: string | null;
}

/** Existing work is only filled where it is blank; edits made in Ops Hub are never replaced. */
export interface ClickUpImportChanges {
  newClients: number;
  newProjects: number;
  /** Subtasks added in ClickUp to work already imported: not brought in. */
  newSubtasksLeftOut: number;
  dueDates: number;
  dueDatesOpen: number;
  /** Open tasks that will show as overdue once they get their ClickUp date. */
  overdue: number;
  /** Open tasks left without a date because ClickUp's is from before 2026. */
  oldDueDates: number;
  priorities: number;
  prioritiesOpen: number;
  assignees: number;
  /** Tasks changed in Ops Hub since the import: left as they are. */
  kept: number;
  moves: Array<{ client: string; stage: string; open: boolean }>;
  stays: Array<{ client: string; reason: string }>;
}

export interface ClickUpImportSummary {
  clients: number;
  projects: number;
  tasks: number;
  subtasks: number;
  /** List and status pairs mapping.yaml does not cover: the import refuses until they are 0. */
  gaps: number;
  /** Emails, phones or logins found in task text: saved as contacts and credentials, never as text. */
  sensitive: number;
  /** ClickUp assignees with no Ops Hub person (after the staff list): their tasks stay unassigned. */
  unmatchedAssignees: string[];
  /** Client names the import creates (the Content Tracker preview counts them as found). */
  clientNames: string[];
  /** What importing would change in Ops Hub, compared with what is there now. */
  changes: ClickUpImportChanges;
  /** False off the live site: the ClickUp write runs only on production. */
  canWrite: boolean;
}

export interface ImportFileView {
  file: string;
  kind: ImportKind | null;
  error: string | null;
  staff: StaffImportRow[] | null;
  clickup: ClickUpImportSummary | null;
  content: ContentImportView | null;
}

export interface ImportPreviewView {
  files: ImportFileView[];
  teams: Array<{ id: string; name: string }>;
}

export const ImportStaffRowInput = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  role: z.enum(ROLES),
  teamId: z.string().min(1).max(64).nullable(),
});
export type ImportStaffRowInput = z.infer<typeof ImportStaffRowInput>;

/** Multipart "payload" next to "files": the staff rows as Admin left them in the preview. */
export const ImportRunInput = z.object({ staff: z.array(ImportStaffRowInput).max(500).default([]) });
export type ImportRunInput = z.infer<typeof ImportRunInput>;

export type ImportStepState = 'WAITING' | 'RUNNING' | 'DONE' | 'FAILED';
export interface ImportJobView {
  id: string;
  state: 'RUNNING' | 'DONE' | 'FAILED';
  steps: Array<{ file: string; kind: ImportKind; state: ImportStepState; summary: string | null; error: string | null }>;
}
