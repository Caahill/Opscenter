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

export type EmailPart = { kind: 'text'; text: string } | { kind: 'link'; href: string; label: string } | { kind: 'image'; alt: string };

// "<https://...>" as plain-text emails write links, possibly wrapped over several lines, a bare
// https link, or "[image: Alt]" where the HTML version had a picture.
const LINKISH = /<(https?:\/\/[^<>\s]+(?:\s*\n\s*[^<>\s]+)*)>|(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])|\[image:\s*([^\]]{0,200}?)\s*\]/g;

/**
 * Splits plain email text so long tracking links show as a short link (the site's name) and image
 * placeholders as their alt text, as a mail app would. Only http and https links become links.
 */
export function emailParts(text: string): EmailPart[] {
  const parts: EmailPart[] = [];
  // Links written as "<https://...>": plain-text email's way of hanging a link on the words before it.
  const bracketed = new Set<EmailPart>();
  let at = 0;
  for (const m of text.matchAll(LINKISH)) {
    const start = m.index;
    if (start > at) parts.push({ kind: 'text', text: text.slice(at, start) });
    if (m[3] !== undefined) {
      parts.push({ kind: 'image', alt: m[3].replace(/\s+/g, ' ').trim() });
    } else {
      const href = (m[1] ?? m[2] ?? '').replace(/\s+/g, '');
      let label = href;
      try {
        label = new URL(href).hostname.replace(/^www\./, '');
      } catch {
        // Not a valid address: keep it as plain text.
        parts.push({ kind: 'text', text: m[0] });
        at = start + m[0].length;
        continue;
      }
      const link: EmailPart = { kind: 'link', href, label };
      if (m[1] !== undefined) bracketed.add(link);
      parts.push(link);
    }
    at = start + m[0].length;
  }
  if (at < text.length) parts.push({ kind: 'text', text: text.slice(at) });
  return labelLinks(parts, bracketed);
}

/**
 * Plain-text emails put a link on the line after its words ("Privacy policy" then "<https://...>",
 * or an image's alt text then its link). Use those words as the link, as the HTML version did.
 */
function labelLinks(parts: EmailPart[], bracketed: Set<EmailPart>): EmailPart[] {
  const out: EmailPart[] = [];
  for (const p of parts) {
    const prev = out.at(-1);
    if (p.kind === 'link' && prev) {
      // An image's alt text, with at most a line break between it and the link.
      const before = out.at(-2);
      if (prev.kind === 'text' && !prev.text.trim() && before?.kind === 'image' && before.alt) {
        out.splice(-2, 2, { ...p, label: before.alt });
        continue;
      }
      if (prev.kind === 'image' && prev.alt) {
        out[out.length - 1] = { ...p, label: prev.alt };
        continue;
      }
      // A bare link takes the words before it only when it starts its own line.
      if (prev.kind === 'text' && (bracketed.has(p) || /\n[ \t]*$/.test(prev.text))) {
        const m = /(^|\n)([^\n]{1,40}?)[ \t]*\n?[ \t]*$/.exec(prev.text);
        const words = m?.[2]?.trim();
        if (m && words && !/[.:]$/.test(words)) {
          const rest = prev.text.slice(0, m.index + m[1]!.length);
          if (rest) out[out.length - 1] = { kind: 'text', text: rest };
          else out.pop();
          out.push({ ...p, label: words });
          continue;
        }
      }
    }
    out.push(p);
  }
  return out;
}

/** One line of an email for lists and folded messages: link and image words, no addresses. */
export function emailPreview(text: string): string {
  return emailParts(text)
    .map((p) => (p.kind === 'text' ? p.text : p.kind === 'image' ? p.alt : p.label))
    .join('')
    // A snippet can stop inside a link: drop what is left of it (long unbroken tokens, a lone "<").
    .replace(/\S{30,}/g, ' ')
    .replace(/<(?=\s|$)|<(?=[^\s>]+(\s|$))/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
