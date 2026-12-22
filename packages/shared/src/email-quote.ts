// Splits an email body into what the sender wrote and the earlier emails they quoted below it,
// so a thread can show the new text and fold the history (as Gmail does). Pure text work: the
// body may already be masked, and masked tokens pass through untouched.

const ON_WROTE = /^\s*>?\s*On\b.*\bwrote:\s*$/i;
const ON_START = /^\s*>?\s*On\b/i;
const ORIGINAL = /^\s*-{2,}\s*(Original Message|Forwarded message)\s*-{2,}\s*$/i;
const OUTLOOK_FROM = /^\s*\**From:\**\s/i;
const OUTLOOK_NEXT = /^\s*\**(Sent|Date|To|Subject):\**\s/i;
const QUOTED = /^\s*>/;

function quoteStart(lines: string[]): number {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (ON_WROTE.test(line)) return i;
    // "On 21 Dec 2026, at 8:19 pm, Team <x@y.com>" + "wrote:" on the next line or two.
    if (ON_START.test(line) && lines.slice(i + 1, i + 3).some((l) => /\bwrote:\s*$/i.test(l))) return i;
    if (ORIGINAL.test(line)) return i;
    if (OUTLOOK_FROM.test(line) && lines.slice(i + 1, i + 5).some((l) => OUTLOOK_NEXT.test(l))) return i;
    if (QUOTED.test(line)) {
      const rest = lines.slice(i).filter((l) => l.trim() !== '');
      if (rest.filter((l) => QUOTED.test(l)).length / rest.length >= 0.6) return i;
    }
  }
  return -1;
}

export function splitQuotedText(body: string): { main: string; quoted: string | null } {
  // U+FFFC is where Apple Mail had an inline image; it shows as a box, so drop it.
  const clean = body.replace(/\uFFFC/g, '');
  const lines = clean.split(/\r?\n/);
  const at = quoteStart(lines);
  if (at <= 0) return { main: clean.trimEnd(), quoted: null };
  const main = lines.slice(0, at).join('\n').trimEnd();
  if (!main.trim()) return { main: clean.trimEnd(), quoted: null };
  return { main, quoted: lines.slice(at).join('\n').trim() };
}
