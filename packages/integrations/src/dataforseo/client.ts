// DataForSEO client (PRD 6.4 New run). Live mode posts to the Live Regular SERP endpoint with the
// account's login; fake mode answers from the keyword itself so runs work locally and in tests without
// calling (or paying for) DataForSEO. AGENTS.md: tests never call the real service.
import { createHash } from 'node:crypto';
import { LiveSerper } from './serper';
import { buildLiveRequest, mapLiveResponse, normalizeMatchDomain, type RankResult, type RankRow } from './rank-check';

/** Where ranks come from: serper (as SERP Console), dataforseo, or fake (invented, local and tests only). */
export type RankProvider = 'serper' | 'dataforseo' | 'fake';

/** RANK_PROVIDER decides; without it the older DATAFORSEO_MODE does. */
export function rankProviderOf(env: { RANK_PROVIDER?: string; DATAFORSEO_MODE?: string }): RankProvider {
  if (env.RANK_PROVIDER === 'serper' || env.RANK_PROVIDER === 'dataforseo' || env.RANK_PROVIDER === 'fake') return env.RANK_PROVIDER;
  return env.DATAFORSEO_MODE === 'live' ? 'dataforseo' : 'fake';
}

export interface DataForSeoClient {
  readonly mode: 'live' | 'fake';
  readonly provider?: RankProvider;
  /** One keyword's rank for the client's site. */
  rank(row: RankRow): Promise<RankResult>;
}

export const LIVE_ENDPOINT_URL = 'https://api.dataforseo.com/v3/serp/google/organic/live/regular';
/** DataForSEO advises 120 s for Live calls; a little more for the network. */
const TIMEOUT_MS = 130_000;

export class LiveDataForSeo implements DataForSeoClient {
  readonly mode = 'live' as const;
  constructor(private readonly cfg: { login: string; password: string; fetchImpl?: typeof fetch; timeoutMs?: number }) {}

  async rank(row: RankRow): Promise<RankResult> {
    const auth = `Basic ${Buffer.from(`${this.cfg.login}:${this.cfg.password}`).toString('base64')}`;
    try {
      const res = await (this.cfg.fetchImpl ?? fetch)(LIVE_ENDPOINT_URL, {
        method: 'POST',
        headers: { authorization: auth, 'content-type': 'application/json' },
        body: JSON.stringify([buildLiveRequest(row)]),
        signal: AbortSignal.timeout(this.cfg.timeoutMs ?? TIMEOUT_MS),
      });
      return mapLiveResponse({ body: await res.json() }, row);
    } catch (err) {
      return mapLiveResponse({ transportError: err instanceof Error ? err : new Error('DataForSEO request failed') }, row);
    }
  }
}

/**
 * Invented but steady answers: the same keyword always gets the same rank. A keyword with "missing"
 * in it is not in the top 100; one with "flaky" fails once before it works (to show retries).
 */
// Shared by every fake in the process, as the worker makes a client per job run.
const failedOnce = new Set<string>();

export class FakeDataForSeo implements DataForSeoClient {
  readonly mode = 'fake' as const;
  readonly calls: RankRow[] = [];

  async rank(row: RankRow): Promise<RankResult> {
    this.calls.push(row);
    const key = row.keyword.toLowerCase();
    if (key.includes('flaky') && !failedOnce.has(key)) {
      failedOnce.add(key);
      return mapLiveResponse({ body: { status_code: 20000, tasks: [{ status_code: 50000, status_message: 'Internal Error.' }] } }, row);
    }
    const domain = normalizeMatchDomain(row.fullUrl) ?? 'example.com';
    const n = createHash('sha256').update(key).digest()[0]!;
    const position = key.includes('missing') ? null : 1 + (n % 60);
    const items = position
      ? [
          { type: 'organic', rank_group: Math.max(1, position - 1), url: `https://other-${n}.example.net/`, domain: `other-${n}.example.net` },
          { type: 'organic', rank_group: position, url: `https://www.${domain}/${key.replace(/[^a-z0-9]+/g, '-')}`, domain: `www.${domain}` },
        ]
      : [];
    return mapLiveResponse({ body: { status_code: 20000, tasks: [{ status_code: position ? 20000 : 40102, result: [{ items, pages_count: 10 }] }] } }, row);
  }
}

export function dataForSeoFromEnv(env: { RANK_PROVIDER?: string; SERPER_API_KEY?: string; DATAFORSEO_MODE?: string; DATAFORSEO_LOGIN?: string; DATAFORSEO_PASSWORD?: string }): DataForSeoClient {
  const provider = rankProviderOf(env);
  if (provider === 'serper') return new LiveSerper({ apiKey: env.SERPER_API_KEY?.trim() ?? '' });
  if (provider === 'dataforseo') {
    if (!env.DATAFORSEO_LOGIN || !env.DATAFORSEO_PASSWORD) throw new Error('DataForSEO needs DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD');
    return new LiveDataForSeo({ login: env.DATAFORSEO_LOGIN, password: env.DATAFORSEO_PASSWORD });
  }
  return new FakeDataForSeo();
}
