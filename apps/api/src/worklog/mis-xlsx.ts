// Builds the daily MIS Excel file in SySpree's existing template layout (the one people send today):
// Client | Product | Staff Name | Activity | No Of Activities | Date (dd-mm-yyyy) | Time Spent (hr : min) | Comments
// with a yellow, bold total of the time column under the last row. Written by hand as OOXML and zipped
// with fflate, so the API needs no spreadsheet library.
import { strToU8, zipSync } from 'fflate';

export interface MisRow {
  client: string;
  product: string;
  person: string;
  activity: string;
  qty: number;
  /** YYYY-MM-DD */
  date: string;
  minutes: number;
  comments: string;
}

const HEADERS = ['Client', 'Product', 'Staff Name', 'Activity', 'No Of Activities', 'Date (dd-mm-yyyy)', 'Time Spent (hr : min)', 'Comments'];
const WIDTHS = [32, 12, 20, 26, 10, 14, 14, 60];

const esc = (s: string) =>
  s
    // Characters XML 1.0 does not allow.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const col = (i: number) => String.fromCharCode(65 + i);

/** Excel's day number for a date (1900 date system). */
export function excelDay(ymd: string): number {
  return Math.round((Date.parse(`${ymd}T00:00:00.000Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

// Style ids (cellXfs order below): 0 default, 1 header, 2 text, 3 number, 4 date, 5 time, 6 total.
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="dd\\-mm\\-yyyy"/><numFmt numFmtId="165" formatCode="h:mm:ss"/><numFmt numFmtId="166" formatCode="[h]:mm:ss"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E1F2"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="166" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const str = (ref: string, v: string, s: number) => `<c r="${ref}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
const num = (ref: string, v: number, s: number) => `<c r="${ref}" s="${s}"><v>${v}</v></c>`;

function sheetXml(rows: MisRow[]): string {
  const out: string[] = [];
  out.push(`<row r="1">${HEADERS.map((h, i) => str(`${col(i)}1`, h, 1)).join('')}</row>`);
  rows.forEach((r, i) => {
    const n = i + 2;
    out.push(
      `<row r="${n}">` +
        str(`A${n}`, r.client, 2) +
        str(`B${n}`, r.product, 2) +
        str(`C${n}`, r.person, 2) +
        str(`D${n}`, r.activity, 2) +
        num(`E${n}`, r.qty, 3) +
        num(`F${n}`, excelDay(r.date), 4) +
        num(`G${n}`, +(r.minutes / 1440).toFixed(10), 5) +
        str(`H${n}`, r.comments, 2) +
        `</row>`,
    );
  });
  const totalRow = rows.length + 2;
  const minutes = rows.reduce((t, r) => t + r.minutes, 0);
  const sum = rows.length ? `<f>SUM(G2:G${totalRow - 1})</f>` : '';
  out.push(`<row r="${totalRow}"><c r="G${totalRow}" s="6">${sum}<v>${+(minutes / 1440).toFixed(10)}</v></c></row>`);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${WIDTHS.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${out.join('')}</sheetData>
</worksheet>`;
}

/** The workbook as bytes: one sheet, "MIS". */
export function buildMisXlsx(rows: MisRow[]): Uint8Array {
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="MIS" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(STYLES),
    'xl/worksheets/sheet1.xml': strToU8(sheetXml(rows)),
  };
  return zipSync(files, { level: 6 });
}

const ORD = (d: number) => (d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "12th October 2026", as in the file names people already send. */
export function longDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return `${d}${ORD(d)} ${MONTHS[m - 1]} ${y}`;
}

/** "Siddesh MIS - 12th October 2026.xlsx" or "SEO Team MIS - 1st to 7th ...". */
export function misFileName(who: string, from: string, to: string): string {
  const when = from === to ? longDate(from) : `${longDate(from)} to ${longDate(to)}`;
  return `${who} MIS - ${when}.xlsx`.replace(/[\\/:*?"<>|]/g, '');
}
