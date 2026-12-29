// Quotation PDF (PRD 4.6). Built with pdf-lib from the stored row each time it is needed, so the PDF
// always matches the quotation. Standard PDF fonts only print Latin text, so amounts read "INR 45,000.00".
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { QuoteScope, QuoteUnit, TimelinePhase } from '@opshub/shared';

export interface QuotePdfInput {
  number: string;
  date: Date;
  validUntil: Date;
  companyName: string;
  website: string | null;
  contactName: string | null;
  currency: string;
  items: Array<{ name: string; description: string | null; unit: QuoteUnit; price: string; timeline: TimelinePhase[]; scope?: QuoteScope | null }>;
  gstPercent: string | null;
  subtotal: string;
  tax: string;
  total: string;
  notes: string | null;
  /** Terms on every quotation; null for ones sent before templates, which keep the old wording. */
  commonTerms?: string[] | null;
  preparedBy: string | null;
}

export const SYSPREE = {
  name: 'SySpree Digital Pvt. Limited',
  lines: ["1101-B, 11th Floor, Dev Corpora, 'A' wing, Eastern Express Highway,", 'Cadbury Junction, Thane (W), 400601 Maharashtra, India'],
  contact: 'support@syspreesolutions.com  |  022 4604 8068  |  www.syspree.com',
  msme: 'MSME Regn: UDYAM-MH-33-0171059',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** DD MMM YYYY, calendar day in IST. */
export function pdfDate(d: Date): string {
  const ist = new Date(d.getTime() + 330 * 60_000);
  return `${String(ist.getUTCDate()).padStart(2, '0')} ${MONTHS[ist.getUTCMonth()]} ${ist.getUTCFullYear()}`;
}

export function money(currency: string, amount: string): string {
  const n = Number(amount);
  const fmt = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${currency} ${fmt.format(n)}`;
}

/** Keeps text the standard fonts can draw (WinAnsi); anything else becomes "?". */
export function safe(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\t/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?');
}

export const INK = rgb(0.12, 0.13, 0.16);
export const MUTED = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.86, 0.87, 0.9);
export const BRAND = rgb(0.16, 0.33, 0.85);
const BAND = rgb(0.95, 0.96, 0.99);

export const W = 595.28;
const H = 841.89;
export const M = 48;

export class Writer {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  constructor(
    private readonly doc: PDFDocument,
    readonly font: PDFFont,
    readonly bold: PDFFont,
  ) {
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([W, H]);
    this.pages.push(this.page);
    this.y = H - M;
  }

  /** Starts a new page unless `need` points still fit above the footer. */
  room(need: number) {
    if (this.y - need < M + 24) this.newPage();
  }

  text(t: string, x: number, size: number, opts: { font?: PDFFont; color?: ReturnType<typeof rgb>; y?: number } = {}) {
    this.page.drawText(safe(t), { x, y: opts.y ?? this.y, size, font: opts.font ?? this.font, color: opts.color ?? INK });
  }

  right(t: string, xRight: number, size: number, opts: { font?: PDFFont; color?: ReturnType<typeof rgb>; y?: number } = {}) {
    const f = opts.font ?? this.font;
    this.text(t, xRight - f.widthOfTextAtSize(safe(t), size), size, opts);
  }

  /** Splits text into lines no wider than `width`. */
  wrap(t: string, width: number, size: number, font: PDFFont = this.font): string[] {
    const out: string[] = [];
    for (const para of safe(t).split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) <= width) line = next;
        else {
          if (line) out.push(line);
          line = word;
          while (font.widthOfTextAtSize(line, size) > width && line.length > 1) {
            let cut = line.length - 1;
            while (cut > 1 && font.widthOfTextAtSize(line.slice(0, cut), size) > width) cut--;
            out.push(line.slice(0, cut));
            line = line.slice(cut);
          }
        }
      }
      out.push(line);
    }
    return out;
  }

  rule(color = LINE) {
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: W - M, y: this.y }, thickness: 0.7, color });
  }

  /** A smaller title inside a section. */
  subheading(t: string) {
    this.room(34);
    this.y -= 6;
    this.text(t, M, 9.5, { font: this.bold });
    this.y -= 14;
  }

  /** One "- line" per item, wrapped. */
  bullets(items: string[]) {
    for (const item of items) {
      const lines = this.wrap(item, W - 2 * M - 14, 8.5);
      this.room(lines.length * 12);
      this.text('-', M + 2, 8.5, { color: MUTED });
      for (const l of lines) {
        this.text(l, M + 14, 8.5);
        this.y -= 12;
      }
    }
  }

  heading(t: string) {
    this.room(40);
    this.y -= 22;
    this.text(t.toUpperCase(), M, 9, { font: this.bold, color: BRAND });
    this.y -= 8;
    this.rule();
    this.y -= 14;
  }
}

// The parts below are shared by the quotation and the contract (PRD 4.6, 4.9), so both read the same.

/** A new document with SySpree's letterhead on its first page. */
export async function startPdf(kind: string, number: string, companyName: string, meta: string[]): Promise<{ doc: PDFDocument; w: Writer }> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${kind} ${number} - ${safe(companyName)}`);
  doc.setAuthor(SYSPREE.name);
  doc.setCreator('SySpree Ops Hub');
  const w = new Writer(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold));
  const { bold } = w;
  w.page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: BRAND });
  w.y -= 6;
  w.text(SYSPREE.name, M, 16, { font: bold });
  w.right(kind.toUpperCase(), W - M, 16, { font: bold, color: BRAND });
  w.y -= 15;
  for (const l of SYSPREE.lines) {
    w.text(l, M, 8.5, { color: MUTED });
    w.y -= 11;
  }
  w.text(SYSPREE.contact, M, 8.5, { color: MUTED });
  const metaY = H - M - 6 - 15;
  w.right(number, W - M, 10, { font: bold, y: metaY });
  meta.forEach((l, i) => w.right(l, W - M, 8.5, { color: MUTED, y: metaY - 13 - i * 12 }));
  w.y -= 22;
  return { doc, w };
}

