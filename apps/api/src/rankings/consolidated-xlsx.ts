// Consolidated report (PRD 6.4, ported from SERP Console's backend/reporting/consolidatedReport.ts).
// Some clients do not get the two-date report: they get ONE Excel with every past ranking date as a
// column, newest first ("<Client> - Consolidated Keyword Ranking Report.xlsx"). Ops Hub keeps the
// client's last consolidated file and builds the next one from it: the new date column goes in front
// of the old ones and the rows are sorted by the new ranks. Everything else in the team's layout
// (title rows, colours, widths, extra columns) stays as it was.
//
// Keyword rows follow this run: a keyword new to the run is added with no history; a keyword the run
// no longer tracks is left out and listed in `dropped`, so the team sees it before sending.
import ExcelJS from 'exceljs';
import { normalizeKeyword, parseDateLabel } from '@opshub/integrations';

export class ConsolidatedFileError extends Error {}

export interface ConsolidatedLayout {
  worksheet: ExcelJS.Worksheet;
  headerRow: number;
  /** Date columns in sheet order (newest first in the team's files), 1-based. */
  dateColumns: Array<{ col: number; label: string; date: string }>;
  firstDataRow: number;
  lastDataRow: number;
  keywords: string[];
  /** YYYY-MM-DD */
  newestDate: string;
}

export interface NewColumnRow {
  keyword: string;
  position: number | null;
}

export interface ConsolidatedBuild {
  bytes: Buffer;
  newColumnLabel: string;
  dropped: string[];
  added: string[];
  dateColumns: number;
  keywordCount: number;
}

const NOT_IN_100 = 'Not in 100';
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'June',
  'July',
  'Aug',
  'Sept',
  'Oct',
  'Nov',
  'Dec',
];
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value as unknown;
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    const o = v as {
      richText?: Array<{ text: string }>;
      result?: unknown;
      text?: string;
      hyperlink?: string;
    };
    if (Array.isArray(o.richText))
      return o.richText
        .map((t) => t.text)
        .join('')
        .trim();
    if (o.result !== undefined && o.result !== null) return String(o.result).trim();
    if (typeof o.text === 'string') return o.text.trim();
    return '';
  }
  return String(v).trim();
}

const dateOf = (cell: ExcelJS.Cell): string | null => {
  const text = cellText(cell);
  return text ? parseDateLabel(text) : null;
};

/** Finds the keyword table: the "Keyword(s)" header row and its date columns. */
export function findConsolidatedLayout(workbook: ExcelJS.Workbook): ConsolidatedLayout {
  for (const worksheet of workbook.worksheets) {
    const maxHeader = Math.min(worksheet.rowCount, 20);
    for (let r = 1; r <= maxHeader; r++) {
      const row = worksheet.getRow(r);
      if (!/^keywords?$/i.test(cellText(row.getCell(1)))) continue;
      const dateColumns: ConsolidatedLayout['dateColumns'] = [];
      for (let c = 2; c <= worksheet.columnCount; c++) {
        const date = dateOf(row.getCell(c));
        if (date) dateColumns.push({ col: c, label: cellText(row.getCell(c)), date });
      }
      if (!dateColumns.length) continue;
      const keywords: string[] = [];
      let last = r;
      for (let rr = r + 1; rr <= worksheet.rowCount; rr++) {
        const k = cellText(worksheet.getRow(rr).getCell(1));
        if (!k) break;
        keywords.push(k);
        last = rr;
      }
      if (!keywords.length) continue;
      const newestDate = dateColumns
        .map((d) => d.date)
        .sort()
        .at(-1)!;
      return {
        worksheet,
        headerRow: r,
        dateColumns,
        firstDataRow: r + 1,
        lastDataRow: last,
        keywords,
        newestDate,
      };
    }
  }
  throw new ConsolidatedFileError(
    'This does not look like a consolidated ranking report: no "Keyword" header with date columns (like "30th Oct 26") was found.',
  );
}

export async function readConsolidated(
  bytes: Buffer,
): Promise<{ workbook: ExcelJS.Workbook; layout: ConsolidatedLayout }> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    throw new ConsolidatedFileError('This file could not be opened as an Excel (.xlsx) file.');
  }
  return { workbook, layout: findConsolidatedLayout(workbook) };
}

