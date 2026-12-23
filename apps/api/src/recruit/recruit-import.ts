// Reads a candidate list (Excel or CSV): finds the heading row, guesses which column is what, and turns
// each row into clean values or a reason it cannot be used. No database here.
import { Readable } from 'node:stream';
import { IMPORT_FIELDS, readMobile, type ImportField } from '@opshub/shared';
import ExcelJS from 'exceljs';

export const MAX_IMPORT_ROWS = 5000;
export class ImportFileError extends Error {}

export interface ImportRow {
  row: number;
  name: string;
  phone: string | null;
  email: string | null;
  position: string;
  source: string;
  receivedOn: string | null;
  location: string | null;
  currentCtc: string | null;
  expectedCtc: string | null;
  noticePeriod: string | null;
  notes: string | null;
  /** Why the row cannot be used, or null. */
  problem: string | null;
}

type Mapping = Partial<Record<ImportField, number>>;

// Tried in this order, so "Candidate name" is the name and "Contact" the number.
const HEADINGS: Array<[ImportField, RegExp]> = [
  ['phone', /mobile|phone|contact|whats ?app|^number$/i],
  ['email', /e-?mail/i],
  ['source', /source|portal|consultanc|platform/i],
  ['position', /position|profile|role|designation|job|opening/i],
  ['receivedOn', /\bdate\b|received/i],
  ['expectedCtc', /expect/i],
  ['currentCtc', /current.*(ctc|salary)|^ctc|^salary/i],
  ['noticePeriod', /notice/i],
  ['location', /location|city|address/i],
  ['notes', /note|remark|comment/i],
  ['name', /name|candidate|applicant/i],
];

function text(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((r) => r.text).join('').trim();
    if ('text' in v) return text(v.text as ExcelJS.CellValue);
    if ('result' in v) return text(v.result as ExcelJS.CellValue);
    return '';
  }
  return String(v).trim();
}

/** "2026-12-23", "23/12/2026" or "23-12-26" (day first) to YYYY-MM-DD; null when it is no date. */
export function readDay(s: string): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  const words = /^(\d{1,2})[ -]([a-z]{3})[a-z]*[ ,-]+(\d{4})$/i.exec(s);
  let y: number, m: number, d: number;
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (dmy) [y, m, d] = [Number(dmy[3]!.length === 2 ? `20${dmy[3]}` : dmy[3]), Number(dmy[2]), Number(dmy[1])];
  else if (words) [y, m, d] = [Number(words[3]), ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(words[2]!.toLowerCase()) + 1, Number(words[1])];
  else return null;
  const at = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y < 2100 && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null;
}

/** "4.5 LPA", "4,50,000" or "4.5" (lakhs) to a yearly amount; null when it is not one amount. */
export function readCtc(s: string): string | null {
  const m = /^(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d+)?)\s*(lpa|lakhs?|lacs?|l|k)?(?:\s*(?:pa|p\.a\.?|per annum))?$/i.exec(s.trim());
  if (!m) return null;
  const n = Number(m[1]!.replace(/,/g, ''));
  const unit = m[2]?.toLowerCase();
  const value = unit === 'k' ? n * 1000 : unit || n < 100 ? n * 100_000 : n;
  return value > 0 && value < 1e12 ? value.toFixed(2) : null;
}