/** The shaded box with the client's name, contact and website. */
export function clientBox(w: Writer, label: string, q: Pick<QuotePdfInput, 'companyName' | 'contactName' | 'website'>) {
  const { bold } = w;
  const forLines = [q.contactName, q.website].filter((x): x is string => Boolean(x));
  const boxH = 30 + forLines.length * 12;
  w.page.drawRectangle({ x: M, y: w.y - boxH + 10, width: W - 2 * M, height: boxH, color: BAND });
  w.text(label, M + 12, 7.5, { font: bold, color: MUTED });
  w.y -= 14;
  w.text(q.companyName, M + 12, 11, { font: bold });
  for (const l of forLines) {
    w.y -= 12;
    w.text(l, M + 12, 9, { color: MUTED });
  }
  w.y -= 20;
}

/** Services with their prices, then the totals. */
export function pricing(w: Writer, q: Pick<QuotePdfInput, 'currency' | 'items' | 'gstPercent' | 'subtotal' | 'tax' | 'total'>) {
  const { font, bold } = w;
  w.heading('Services and pricing');
  const xBill = W - M - 190;
  const xAmt = W - M;
  w.text('SERVICE', M, 7.5, { font: bold, color: MUTED });
  w.text('BILLING', xBill, 7.5, { font: bold, color: MUTED });
  w.right(`AMOUNT (${q.currency})`, xAmt, 7.5, { font: bold, color: MUTED });
  w.y -= 8;
  w.rule();
  for (const [i, it] of q.items.entries()) {
    const desc = it.description ? w.wrap(it.description, xBill - M - 30, 8.5) : [];
    w.room(26 + desc.length * 11);
    w.y -= 16;
    w.text(`${i + 1}.`, M, 10, { color: MUTED });
    w.text(it.name, M + 16, 10, { font: bold });
    w.text(it.unit === 'MONTHLY' ? 'Per month' : 'One-time', xBill, 9.5);
    w.right(money(q.currency, it.price).replace(`${q.currency} `, ''), xAmt, 10);
    for (const d of desc) {
      w.y -= 11;
      w.text(d, M + 16, 8.5, { color: MUTED });
    }
    w.y -= 9;
    w.rule();
  }

  // Totals
  const xLabel = W - M - 220;
  const totalRow = (label: string, value: string, strong = false) => {
    w.room(18);
    w.y -= strong ? 20 : 15;
    w.text(label, xLabel, strong ? 11 : 9.5, { font: strong ? bold : font, color: strong ? INK : MUTED });
    w.right(value, xAmt, strong ? 11 : 9.5, { font: strong ? bold : font });
  };
  totalRow('Subtotal', money(q.currency, q.subtotal));
  if (q.gstPercent) totalRow(`GST (${Number(q.gstPercent)}%)`, money(q.currency, q.tax));
  totalRow('Total', money(q.currency, q.total), true);
  if (q.items.some((i) => i.unit === 'MONTHLY')) {
    w.y -= 13;
    w.right('Per month services are billed every month at the price shown.', xAmt, 8, { color: MUTED });
  }
}

/** Each service's phases with week ranges and a bar on a shared week scale. */
export function timelines(w: Writer, items: QuotePdfInput['items']) {
  const { bold } = w;
  const withTimeline = items.filter((i) => i.timeline.length);
  if (withTimeline.length) {
    w.heading('Timeline');
    const maxWeeks = Math.max(...withTimeline.map((i) => i.timeline.reduce((s, p) => s + p.weeks, 0)));
    const xBar = M + 250;
    const barW = W - M - xBar;
    for (const it of withTimeline) {
      w.room(20 + it.timeline.length * 15);
      w.text(it.name, M, 9.5, { font: bold });
      const weeks = it.timeline.reduce((s, p) => s + p.weeks, 0);
      w.right(`${weeks} week${weeks === 1 ? '' : 's'}${it.unit === 'MONTHLY' ? ', then monthly' : ''}`, W - M, 8.5, { color: MUTED });
      w.y -= 4;
      let start = 0;
      for (const p of it.timeline) {
        w.y -= 13;
        const from = start + 1;
        const to = start + p.weeks;
        w.text(from === to ? `Week ${from}` : `Weeks ${from}-${to}`, M + 10, 8.5, { color: MUTED });
        w.text(w.wrap(p.phase, 160, 8.5)[0] ?? '', M + 80, 8.5);
        w.page.drawRectangle({ x: xBar, y: w.y - 1, width: barW, height: 8, color: BAND });
        w.page.drawRectangle({ x: xBar + (start / maxWeeks) * barW, y: w.y - 1, width: Math.max(2, (p.weeks / maxWeeks) * barW), height: 8, color: BRAND });
        start = to;
      }
      w.y -= 16;
    }
  }

}