export async function describeConsolidated(bytes: Buffer) {
  const { layout } = await readConsolidated(bytes);
  return {
    newestDate: layout.newestDate,
    dateColumns: layout.dateColumns.length,
    keywordCount: layout.keywords.length,
  };
}

const suffix = (day: number) =>
  day >= 11 && day <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][day % 10] ?? 'th');

/** The new column's header in the style of the file's newest one: "03rd Nov 26", or "3rd November 2026". */
export function columnLabel(date: string, styleOf: string): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  const day = d.getUTCDate();
  if (/\b\d{4}\s*$/.test(styleOf))
    return `${day}${suffix(day)} ${LONG_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return `${String(day).padStart(2, '0')}${suffix(day)} ${SHORT_MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
}

const colNumber = (s: string) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
function colLetters(n: number): string {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/**
 * Moves a formula like a copy-paste: relative row refs shift by `rowDelta`, and every column at or right
 * of `insertCol` moves one right. Quoted text and other sheets' refs are left alone.
 */
export function shiftFormula(formula: string, rowDelta: number, insertCol: number | null): string {
  return formula
    .split('"')
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(
            /(^|[^A-Za-z0-9_!.$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(])/g,
            (m, pre: string, colAbs: string, col: string, rowAbs: string, row: string) => {
              let c = colNumber(col);
              if (insertCol !== null && c >= insertCol) c += 1;
              const r = rowAbs ? Number(row) : Number(row) + rowDelta;
              if (r < 1) return m;
              return `${pre}${colAbs}${colLetters(c)}${rowAbs}${r}`;
            },
          ),
    )
    .join('"');
}

/** A shared formula becomes the cell's own, so rows can move (ExcelJS refuses a moved shared master). */
function ownFormula(
  ws: ExcelJS.Worksheet,
  cell: ExcelJS.Cell,
): { formula: string; result?: unknown } | null {
  const v = cell.value as { formula?: string; sharedFormula?: string; result?: unknown } | null;
  if (!v || typeof v !== 'object') return null;
  if (typeof v.formula === 'string') return { formula: v.formula, result: v.result };
  if (typeof v.sharedFormula === 'string') {
    const master = ws.getCell(v.sharedFormula);
    const mv = master.value as { formula?: string } | null;
    if (!mv || typeof mv.formula !== 'string') return null;
    return {
      formula: shiftFormula(mv.formula, Number(cell.row) - Number(master.row), null),
      result: v.result,
    };
  }
  return null;
}

const WRITABLE_CF_TYPES = new Set([
  'expression',
  'cellIs',
  'top10',
  'aboveAverage',
  'colorScale',
  'iconSet',
  'dataBar',
  'containsText',
  'timePeriod',
]);

/** ExcelJS writes rules like "duplicate values" as empty blocks, which Excel calls corrupt: leave them out. */
function dropUnwritableConditionalFormats(workbook: ExcelJS.Workbook) {
  for (const ws of workbook.worksheets) {
    const list = (
      ws as unknown as { conditionalFormattings?: Array<{ rules?: Array<{ type?: string }> }> }
    ).conditionalFormattings;
    if (!Array.isArray(list)) continue;
    const kept = list
      .map((cf) => ({
        ...cf,
        rules: (cf.rules ?? []).filter((r) => WRITABLE_CF_TYPES.has(String(r.type))),
      }))
      .filter((cf) => cf.rules.length > 0);
    list.splice(0, list.length, ...kept);
  }
}

function parseRange(range: string) {
  const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(range);
  if (!m) return null;
  return {
    top: Number(m[2]),
    left: colNumber(m[1]!),
    bottom: Number(m[4]),
    right: colNumber(m[3]!),
  };
}

const copyStyle = (from: ExcelJS.Cell, to: ExcelJS.Cell) => {
  to.style = JSON.parse(JSON.stringify(from.style ?? {})) as Partial<ExcelJS.Style>;
};

/** The next consolidated report: the history file with this run's column in front, rows sorted by it. */
export async function buildConsolidated(
  history: Buffer,
  input: { reportDate: string; rows: NewColumnRow[] },
): Promise<ConsolidatedBuild> {
  const { workbook, layout } = await readConsolidated(history);
  const ws = layout.worksheet;
  const insertAt = Math.min(...layout.dateColumns.map((d) => d.col));
  const newestLabel = layout.dateColumns.find((d) => d.date === layout.newestDate)!.label;
  const label = columnLabel(input.reportDate, newestLabel);
  const lastCol = ws.columnCount;

  // Merged title rows must stretch over the new column.
  const merges: string[] = [...((ws.model as unknown as { merges?: string[] }).merges ?? [])];
  for (const m of merges) ws.unMergeCells(m);

  type Snap = { value: ExcelJS.CellValue; style: Partial<ExcelJS.Style> };
  const formulaFrom = new WeakMap<object, number>();
  const snapRow = (r: number): Snap[] => {
    const out: Snap[] = [];
    for (let c = 1; c <= lastCol; c++) {
      const cell = ws.getRow(r).getCell(c);
      const own = ownFormula(ws, cell);
      let value: ExcelJS.CellValue = cell.value;
      if (own) {
        value = (
          own.result === undefined
            ? { formula: own.formula }
            : { formula: own.formula, result: own.result }
        ) as ExcelJS.CellValue;
        formulaFrom.set(value as object, r);
      }
      out.push({
        value,
        style: JSON.parse(JSON.stringify(cell.style ?? {})) as Partial<ExcelJS.Style>,
      });
    }
    return out;
  };

  const runByKey = new Map<string, NewColumnRow>();
  for (const row of input.rows)
    if (!runByKey.has(normalizeKeyword(row.keyword)))
      runByKey.set(normalizeKeyword(row.keyword), row);

  const historyRows: Array<{ key: string; keyword: string; cells: Snap[] }> = [];
  for (let r = layout.firstDataRow; r <= layout.lastDataRow; r++) {
    const keyword = cellText(ws.getRow(r).getCell(1));
    historyRows.push({ key: normalizeKeyword(keyword), keyword, cells: snapRow(r) });
  }
  const styleRows = historyRows.map((h) => h.cells.map((c) => c.style));
  const dropped = historyRows.filter((h) => !runByKey.has(h.key)).map((h) => h.keyword);
  const kept = historyRows.filter((h) => runByKey.has(h.key));
  const inHistory = new Set(historyRows.map((h) => h.key));
  const seen = new Set<string>();
  const added = input.rows.filter((r) => {
    const k = normalizeKeyword(r.keyword);
    if (inHistory.has(k) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const rankCell = (row: NewColumnRow | undefined): string | number => row?.position ?? NOT_IN_100;

  // [keyword, extras..., NEW, old dates...], sorted by the new rank; "Not in 100" keeps file order at the end.
  type Out = { cells: Array<ExcelJS.CellValue | undefined>; rank: number; order: number };
  const outRows: Out[] = [];
  kept.forEach((h, i) => {
    const run = runByKey.get(h.key);
    const cells: Array<ExcelJS.CellValue | undefined> = h.cells.map((c) => c.value);
    cells.splice(insertAt - 1, 0, rankCell(run));
    outRows.push({ cells, rank: run?.position ?? Number.POSITIVE_INFINITY, order: i });
  });
  added.forEach((r, i) => {
    const cells: Array<ExcelJS.CellValue | undefined> = new Array<ExcelJS.CellValue | undefined>(
      lastCol + 1,
    ).fill(null);
    cells[0] = r.keyword;
    cells[insertAt - 1] = rankCell(r);
    outRows.push({ cells, rank: r.position ?? Number.POSITIVE_INFINITY, order: kept.length + i });
  });
  outRows.sort((a, b) => a.rank - b.rank || a.order - b.order);

  ws.spliceColumns(insertAt, 0, []);
  ws.getColumn(insertAt).width = ws.getColumn(insertAt + 1).width;

  for (let r = 1; r <= layout.headerRow; r++)
    copyStyle(ws.getRow(r).getCell(insertAt + 1), ws.getRow(r).getCell(insertAt));
  ws.getRow(layout.headerRow).getCell(insertAt).value = label;

  // Above the header: a label repeated over every date column ("Google.ae") gets one over the new column,
  // and a report date under the title becomes this report's date.
  const oldDateCols = [...layout.dateColumns].sort((a, b) => a.col - b.col).map((d) => d.col + 1);
  for (let r = 1; r < layout.headerRow; r++) {
    const row = ws.getRow(r);
    const filled = oldDateCols.map((c) => cellText(row.getCell(c))).filter(Boolean);
    if (filled.length >= 2 && filled.every((t) => t === filled[0])) {
      const source = row.getCell(oldDateCols.find((c) => cellText(row.getCell(c)) === filled[0])!);
      for (const c of [insertAt, ...oldDateCols]) {
        const cell = row.getCell(c);
        if (!cellText(cell)) {
          cell.value = source.value;
          copyStyle(source, cell);
        }
      }
    }
    for (let c = 1; c <= ws.columnCount; c++) {
      if (c === insertAt || oldDateCols.includes(c)) continue;
      const cell = row.getCell(c);
      if (cell.value instanceof Date) {
        cell.value = new Date(`${input.reportDate}T00:00:00.000Z`);
        continue;
      }
      const text = cellText(cell);
      if (text && text.length <= 40 && parseDateLabel(text))
        cell.value = columnLabel(input.reportDate, text);
    }
  }

  // Keyword rows in the new order; each position keeps its own style (banding, borders).
  const width = lastCol + 1;
  const lastStyles = styleRows[styleRows.length - 1] ?? [];
  for (let i = 0; i < Math.max(outRows.length, historyRows.length); i++) {
    const r = layout.firstDataRow + i;
    const row = ws.getRow(r);
    const base = styleRows[Math.min(i, styleRows.length - 1)] ?? lastStyles;
    const styles = [...base];
    styles.splice(insertAt - 1, 0, base[insertAt - 1] ?? base[base.length - 1] ?? {});
    for (let c = 1; c <= width; c++) {
      const cell = row.getCell(c);
      if (i < outRows.length) {
        let value = (outRows[i]!.cells[c - 1] ?? null) as ExcelJS.CellValue;
        const from =
          value && typeof value === 'object' ? formulaFrom.get(value as object) : undefined;
        if (from !== undefined) {
          const f = value as unknown as { formula: string; result?: unknown };
          value = {
            ...f,
            formula: shiftFormula(f.formula, r - from, insertAt),
          } as ExcelJS.CellValue;
        }
        cell.value = value;
        cell.style = JSON.parse(JSON.stringify(styles[c - 1] ?? {})) as Partial<ExcelJS.Style>;
      } else {
        cell.value = null;
        cell.style = {};
      }
    }
  }

  for (const m of merges) {
    const p = parseRange(m);
    if (!p) continue;
    const shift = (col: number) => (col >= insertAt ? col + 1 : col);
    const left = shift(p.left);
    const right = p.right >= insertAt - 1 && p.left < insertAt ? p.right + 1 : shift(p.right);
    if (left === right && p.top === p.bottom) continue;
    ws.mergeCells(p.top, left, p.bottom, right);
  }

  dropUnwritableConditionalFormats(workbook);
  const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
  return {
    bytes,
    newColumnLabel: label,
    dropped,
    added: added.map((a) => a.keyword),
    dateColumns: layout.dateColumns.length + 1,
    keywordCount: outRows.length,
  };
}

/** "<Client> - Consolidated Keyword Ranking Report.xlsx", the name the team already uses. */
export function consolidatedFileName(clientName: string): string {
  return `${clientName.replace(/[\\/:*?"<>|'’‘`]/g, '').trim()} - Consolidated Keyword Ranking Report.xlsx`;
}

/** An Excel file as a table for the eye button: first 500 rows and 30 columns of each sheet. */
export async function previewXlsx(
  bytes: Buffer,
): Promise<{ sheets: Array<{ name: string; rows: string[][]; truncated: boolean }> }> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    throw new ConsolidatedFileError('This file could not be opened as an Excel (.xlsx) file.');
  }
  return {
    sheets: workbook.worksheets.slice(0, 10).map((ws) => {
      const cols = Math.min(ws.columnCount, 30);
      const rows: string[][] = [];
      for (let r = 1; r <= Math.min(ws.rowCount, 500); r++) {
        const row = ws.getRow(r);
        const cells: string[] = [];
        for (let c = 1; c <= cols; c++) {
          const cell = row.getCell(c);
          // A merged block shows its text once, in its first cell.
          cells.push(cell.isMerged && cell.master.address !== cell.address ? '' : cellText(cell));
        }
        rows.push(cells);
      }
      while (rows.length && rows[rows.length - 1]!.every((x) => !x)) rows.pop();
      return { name: ws.name, rows, truncated: ws.rowCount > 500 || ws.columnCount > 30 };
    }),
  };
}
