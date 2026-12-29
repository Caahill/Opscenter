// "Upload verified Excel" (PRD 6.4, as SERP Console): the run's downloaded Excel after the team checked
// it by hand. Read by column name; a rank is 1 to 100, "Not in 100" or empty.
import { KeywordExcelError, readFirstSheet } from './keyword-excel';

export interface VerifiedRow {
  rowNumber: number;
  keyword: string;
  locationName: string | null;
  /** Null: not in the top 100. */
  position: number | null;
  /** The rank cell was empty. */
  empty: boolean;
  rankingUrl: string | null;
}

/** `hasUrls` is false when the file has no Ranking URL column: the run keeps its own. */
export function readVerifiedExcel(bytes: Uint8Array): { rows: VerifiedRow[]; hasUrls: boolean; problems: Array<{ rowNumber: number; reason: string }> } {
  const sheet = readFirstSheet(bytes);
  const header = [...(sheet.get(1) ?? new Map<number, string>())];
  const col = (name: string) => header.find(([, t]) => t.trim().toLowerCase() === name)?.[0];
  const keywordCol = col('keywords');
  const rankCol = col('ranks');
  const missing = [keywordCol ? '' : 'Keywords', rankCol ? '' : 'Ranks'].filter(Boolean);
  if (!keywordCol || !rankCol) throw new KeywordExcelError(`The first row needs these column names: ${missing.join(', ')}. Use the file from Download Excel`);
  const locationCol = col('location');
  const urlCol = col('ranking url');
  const rows: VerifiedRow[] = [];
  const problems: Array<{ rowNumber: number; reason: string }> = [];
  for (const rowNumber of [...sheet.keys()].filter((n) => n > 1).sort((a, b) => a - b)) {
    const cells = sheet.get(rowNumber)!;
    const keyword = (cells.get(keywordCol) ?? '').trim();
    const raw = (cells.get(rankCol) ?? '').trim();
    if (!keyword) {
      if (raw) problems.push({ rowNumber, reason: 'Missing Keywords' });
      continue;
    }
    const n = Number(raw);
    const outside = raw === '' || raw === '-' || /^not\s*in\s*(top\s*)?100$/i.test(raw);
    if (!outside && !(Number.isInteger(n) && n >= 1 && n <= 100)) {
      problems.push({ rowNumber, reason: 'Ranks must be 1 to 100, "Not in 100" or empty' });
      continue;
    }
    const url = urlCol ? (cells.get(urlCol) ?? '').trim() : '';
    rows.push({ rowNumber, keyword, locationName: locationCol ? (cells.get(locationCol) ?? '').trim() || null : null, position: outside ? null : n, empty: raw === '', rankingUrl: /^https?:\/\//i.test(url) ? url.slice(0, 2000) : null });
  }
  return { rows, hasUrls: urlCol !== undefined, problems };
}

/** Every text in the first sheet, normalised: is this file about the run's keywords at all. */
export function sheetTexts(bytes: Uint8Array): Set<string> {
  return new Set([...readFirstSheet(bytes).values()].flatMap((r) => [...r.values()]).map((t) => t.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean));
}