/** Scope per service, from its template (PRD 4.6). */
export function scopes(w: Writer, items: QuotePdfInput['items']) {
  const { font, bold } = w;
  for (const it of items) {
    const s = it.scope;
    if (!s || !(s.included.length || s.sections.length || s.clientNeeds.length)) continue;
    w.heading(`Scope: ${it.name}${s.plan && !it.name.includes(s.plan) ? ` (${s.plan})` : ''}`);
    if (s.included.length) {
      w.subheading('What is included');
      for (const r of s.included) {
        const label = w.wrap(r.label, 330, 8.5);
        const value = w.wrap(r.value || 'Included', 140, 8.5);
        const n = Math.max(label.length, value.length);
        w.room(n * 12);
        for (let i = 0; i < n; i++) {
          if (label[i]) w.text(label[i]!, M + 2, 8.5);
          if (value[i]) w.right(value[i]!, W - M, 8.5, { font: r.value ? bold : font, color: r.value ? INK : MUTED });
          w.y -= 12;
        }
      }
    }
    for (const x of s.sections) {
      w.subheading(x.title);
      w.bullets(x.items);
    }
    if (s.clientNeeds.length) {
      w.subheading('What we need from you');
      w.bullets(s.clientNeeds);
    }
  }

}

export function notes(w: Writer, text: string | null) {
  if (!text) return;
  w.heading('Notes');
  for (const l of w.wrap(text, W - 2 * M, 9)) {
    w.room(13);
    w.text(l, M, 9);
    w.y -= 12;
  }
}

/** Each service's own terms. */
export function serviceTerms(w: Writer, items: QuotePdfInput['items']) {
  for (const it of items) {
    if (!it.scope?.terms.length) continue;
    w.subheading(`${it.name}: terms`);
    w.bullets(it.scope.terms);
  }
}

/** Registration line and page numbers on every page. */
export function footers(w: Writer, number: string) {
  w.pages.forEach((p, i) => {
    p.drawText(safe(`${SYSPREE.msme}`), { x: M, y: 26, size: 7.5, font: w.font, color: MUTED });
    const label = `${number}  |  Page ${i + 1} of ${w.pages.length}`;
    p.drawText(label, { x: W - M - w.font.widthOfTextAtSize(label, 7.5), y: 26, size: 7.5, font: w.font, color: MUTED });
  });
}

export async function buildQuotePdf(q: QuotePdfInput): Promise<Uint8Array> {
  const { doc, w } = await startPdf('Quotation', q.number, q.companyName, [`Date: ${pdfDate(q.date)}`, `Valid until: ${pdfDate(q.validUntil)}`]);
  const { bold } = w;
  clientBox(w, 'PREPARED FOR', q);
  pricing(w, q);
  timelines(w, q.items);
  scopes(w, q.items);
  notes(w, q.notes);

  w.heading('Terms');
  const terms = [
    `Prices are in ${q.currency}${q.gstPercent ? ` and GST at ${Number(q.gstPercent)}% is added as shown` : ''}.`,
    `This quotation is valid until ${pdfDate(q.validUntil)}.`,
    ...(q.commonTerms ?? ['Timelines start once we have the content, access and approvals we need from you.', 'Work outside the scope above is quoted separately.']),
  ];
  for (const [i, t] of terms.entries()) {
    const lines = w.wrap(t, W - 2 * M - 16, 8.5);
    w.room(lines.length * 12);
    w.text(`${i + 1}.`, M, 8.5, { color: MUTED });
    for (const l of lines) {
      w.text(l, M + 16, 8.5, { color: MUTED });
      w.y -= 12;
    }
  }

  serviceTerms(w, q.items);

  // Signature
  w.room(80);
  w.y -= 28;
  w.text(`For ${SYSPREE.name}`, M, 9.5, { font: bold });
  w.y -= 36;
  w.page.drawLine({ start: { x: M, y: w.y }, end: { x: M + 170, y: w.y }, thickness: 0.7, color: MUTED });
  w.y -= 12;
  w.text(q.preparedBy ? `${q.preparedBy}, Authorised signatory` : 'Authorised signatory', M, 8.5, { color: MUTED });

  footers(w, q.number);
  return doc.save();
}
