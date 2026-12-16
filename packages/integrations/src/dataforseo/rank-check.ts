// Ranking checks with DataForSEO (PRD 6.4 New run), ported from SERP Console's engine
// (backend/dataforseo/buildRequest.js, targetMatch.js and mapResponse.js) so Ops Hub gives the same
// ranks. Live Regular SERP, desktop, top 100, without `target`: Google now hides many results behind
// google.<tld>/goto links, so the whole top 100 comes back and the client's own site is matched here
// (the row's URL pattern, then only the client's own domain). Pure functions; no network here.

export const NOT_IN_100 = 'Not in 100';

/** One keyword row of the team's Excel template. */
export interface RankRow {
  keyword: string;
  /** "URL": the target pattern, e.g. "*example.*". */
  targetUrl: string;
  /** "Full URL": the client's real domain, e.g. "example.com". */
  fullUrl: string | null;
  locationName: string;
  seDomain: string;
  languageName: string;
}

export interface LiveRequest {
  keyword: string;
  location_name: string;
  se_domain: string;
  language_name: string;
  device: 'desktop';
  os: 'windows';
  depth: number;
  stop_crawl_on_match?: Array<{ match_type: 'with_subdomains'; match_value: string }>;
  find_targets_in?: string[];
}

const DEPTH = 100;
const HOSTNAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

/** "Google.co.in" or "https://www.google.co.in/" to "google.co.in". */
export function normalizeSeDomain(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#]/)[0]!
    .replace(/^www\./, '')
    .replace(/\.$/, '');
}

/** The client's site as a bare domain, or null when it is not one (e.g. "*brand.*"). */
export function normalizeMatchDomain(raw: string | null | undefined): string | null {
  const host = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#]/)[0]!
    .replace(/^[^@]*@/, '')
    .replace(/:\d+$/, '')
    .replace(/^www\./, '')
    .replace(/\.$/, '');
  return HOSTNAME.test(host) ? host : null;
}

export function buildLiveRequest(row: RankRow): LiveRequest {
  const payload: LiveRequest = {
    keyword: row.keyword,
    location_name: row.locationName,
    se_domain: normalizeSeDomain(row.seDomain),
    language_name: row.languageName,
    device: 'desktop',
    os: 'windows',
    depth: DEPTH,
  };
  const domain = normalizeMatchDomain(row.fullUrl);
  // Stops the crawl early (and cheaper) once the client shows up; never changes the result.
  if (domain) {
    payload.stop_crawl_on_match = [{ match_type: 'with_subdomains', match_value: domain }];
    payload.find_targets_in = ['organic'];
  }
  return payload;
}

// ---- matching -------------------------------------------------------------------------------

interface SerpItem {
  type?: string;
  rank_group?: number;
  url?: string;
  domain?: string;
  breadcrumb?: string;
}

const forTarget = (v: unknown) =>
  String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');

