// Reads the Excel that Loop's Content Tracker downloads ("Content Tracker - <Month> <Year>.xlsx"): one
// sheet per section with the header row Client, What, How many, Done, Words, Writer, Asked by, Due, the
// step columns (1 when ticked), On hold, Comments, Link. Pure: no database, so it is easy to test.
import ExcelJS from 'exceljs';
import { CONTENT_KIND_LABELS, type ContentKind, type ContentSection, type ContentStep } from '@opshub/shared';

export interface LoopRow {
  sheet: string;
  line: number;
  section: ContentSection;
  client: string;
  kind: ContentKind;
  qty: number;
  done: number;
  words: string | null;
  writer: string | null;
  askedBy: string | null;
  dueDate: string | null;
  steps: ContentStep[];
  hold: boolean;
  note: string | null;
  link: string | null;
}

export class LoopFileError extends Error {}

/** Loop's sheet names (Excel cannot hold "·", so Loop writes " - "). */
const SHEETS: Array<[RegExp, ContentSection]> = [
  [/^package clients\s*-\s*seo$/i, 'SEO_PACKAGE'],
  [/^non-?package clients\s*-\s*seo$/i, 'SEO_NON_PACKAGE'],
  [/^package clients\s*-\s*adv(anced)? seo$/i, 'ADV_PACKAGE'],
  [/^non-?package clients\s*-\s*adv(anced)? seo$/i, 'ADV_NON_PACKAGE'],
  [/^web pages/i, 'PAGES'],
  [/^stopped/i, 'STOPPED'],
];

/** Loop's step columns. Its Indexing column has no Ops Hub step (taken out on 16 Dec 2026), so it is ignored. */
const STEP_COLUMNS: Record<string, ContentStep> = {
  'blog creation': 'written',
  'images for blog': 'images',
  'client approval': 'approval',
  uploading: 'uploaded',
  completed: 'completed',
};

const KINDS = new Map(Object.entries(CONTENT_KIND_LABELS).map(([k, label]) => [label.toLowerCase(), k as ContentKind]));

function text(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('text' in v && typeof v.text === 'string') return v.text.trim(); // hyperlink
    if ('result' in v) return text(v.result as ExcelJS.CellValue); // formula
    if ('richText' in v) return v.richText.map((r) => r.text).join('').trim();
    return '';
  }
  return String(v).trim();
}

function day(v: ExcelJS.CellValue): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = text(v);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(`${s} UTC`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

const count = (v: ExcelJS.CellValue, fallback: number) => {
  const n = Number.parseInt(text(v), 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
const ticked = (v: ExcelJS.CellValue) => {
  const s = text(v).toLowerCase();
  return s !== '' && s !== '0' && s !== 'no' && s !== 'false';
};
const url = (s: string) => {
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? s.slice(0, 500) : null;
  } catch {
    return null;
  }
};

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** "Content Tracker · December 2026" or "Content Tracker - December 2026.xlsx" -> "2026-12". */
export function monthIn(s: string): string | null {
  const m = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})\b/i.exec(s);
  return m ? `${m[2]}-${String(MONTHS.indexOf(m[1]!.toLowerCase()) + 1).padStart(2, '0')}` : null;
}

export async function readLoopContent(bytes: Buffer, fileName = ''): Promise<{ rows: LoopRow[]; problems: string[]; month: string | null }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    throw new LoopFileError('This file could not be opened as an Excel (.xlsx) file.');
  }
  const rows: LoopRow[] = [];
  const problems: string[] = [];
  let sections = 0;
  // The month: Loop writes it in each sheet's title cell, and in the file name.
  const month = wb.worksheets.map((ws) => monthIn(text(ws.getRow(1).getCell(1).value))).find(Boolean) ?? monthIn(fileName);
  for (const ws of wb.worksheets) {
    const section = SHEETS.find(([re]) => re.test(ws.name.trim()))?.[1];
    if (!section) continue; // Summary and anything else
    sections++;
    // The header row is the one starting with "Client".
    let headerAt = 0;
    for (let r = 1; r <= Math.min(ws.rowCount, 10) && !headerAt; r++) if (text(ws.getRow(r).getCell(1).value).toLowerCase() === 'client') headerAt = r;
    if (!headerAt) {
      problems.push(`${ws.name}: no header row starting with "Client".`);
      continue;
    }
    const col = new Map<string, number>();
    ws.getRow(headerAt).eachCell((cell, n) => col.set(text(cell.value).toLowerCase(), n));
    const at = (row: ExcelJS.Row, name: string) => (col.has(name) ? row.getCell(col.get(name)!).value : null);

    for (let r = headerAt + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const client = text(at(row, 'client'));
      if (!client) continue;
      const what = text(at(row, 'what')).toLowerCase();
      const kind = KINDS.get(what) ?? (section === 'PAGES' ? undefined : what === '' ? 'BLOG' : undefined);
      if (!kind) {
        problems.push(`${ws.name} row ${r}: "${text(at(row, 'what'))}" is not Blog, Web pages, New pages or Content changes.`);
        continue;
      }
      const qty = Math.min(200, Math.max(1, count(at(row, 'how many'), 1)));
      const linkText = text(at(row, 'link'));
      const link = linkText ? url(linkText) : null;
      const comments = text(at(row, 'comments'));
      const note = [comments, linkText && !link ? `Link: ${linkText}` : ''].filter(Boolean).join(' ').slice(0, 1000) || null;
      const steps = Object.entries(STEP_COLUMNS)
        .filter(([name]) => ticked(at(row, name)))
        .map(([, step]) => step);
      rows.push({
        sheet: ws.name,
        line: r,
        section,
        client,
        kind,
        qty,
        done: Math.min(qty, count(at(row, 'done'), 0)),
        words: text(at(row, 'words')).slice(0, 40) || null,
        writer: text(at(row, 'writer')) || null,
        askedBy: text(at(row, 'asked by')) || null,
        dueDate: day(at(row, 'due')),
        steps,
        hold: ticked(at(row, 'on hold')),
        note,
        link,
      });
    }
  }
  if (!sections) throw new LoopFileError("No Content Tracker sheets found. Use the Excel that Loop's Content Tracker downloads.");
  return { rows, problems, month };
}

/** Lower case, letters and digits only: "Demo Co (Pty) Ltd." and "demo co pty ltd" are the same name. */
export const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
/** The name without a trailing note in brackets: "Demo Co (Sydney)" -> "Demo Co". */
export const baseKey = (s: string) => nameKey(s.replace(/\s*\([^)]*\)\s*$/, ''));
