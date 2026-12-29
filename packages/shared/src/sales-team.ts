// Sales levels (PRD 4.8, asked for by Vedika on 29 Dec 2026): who is an executive, a Team Leader or
// management in the Pre-Sales team, and which leads and quotations each of them sees.
import { z } from 'zod';

export const SALES_LEVELS = ['EXECUTIVE', 'TEAM_LEAD', 'MANAGEMENT'] as const;
export type SalesLevel = (typeof SALES_LEVELS)[number];
export const SALES_LEVEL_LABELS: Record<SalesLevel, string> = { EXECUTIVE: 'Executive', TEAM_LEAD: 'Team Leader', MANAGEMENT: 'Management' };

export const UpdateSalesPersonInput = z.object({
  level: z.enum(SALES_LEVELS),
  /** The Team Leader an executive reports to; none for the other levels. */
  leadId: z.string().min(1).max(64).nullable().default(null),
});
export type UpdateSalesPersonInput = z.infer<typeof UpdateSalesPersonInput>;

export interface SalesPersonView {
  id: string;
  name: string;
  level: SalesLevel;
  /** False while the level is only the default (nobody picked it yet). */
  levelSet: boolean;
  leadId: string | null;
}
