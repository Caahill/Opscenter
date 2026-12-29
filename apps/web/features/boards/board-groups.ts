import type { Department } from '@opshub/shared';

/** Department boards grouped by team like the old ClickUp spaces (28 Dec 2026). Used by the sidebar and the board header. */
export const BOARD_GROUPS: Array<{ title: string; departments: Department[] }> = [
  { title: 'Development', departments: ['WEB_DEV', 'AMC', 'SPEED_AUDIT'] },
  { title: 'SEO', departments: ['SEO', 'ADVANCED_SEO', 'CONTENT'] },
  { title: 'Ads', departments: ['GOOGLE_ADS', 'META_ADS'] },
  { title: 'Social', departments: ['SOCIAL_MEDIA', 'GRAPHIC_DESIGN'] },
  { title: 'Sales', departments: ['PRE_SALES', 'ONBOARDING'] },
];

/** Shorter board names where the full label is too long for a menu line. */
export const BOARD_SHORT: Partial<Record<Department, string>> = { SPEED_AUDIT: 'Speed Audit' };

export const groupOf = (d: Department) => BOARD_GROUPS.find((g) => g.departments.includes(d)) ?? BOARD_GROUPS[0]!;
