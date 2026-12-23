// Serper.dev as the rank source (PRD 6.4 New run), ported from SERP Console's serperClient.ts. In
// November 2026 DataForSEO confirmed its Google pages were not reliable, so SERP Console moved to Serper
// and Ops Hub checks the same way: country and language only (Serper's advice for country tracking),
// up to 10 pages of 10 results, a repeated address never takes a second place, and reading stops on the
// page where the client's site shows up. Each page is one Serper credit.
import type { DataForSeoClient } from './client';
import { mapLiveResponse, normalizeSeDomain, type RankResult, type RankRow } from './rank-check';

export const SERPER_URL = 'https://google.serper.dev/search';
const MAX_PAGES = 10;
const TIMEOUT_MS = 30_000;

/** Google domain to Serper's country code: "google.com.au" is au, "google.com" is us, .uk is gb. */
export function serperCountry(seDomain: string): string {
  const host = normalizeSeDomain(seDomain);
  if (!host || host === 'google.com') return 'us';
  const tld = host.split('.').pop()!;
  return tld === 'uk' ? 'gb' : tld;
}

const LANGUAGES: Record<string, string> = { english: 'en', hindi: 'hi', arabic: 'ar', french: 'fr', german: 'de', spanish: 'es' };
export const serperLanguage = (name: string) => LANGUAGES[name.trim().toLowerCase()] ?? 'en';

/** One key per result page: no "www.", trailing slash or tracking parameters. */
export function resultKey(url: string): string {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(srsltid|utm_|gclid|fbclid)/i.test(k)) u.searchParams.delete(k);
    const query = u.searchParams.toString();
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${query ? `?${query}` : ''}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

export class LiveSerper implements DataForSeoClient {
  readonly mode = 'live' as const;
  readonly provider = 'serper' as const;
  constructor(private readonly cfg: { apiKey: string; fetchImpl?: typeof fetch }) {}

  async rank(row: RankRow): Promise<RankResult> {
    if (!this.cfg.apiKey) return { ok: false, retryable: false, error: 'SERPER_API_KEY is not set on the worker' };
    const gl = serperCountry(row.seDomain);
    const hl = serperLanguage(row.languageName);
    const items: Array<{ type: 'organic'; rank_group: number; url: string }> = [];
    const seen = new Set<string>();
    for (let page = 1; page <= MAX_PAGES; page++) {
      let res: Response;
      let body: { organic?: unknown; message?: unknown };
      try {
        res = await (this.cfg.fetchImpl ?? fetch)(SERPER_URL, {
          method: 'POST',
          headers: { 'X-API-KEY': this.cfg.apiKey, 'content-type': 'application/json' },
          body: JSON.stringify({ q: row.keyword, gl, hl, page }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        body = ((await res.json().catch(() => null)) ?? {}) as typeof body;
      } catch {
        return { ok: false, retryable: true, error: `Serper did not answer (page ${page})` };
      }
      if (!res.ok) {
        // 400, 401 and 403 are a wrong key or no credits left: trying again cannot help. 429 and 5xx can.
        const why = typeof body.message === 'string' ? `: ${body.message.slice(0, 150)}` : '';
        return { ok: false, retryable: res.status === 429 || res.status >= 500, error: `Serper answered ${res.status}${why}` };
      }
      // A page without the list is an answer we cannot read, never "not ranking".
      if (page === 1 && !Array.isArray(body.organic)) return { ok: false, retryable: true, error: 'Serper sent an unexpected answer' };
      const links = (Array.isArray(body.organic) ? (body.organic as Array<{ link?: unknown }>) : []).map((o) => o?.link).filter((l): l is string => typeof l === 'string' && !!l);
      for (const link of links) {
        const key = resultKey(link);
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({ type: 'organic', rank_group: items.length + 1, url: link });
      }
      // The same matching as every other source; the list counts as complete once Google runs out.
      const end = links.length === 0 || page === MAX_PAGES;
      const found = mapLiveResponse({ body: { status_code: 20000, tasks: [{ status_code: 20000, result: [{ items, pages_count: end ? MAX_PAGES : page }] }] } }, row);
      if (end || (found.ok && found.position !== null)) return found;
    }
    return { ok: false, retryable: true, error: 'The search was not fully read' };
  }
}
