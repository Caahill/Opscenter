// Text typed into Ask Ops Hub ("Log 2h on Example Pty Ltd, on-page fixes"), read into a draft for the
// Daily Log form. The person still picks the client and presses Save.
export const LOG_DRAFT_KEY = 'opshub.logDraft';

export interface LogDraft {
  minutes: number;
  title: string;
}

/** Null when the text is not about logging time. */
export function readLogText(text: string): LogDraft | null {
  if (!/^\s*log\b/i.test(text)) return null;
  const h = /(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)\b/i.exec(text);
  const m = /(\d+)\s*(?:m|min|mins|minutes?)\b/i.exec(text);
  const minutes = Math.min(1440, Math.round(Number(h?.[1] ?? 0) * 60) + Number(m?.[1] ?? 0));
  const title = text
    .replace(/^\s*log\b/i, '')
    .replace(h?.[0] ?? '', '')
    .replace(m?.[0] ?? '', '')
    .replace(/^\s*(?:my last|last|my work|work|on|for|of|:|,)*\s*/i, '')
    .trim();
  return { minutes, title };
}
