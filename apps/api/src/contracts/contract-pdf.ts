// Contract PDF (PRD 4.9): the won quotation's services, prices, scope and terms, then the contract terms
// and a place for both sides to sign. Same look and parts as the quotation PDF.
import { createHash } from 'node:crypto';
import { SIGN_BOX, type QuoteSection } from '@opshub/shared';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { INK, M, MUTED, SYSPREE, W, clientBox, footers, notes, pdfDate, safe, pricing, scopes, serviceTerms, startPdf, timelines, Writer, type QuotePdfInput } from '../quotes/quote-pdf';

export interface ContractPdfInput extends Omit<QuotePdfInput, 'validUntil' | 'preparedBy' | 'commonTerms'> {
  quotationNumber: string;
  startsOn: Date | null;
  months: number | null;
  /** Terms the client accepted with the quotation. */
  quotationTerms: string[];
  clauses: QuoteSection[];
}

const GAP = 24;

/** Period in words: a set number of months, or until the work is done or a side ends it. */
export function periodText(c: Pick<ContractPdfInput, 'startsOn' | 'months' | 'items'>): string[] {
  const monthly = c.items.some((i) => i.unit === 'MONTHLY');
  return [
    c.startsOn ? `Starts on ${pdfDate(c.startsOn)}.` : 'Starts on the day both sides have signed.',
    c.months ? `Runs for ${c.months} month${c.months === 1 ? '' : 's'}.` : monthly ? 'Monthly services run until either side ends them.' : 'Runs until the services are delivered.',
  ];
}

/** Two columns: SySpree on the left, the client on the right. */
function signatures(w: Writer, c: ContractPdfInput) {
  const colW = (W - 2 * M - GAP) / 2;
  const cols = [
    { x: M, party: `For ${SYSPREE.name}`, name: '' },
    { x: M + colW + GAP, party: `For ${c.companyName}`, name: c.contactName ?? '' },
  ];
  // Kept together on one page.
  w.room(190);
  w.heading('Signatures');
  const top = w.y;
  for (const col of cols) {
    w.y = top;
    for (const l of w.wrap(col.party, colW, 9.5, w.bold)) {
      w.text(l, col.x, 9.5, { font: w.bold });
      w.y -= 12;
    }
    w.y = top - 66;
    for (const [label, value] of [['Signature', ''], ['Name', col.name], ['Title', ''], ['Date', '']] as const) {
      if (value) w.text(w.wrap(value, colW - 60, 9)[0] ?? '', col.x + 56, 9);
      w.text(label, col.x, 8.5, { color: MUTED });
      w.page.drawLine({ start: { x: col.x + 52, y: w.y - 3 }, end: { x: col.x + colW, y: w.y - 3 }, thickness: 0.7, color: MUTED });
      w.y -= 24;
    }
  }
}

export async function buildContractPdf(c: ContractPdfInput): Promise<Uint8Array> {
  const { doc, w } = await startPdf('Contract', c.number, c.companyName, [`Date: ${pdfDate(c.date)}`, `From quotation: ${c.quotationNumber}`]);
  clientBox(w, 'CLIENT', c);
  for (const l of w.wrap(`This contract is between ${SYSPREE.name} ("SySpree") and ${c.companyName} ("the client").`, W - 2 * M, 9.5)) {
    w.text(l, M, 9.5);
    w.y -= 13;
  }
  pricing(w, c);
  w.heading('Period');
  w.bullets(periodText(c));
  timelines(w, c.items);
  scopes(w, c.items);
  notes(w, c.notes);

  w.heading('Terms');
  c.clauses.forEach((s, i) => {
    w.subheading(`${i + 1}. ${s.title}`);
    w.bullets(s.items);
  });
  if (c.quotationTerms.length) {
    w.subheading(`Terms accepted with quotation ${c.quotationNumber}`);
    w.bullets(c.quotationTerms);
  }
  serviceTerms(w, c.items);

  signatures(w, c);
  footers(w, c.number);
  return doc.save();
}