export async function readImportFile(bytes: Buffer): Promise<{ headers: string[]; headerRow: number; rows: Array<{ row: number; cells: string[] }> }> {
  const wb = new ExcelJS.Workbook();
  const zip = bytes.subarray(0, 2).toString('latin1') === 'PK';
  try {
    if (zip) await wb.xlsx.load(bytes as unknown as ArrayBuffer);
    // Values as typed: a number column must not lose its leading + or turn into 9.8E9.
    else if (bytes.includes(0)) throw new Error('not text');
    else await wb.csv.read(Readable.from([bytes.toString('utf8').replace(/^\uFEFF/, '')]), { map: (v: unknown) => v });
  } catch {
    throw new ImportFileError('This file could not be opened. Use an Excel (.xlsx) or CSV file.');
  }
  // The sheet with the most rows: exports often start with a summary sheet.
  const ws = [...wb.worksheets].sort((a, b) => b.actualRowCount - a.actualRowCount)[0];
  if (!ws || !ws.actualRowCount) throw new ImportFileError('This file is empty.');
  const width = Math.min(ws.columnCount, 200);
  const cellsOf = (r: number) => Array.from({ length: width }, (_, i) => text(ws.getRow(r).getCell(i + 1).value));
  let headerRow = 0;
  for (let r = 1; r <= Math.min(ws.rowCount, 10) && !headerRow; r++) if (Object.keys(guessByHeading(cellsOf(r))).length >= 2) headerRow = r;
  if (!headerRow) throw new ImportFileError('No heading row found. The first row must name the columns, like Name and Mobile.');
  const rows: Array<{ row: number; cells: string[] }> = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const cells = cellsOf(r);
    if (cells.some(Boolean)) rows.push({ row: r, cells });
    if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError(`This file has more than ${MAX_IMPORT_ROWS} rows. Split it into smaller files.`);
  }
  return { headers: cellsOf(headerRow), headerRow, rows };
}

function guessByHeading(headers: string[]): Mapping {
  const out: Mapping = {};
  const used = new Set<number>();
  for (const [field, re] of HEADINGS) {
    const i = headers.findIndex((h, n) => !used.has(n) && h.length > 0 && h.length < 60 && re.test(h));
    if (i < 0) continue;
    out[field] = i;
    used.add(i);
  }
  return out;
}

/** Columns by heading; the mobile column is the one that really holds mobile numbers. */
export function guessMapping(headers: string[], rows: Array<{ cells: string[] }>): Mapping {
  const map = guessByHeading(headers);
  const sample = rows.slice(0, 200);
  const hits = headers.map((_, i) => sample.filter((r) => readMobile(r.cells[i] ?? '')).length);
  const best = hits.indexOf(Math.max(...hits));
  if (hits[best]! > 0 && (map.phone === undefined || hits[best]! > hits[map.phone]!)) {
    for (const f of IMPORT_FIELDS) if (map[f] === best) delete map[f];
    map.phone = best;
  }
  return map;
}

export function readRow(r: { row: number; cells: string[] }, map: Mapping, today: string): ImportRow {
  const at = (f: ImportField, max = 200) => (map[f] === undefined ? '' : (r.cells[map[f]] ?? '').replace(/\s+/g, ' ').trim().slice(0, max));
  const name = at('name', 120);
  const rawPhone = at('phone');
  const phone = readMobile(rawPhone);
  const day = at('receivedOn');
  const receivedOn = day ? readDay(day) : today;
  const email = at('email', 254).toLowerCase();
  const ctc = { currentCtc: at('currentCtc'), expectedCtc: at('expectedCtc') };
  const read = { currentCtc: readCtc(ctc.currentCtc), expectedCtc: readCtc(ctc.expectedCtc) };
  // Words like "negotiable" are kept as a note instead of being lost.
  const extra = [ctc.currentCtc && !read.currentCtc ? `Current CTC: ${ctc.currentCtc}` : '', ctc.expectedCtc && !read.expectedCtc ? `Expected CTC: ${ctc.expectedCtc}` : ''];
  const problem = !name
    ? 'No name'
    : !rawPhone
      ? 'No mobile number'
      : !phone
        ? 'The mobile number is not valid'
        : !receivedOn
          ? 'The date is not readable (use day/month/year)'
          : receivedOn > today
            ? 'The date is in the future'
            : null;
  return {
    row: r.row,
    name,
    phone,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
    position: at('position'),
    source: at('source'),
    receivedOn,
    location: at('location') || null,
    ...read,
    noticePeriod: at('noticePeriod') || null,
    notes: [at('notes', 2000), ...extra].filter(Boolean).join('. ') || null,
    problem,
  };
}