/** DataForSEO's target rules: "*" matches anything; protocol, "www." and a trailing "/" are ignored. */
export function createTargetMatcher(target: string): ((url: string) => boolean) | null {
  const pattern = forTarget(target);
  if (!pattern || /^\*+$/.test(pattern)) return null;
  const re = new RegExp(`^${pattern.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
  return (url) => re.test(forTarget(url));
}

const GOOGLE_REDIRECT = /^https?:\/\/(www\.)?google\.[a-z.]+\/(goto|url)\?/i;

/** "https://www.site.com › services › …" to "https://www.site.com/services". */
export function urlFromBreadcrumb(breadcrumb: unknown): string | null {
  const parts = String(breadcrumb ?? '')
    .split(/\s*[›»>]\s*/)
    .map((p) => p.trim())
    .filter((p) => p && !/^(…|\.\.\.)$/.test(p));
  const host = parts[0];
  if (!host || !/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?\/?$/i.test(host)) return null;
  const base = /^https?:\/\//i.test(host) ? host.replace(/\/$/, '') : `https://${host.replace(/\/$/, '')}`;
  const path = parts
    .slice(1)
    .map((p) => p.replace(/[…]+$|\.\.\.$/, '').trim())
    .filter(Boolean);
  return path.length ? `${base}/${path.join('/')}` : base;
}

/** The address to match an item on: its url, or the breadcrumb's for a Google redirect link. */
export function itemAddress(item: SerpItem): string | null {
  if (typeof item?.url !== 'string') return null;
  return GOOGLE_REDIRECT.test(item.url) ? urlFromBreadcrumb(item.breadcrumb) : item.url;
}

function hostOf(address: string): string | null {
  try {
    return new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** Only the client's own domain counts: "*brand.*" also matches brandtools.com. */
function onClientSite(item: SerpItem, domain: string): boolean {
  const hosts: string[] = [];
  const address = itemAddress(item);
  if (address) hosts.push(hostOf(address) ?? '');
  if (typeof item.domain === 'string' && !/^(www\.)?google\./i.test(item.domain)) hosts.push(item.domain.toLowerCase().replace(/^www\./, ''));
  const known = hosts.filter(Boolean);
  if (!known.length) return true;
  return known.some((h) => h === domain || h.endsWith(`.${domain}`));
}

// ---- response -------------------------------------------------------------------------------

export type RankResult =
  | { ok: true; position: number | null; display: string; rankingUrl: string | null }
  | { ok: false; retryable: boolean; error: string };

const RETRYABLE = new Set([40101, 40103, 40106, 40202]);
const retryableCode = (code: number) => RETRYABLE.has(code) || (code >= 50000 && code < 60000);

/** A "not found" is trusted only when the crawl reached the full depth (a shallow crawl gave false "Not in 100"s). */
function fullDepth(result: { pages_count?: unknown } | null | undefined): boolean {
  return typeof result?.pages_count === 'number' && result.pages_count >= DEPTH / 10 - 1;
}

/**
 * DataForSEO Live response (or a network failure) to a rank for the row. Retryable failures are
 * network errors, DataForSEO's documented transient codes and crawls too shallow to trust.
 */
export function mapLiveResponse(input: { transportError?: Error; body?: unknown }, row: RankRow): RankResult {
  if (input.transportError) return { ok: false, retryable: true, error: input.transportError.message };
  const body = input.body as { status_code?: number; status_message?: string; tasks?: Array<{ status_code?: number; status_message?: string; result?: Array<{ items?: SerpItem[] | null; pages_count?: number }> }> } | undefined;
  if (!body || typeof body.status_code !== 'number') return { ok: false, retryable: true, error: 'DataForSEO sent an unexpected answer' };
  if (body.status_code !== 20000) return { ok: false, retryable: retryableCode(body.status_code), error: body.status_message ?? `DataForSEO error ${body.status_code}` };
  const task = body.tasks?.[0];
  if (!task || typeof task.status_code !== 'number') return { ok: false, retryable: true, error: 'DataForSEO sent no task' };
  const result = task.result?.[0] ?? null;
  const notFound = (): RankResult =>
    fullDepth(result) ? { ok: true, position: null, display: NOT_IN_100, rankingUrl: null } : { ok: false, retryable: true, error: 'The search was not fully crawled' };
  if (task.status_code === 40102) return notFound();
  if (task.status_code !== 20000 && task.status_code !== 40106) return { ok: false, retryable: retryableCode(task.status_code), error: task.status_message ?? `DataForSEO error ${task.status_code}` };

  const matches = createTargetMatcher(row.targetUrl);
  const domain = normalizeMatchDomain(row.fullUrl);
  const items = (Array.isArray(result?.items) ? result.items : [])
    .filter((i) => i?.type === 'organic')
    .map((i) => ({ item: i, address: itemAddress(i) }))
    .filter(({ address }) => !!address && !!matches && matches(address))
    .filter(({ item }) => !domain || onClientSite(item, domain));
  const best = items[0];
  if (best && typeof best.item.rank_group === 'number') {
    return { ok: true, position: best.item.rank_group, display: String(best.item.rank_group), rankingUrl: best.address };
  }
  if (task.status_code === 40106) return { ok: false, retryable: true, error: task.status_message ?? 'Partial results' };
  return notFound();
}