export interface OnlineSignature {
  number: string;
  companyName: string;
  name: string;
  jobTitle: string | null;
  /** Points in SIGN_BOX per stroke; null writes the typed name as the signature. */
  strokes: Array<Array<[number, number]>> | null;
  at: Date;
}

const clock = (d: Date, addMinutes: number) => new Date(d.getTime() + addMinutes * 60_000).toISOString().slice(11, 16);

/**
 * The exact PDF the client was sent, untouched, plus one page with their signature. That page carries the
 * fingerprint (SHA-256) of the sent file, so anyone can check which text was signed.
 */
export async function signContractPdf(sent: Uint8Array, s: OnlineSignature): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sent);
  const w = new Writer(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold));
  w.y -= 10;
  w.text('Signature page', M, 16, { font: w.bold });
  w.right(s.number, W - M, 10, { font: w.bold });
  w.heading('Signed by the client');
  for (const l of w.wrap(`I have read contract ${s.number} between ${SYSPREE.name} and ${s.companyName}, I agree to it, and I am allowed to sign it for ${s.companyName}.`, W - 2 * M, 9.5)) {
    w.text(l, M, 9.5);
    w.y -= 13;
  }
  const boxW = 270;
  const boxH = (boxW * SIGN_BOX.h) / SIGN_BOX.w;
  w.y -= 10;
  const top = w.y;
  if (s.strokes) {
    const k = boxW / SIGN_BOX.w;
    for (const stroke of s.strokes) {
      // A dot is a stroke of one point; a tiny line shows it.
      const pts = stroke.length > 1 ? stroke : [stroke[0]!, [stroke[0]![0] + 1, stroke[0]![1]] as const];
      const path = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * k).toFixed(1)} ${(y * k).toFixed(1)}`).join(' ');
      w.page.drawSvgPath(path, { x: M, y: top, borderColor: INK, borderWidth: 1.4 });
    }
  } else {
    const hand = await doc.embedFont(StandardFonts.TimesRomanItalic);
    const size = Math.min(34, (34 * (boxW - 8)) / hand.widthOfTextAtSize(safe(s.name), 34));
    w.text(s.name, M + 4, size, { font: hand, y: top - boxH + 22 });
  }
  w.y = top - boxH;
  w.page.drawLine({ start: { x: M, y: w.y }, end: { x: M + boxW, y: w.y }, thickness: 0.7, color: MUTED });
  w.y -= 20;
  const rows: Array<[string, string]> = [
    ['Name', s.name],
    ...(s.jobTitle ? ([['Title', s.jobTitle]] as Array<[string, string]>) : []),
    ['For', s.companyName],
    ['Signed on', `${pdfDate(s.at)}, ${clock(s.at, 330)} India time (${clock(s.at, 0)} UTC)`],
    ['How', `Online, with the private link SySpree emailed for this contract. ${s.strokes ? 'Signature drawn on screen.' : 'Name typed as signature.'}`],
    ['Contract file', `SHA-256 ${createHash('sha256').update(sent).digest('hex')}`],
  ];
  for (const [label, value] of rows) {
    w.text(label, M, 8.5, { color: MUTED });
    for (const l of w.wrap(value, W - 2 * M - 80, 9)) {
      w.text(l, M + 80, 9);
      w.y -= 13;
    }
    w.y -= 4;
  }
  w.y -= 6;
  for (const l of w.wrap('The pages before this one are the contract exactly as SySpree sent it. The contract file code above belongs to that file and changes if a single letter in it changes.', W - 2 * M, 8.5)) {
    w.text(l, M, 8.5, { color: MUTED });
    w.y -= 12;
  }
  w.y = 26;
  w.text(SYSPREE.msme, M, 7.5, { color: MUTED });
  w.right(`${s.number}  |  Signature page`, W - M, 7.5, { color: MUTED });
  return doc.save();
}
