// The team's keyword Excel (PRD 6.4 New run), the same template SERP Console reads: headers Keywords,
// Full URL, URL, Concatenate, Location, Domain, Language, Status, Ranks, Ranking URL, found by name in
// row 1. A small reader on fflate (already a dependency) so no spreadsheet library is needed.
import { strFromU8, unzipSync } from 'fflate';

export const KEYWORD_COLUMNS = {
  keyword: 'Keywords',
  fullUrl: 'Full URL',
  targetUrl: 'URL',
  concatenate: 'Concatenate',
  locationName: 'Location',
  seDomain: 'Domain',
  languageName: 'Language',
  status: 'Status',
  rank: 'Ranks',
  rankingUrl: 'Ranking URL',
} as const;

const REQUIRED = ['keyword', 'targetUrl', 'locationName', 'seDomain', 'languageName'] as const;

export interface KeywordExcelRow {
  rowNumber: number;
  keyword: string;
  fullUrl: string | null;
  targetUrl: string;
  concatenate: string | null;
  locationName: string;
  seDomain: string;
  languageName: string;
}

export interface KeywordExcel {
  rows: KeywordExcelRow[];
  /** The template columns found in the first row. */
  columns: string[];
  /** Rows that cannot be checked, with the reason (shown before the run starts). */
  problems: Array<{ rowNumber: number; reason: string }>;
}

export class KeywordExcelError extends Error {}

const decode = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');

/** All <t> texts inside a fragment, joined (plain and rich text alike). */
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)].map((m) => decode(m[1] ?? '')).join('');

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

/** The first worksheet as rows of cell text, keyed by row number then column number. */
export function readFirstSheet(bytes: Uint8Array): Map<number, Map<number, string>> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => f.name === 'xl/sharedStrings.xml' || f.name === 'xl/workbook.xml' || f.name === 'xl/_rels/workbook.xml.rels' || f.name.startsWith('xl/worksheets/sheet') });
  } catch {
    throw new KeywordExcelError('This is not an Excel (.xlsx) file');
  }
  const shared = files['xl/sharedStrings.xml'] ? [...strFromU8(files['xl/sharedStrings.xml']).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]!)) : [];
  // The first sheet in the workbook's order, through its relationship id.
  let path = 'xl/worksheets/sheet1.xml';
  const wb = files['xl/workbook.xml'] ? strFromU8(files['xl/workbook.xml']) : '';
  const rels = files['xl/_rels/workbook.xml.rels'] ? strFromU8(files['xl/_rels/workbook.xml.rels']) : '';
  const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1];
  const target = rid ? new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ?? new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels)?.[1] : undefined;
  if (target) path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  const sheet = files[path];
  if (!sheet) throw new KeywordExcelError('The Excel file has no worksheet');
  const out = new Map<number, Map<number, string>>();
  for (const row of strFromU8(sheet).matchAll(/<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = new Map<number, string>();
    for (const c of row[2]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1]!;
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      if (!ref) continue;
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const inner = c[2] ?? '';
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let text = '';
      if (type === 's') text = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') text = texts(inner);
      else if (type === 'e') text = ''; // an error (#N/A) is no value
      else text = v !== undefined ? decode(v) : '';
      cells.set(colIndex(ref), text.trim());
    }
    out.set(Number(row[1]), cells);
  }
  return out;
}

export function readKeywordExcel(bytes: Uint8Array, maxRows = 2000): KeywordExcel {
  const sheet = readFirstSheet(bytes);
  const header = sheet.get(1) ?? new Map<number, string>();
  const cols: Partial<Record<keyof typeof KEYWORD_COLUMNS, number>> = {};
  for (const [col, text] of header) {
    for (const [key, name] of Object.entries(KEYWORD_COLUMNS) as Array<[keyof typeof KEYWORD_COLUMNS, string]>) {
      if (text.toLowerCase() === name.toLowerCase() && cols[key] === undefined) cols[key] = col;
    }
  }
  const missing = REQUIRED.filter((k) => cols[k] === undefined).map((k) => KEYWORD_COLUMNS[k]);
  if (missing.length) {
    // A results file (Ranks, but no website or location) cannot be checked on Google.
    const results = [...header.values()].some((t) => t.toLowerCase() === 'ranks');
    throw new KeywordExcelError(`The first row needs these column names: ${missing.join(', ')}${results ? '. This looks like a results file. Use the keyword Excel the client\'s runs are made from' : ''}`);
  }
  const rows: KeywordExcelRow[] = [];
  const problems: KeywordExcel['problems'] = [];
  for (const rowNumber of [...sheet.keys()].filter((n) => n > 1).sort((a, b) => a - b)) {
    const cells = sheet.get(rowNumber)!;
    const get = (k: keyof typeof KEYWORD_COLUMNS) => (cols[k] ? (cells.get(cols[k]!) ?? '') : '');
    const values = { keyword: get('keyword'), fullUrl: get('fullUrl'), targetUrl: get('targetUrl'), concatenate: get('concatenate'), locationName: get('locationName'), seDomain: get('seDomain'), languageName: get('languageName') };
    if (Object.values(values).every((v) => v === '')) continue;
    const empty = REQUIRED.filter((k) => values[k] === '');
    if (empty.length) {
      problems.push({ rowNumber, reason: `Missing ${empty.map((k) => KEYWORD_COLUMNS[k]).join(', ')}` });
      continue;
    }
    rows.push({ rowNumber, ...values, fullUrl: values.fullUrl || null, concatenate: values.concatenate || null });
  }
  if (rows.length > maxRows) throw new KeywordExcelError(`At most ${maxRows} keywords per run`);
  return { rows, problems, columns: (Object.keys(KEYWORD_COLUMNS) as Array<keyof typeof KEYWORD_COLUMNS>).filter((k) => cols[k] !== undefined).map((k) => KEYWORD_COLUMNS[k]) };
}
