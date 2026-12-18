// Reads a staff list Excel (e.g. HR's "Employee Name & Designation"): a header row with a name
// column and a position column, optional email, department or team, and role columns. Positions
// become a team and role guess that Admin checks in the preview. Pure: no database.
import type ExcelJS from 'exceljs';
import type { Department, Role } from '@opshub/shared';

export interface StaffSheetRow {
  line: number;
  name: string;
  position: string;
  email: string | null;
  department: Department | null;
  role: Role;
  /** True when the team or role is a guess Admin should check. */
  guessed: boolean;
}

function text(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && !(v instanceof Date)) {
    if ('text' in v && typeof v.text === 'string') return v.text.trim();
    if ('result' in v) return text(v.result as ExcelJS.CellValue);
    if ('richText' in v) return v.richText.map((r) => r.text).join('').trim();
    return '';
  }
  return String(v).trim();
}

const NAME = /^(employee |staff |full )?name$/i;
const POSITION = /^(position|designation|title|job title|role)$/i;

/** Header row (within the first 10 rows) with a name column and a position column, or null. */
export function findStaffHeader(ws: ExcelJS.Worksheet): { row: number; cols: Map<string, number> } | null {
  for (let r = 1; r <= Math.min(ws.rowCount, 10); r++) {
    const cols = new Map<string, number>();
    ws.getRow(r).eachCell((cell, n) => {
      const h = text(cell.value).toLowerCase();
      if (NAME.test(h) && !cols.has('name')) cols.set('name', n);
      else if (POSITION.test(h) && !cols.has('position')) cols.set('position', n);
      else if (/e-?mail/.test(h) && !cols.has('email')) cols.set('email', n);
      else if (/^(department|team)$/.test(h) && !cols.has('department')) cols.set('department', n);
    });
    if (cols.has('name') && cols.has('position')) return { row: r, cols };
  }
  return null;
}

/** Position (or department text) -> team; first match wins. */
const TEAMS: Array<[RegExp, Department]> = [
  [/advanced seo/i, 'ADVANCED_SEO'],
  [/\bseo\b/i, 'SEO'],
  [/\b(smm|social media)\b/i, 'SOCIAL_MEDIA'],
  [/web dev|developer|full ?stack|ui\s*\/?\s*ux|front ?end|back ?end|\bweb\b/i, 'WEB_DEV'],
  [/graphic|designer/i, 'GRAPHIC_DESIGN'],
  [/content/i, 'CONTENT'],
  [/sales|business development|\bbde?\b/i, 'PRE_SALES'],
  [/customer success|onboarding/i, 'ONBOARDING'],
  [/meta ads|facebook ads/i, 'META_ADS'],
  [/google ads|ppc|digital marketing|performance marketing/i, 'GOOGLE_ADS'],
  [/\bamc\b|maintenance/i, 'AMC'],
  [/speed/i, 'SPEED_AUDIT'],
];

/** Position -> role. Anything else is a Team Member. */
function roleOf(position: string): { role: Role; sure: boolean } {
  if (/project manager|\bpm\b/i.test(position)) return { role: 'PM', sure: true };
  if (/team ?lead|team leader|\btl\b|head of/i.test(position)) return { role: 'TEAM_LEADER', sure: true };
  if (/\bhr\b|human resource|recruit|talent/i.test(position)) return { role: 'HR', sure: true };
  if (/account(ant|s)|finance/i.test(position)) return { role: 'ACCOUNTS', sure: true };
  // Managers, directors and founders: Admin decides; never guessed as Admin.
  if (/manager|director|founder|owner|ceo|coo|operation/i.test(position)) return { role: 'TEAM_MEMBER', sure: false };
  return { role: 'TEAM_MEMBER', sure: true };
}

export function readStaffSheet(ws: ExcelJS.Worksheet): StaffSheetRow[] {
  const head = findStaffHeader(ws);
  if (!head) return [];
  const at = (row: ExcelJS.Row, key: string) => (head.cols.has(key) ? text(row.getCell(head.cols.get(key)!).value) : '');
  const out: StaffSheetRow[] = [];
  for (let r = head.row + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const name = at(row, 'name').replace(/\s+/g, ' ');
    if (!name) continue;
    const position = at(row, 'position');
    const email = at(row, 'email').toLowerCase();
    const { role, sure } = roleOf(position);
    const teamText = `${at(row, 'department')} ${position}`;
    // HR, Accounts and PMs work across teams; everyone else gets the team their position names.
    const department = role === 'HR' || role === 'ACCOUNTS' || role === 'PM' ? null : (TEAMS.find(([re]) => re.test(teamText))?.[1] ?? null);
    const needsTeam = role === 'TEAM_MEMBER' || role === 'TEAM_LEADER';
    out.push({
      line: r,
      name: name.slice(0, 120),
      position: position.slice(0, 120),
      email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : null,
      department,
      role,
      guessed: !sure || (needsTeam && !department),
    });
  }
  return out;
}

/** firstname@domain; firstname.lastname@domain when the first name is taken. */
export function guessEmail(name: string, domain: string, taken: Set<string>): string {
  const parts = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  const first = parts[0] ?? 'staff';
  const tries = [first, parts.length > 1 ? `${first}.${parts[parts.length - 1]}` : `${first}1`];
  for (const t of tries) {
    const e = `${t}@${domain}`;
    if (!taken.has(e)) return e;
  }
  let n = 2;
  while (taken.has(`${first}${n}@${domain}`)) n++;
  return `${first}${n}@${domain}`;
}
