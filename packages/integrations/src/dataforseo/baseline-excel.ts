// "Upload previous ranking" (PRD 6.4, ported from SERP Console's backend/baselines): a client's old
// ranking report in Excel, with a Keyword column and one column per check date. The newest date column
// becomes the baseline a run is compared with; keywords are matched by name (trimmed, lower case,
// single spaces). Location section rows ("Saudi Arabia | google.com.sa") are skipped.
import { KeywordExcelError, readFirstSheet } from './keyword-excel';
import { NOT_IN_100 } from './rank-check';

export interface BaselineExcel {
  /** The newest date column, as YYYY-MM-DD. */
  baselineOn: string;
  /** Its header text, e.g. "31st August 2026". */
  dateLabel: string;
  /** Every date column found, YYYY-MM-DD, in file order. */
  dates: string[];
  rows: Array<{ keyword: string; position: number | null; display: string | null }>;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const HEADER_ROWS = 20;

export const normalizeKeyword = (k: string) => k.trim().toLowerCase().replace(/\s+/g, ' ');

const ymd = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
};

/** "31st August 2026", "31 Aug 26", "2026-08-31", "31/08/2026" (day first), or an Excel date number. */
export function parseDateLabel(raw: string): string | null {
  const s = raw.trim().replace(/(\d+)(st|nd|rd|th)\b/gi, '$1');
  if (!s) return null;
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    // An Excel date cell: days since 30 Dec 1899. Only plausible years count.
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86_400_000);
    return d.getUTCFullYear() >= 2000 && d.getUTCFullYear() <= 2100 ? d.toISOString().slice(0, 10) : null;
  }
  let m = /^(\d{1,2})\s+([A-Za-z]+)\.?,?\s+(\d{4}|\d{2})$/.exec(s);
  if (m) {
    const month = MONTHS.findIndex((x) => m![2]!.length >= 3 && x.startsWith(m![2]!.toLowerCase()));
    const year = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return month >= 0 ? ymd(year, month, Number(m[1])) : null;
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return ymd(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (m) return ymd(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return null;
}

const SEARCH_ENGINE = /^(?:https?:\/\/)?(?:www\.)?google(?:\.[a-z]{2,3}){1,2}\/?$/i;

function parseRank(raw: string): { position: number | null; display: string | null } {
  const s = raw.trim();
  if (!s) return { position: null, display: null };
  if (/^not\s*in\s*100$/i.test(s)) return { position: null, display: NOT_IN_100 };
  const n = Number(s);
  return Number.isInteger(n) && n > 0 ? { position: n, display: String(n) } : { position: null, display: null };
}

export function readBaselineExcel(bytes: Uint8Array, maxRows = 5000): BaselineExcel {
  const sheet = readFirstSheet(bytes);
  const rowNumbers = [...sheet.keys()].sort((a, b) => a - b);
  let header: number | null = null;
  let keywordCol: number | null = null;
  // A row with a "Keyword(s)" cell and a date to its right.
  for (const r of rowNumbers.filter((n) => n <= HEADER_ROWS)) {
    const cells = sheet.get(r)!;
    const col = [...cells].find(([, t]) => /^keywords?$/i.test(t))?.[0];
    if (col && [...cells].some(([c, t]) => c > col && parseDateLabel(t))) {
      header = r;
      keywordCol = col;
      break;
    }
  }
  // Otherwise the row with the most date cells (at least two dates); keywords sit left of them.
  if (header === null) {
    let best: { row: number; cols: number[] } | null = null;
    for (const r of rowNumbers.filter((n) => n <= HEADER_ROWS)) {
      const cols = [...sheet.get(r)!].filter(([, t]) => parseDateLabel(t)).map(([c]) => c);
      const distinct = new Set([...sheet.get(r)!].map(([, t]) => parseDateLabel(t)).filter(Boolean));
      if (distinct.size >= 2 && cols.length > (best?.cols.length ?? 0)) best = { row: r, cols };
    }
    if (best) {
      header = best.row;
      keywordCol = Math.max(1, Math.min(...best.cols) - 1);
    }
  }
  if (header === null || keywordCol === null) throw new KeywordExcelError('Could not find a Keyword column with date columns next to it in the first rows');
  const dateCols = [...sheet.get(header)!]
    .filter(([c, t]) => c !== keywordCol && parseDateLabel(t))
    .sort(([a], [b]) => a - b)
    .map(([column, label]) => ({ column, label, date: parseDateLabel(label)! }));
  if (!dateCols.length) throw new KeywordExcelError('No column next to Keyword is a date');
  const newest = dateCols.reduce((a, b) => (b.date > a.date ? b : a));

  const rows: BaselineExcel['rows'] = [];
  const seen = new Set<string>();
  for (const r of rowNumbers.filter((n) => n > header!)) {
    const cells = sheet.get(r)!;
    const keyword = (cells.get(keywordCol) ?? '').trim();
    if (!keyword) continue;
    if (dateCols.some((d) => SEARCH_ENGINE.test(cells.get(d.column) ?? ''))) continue; // a location section row
    const key = normalizeKeyword(keyword);
    if (seen.has(key)) continue; // the first one counts, as in SERP Console's matching
    seen.add(key);
    rows.push({ keyword, ...parseRank(cells.get(newest.column) ?? '') });
  }
  if (!rows.length) throw new KeywordExcelError('The file has no keywords under the Keyword column');
  if (rows.length > maxRows) throw new KeywordExcelError(`At most ${maxRows} keywords per file`);
  return { baselineOn: newest.date, dateLabel: newest.label, dates: dateCols.map((d) => d.date), rows };
}
