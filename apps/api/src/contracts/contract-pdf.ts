// Contract PDF (PRD 4.9): the won quotation's services, prices, scope and terms, then the contract terms
// and a place for both sides to sign. Same look and parts as the quotation PDF.
import type { QuoteSection } from '@opshub/shared';
import { M, MUTED, SYSPREE, W, clientBox, footers, notes, pdfDate, pricing, scopes, serviceTerms, startPdf, timelines, type QuotePdfInput, type Writer } from '../quotes/quote-pdf';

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
