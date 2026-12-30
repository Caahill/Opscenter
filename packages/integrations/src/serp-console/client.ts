// SERP Console (the SEO team's ranking tool) feed for the Ops Hub ranking dashboard (PRD 6.4).
// Live mode reads finished runs from SERP Console with a shared token; fake mode returns invented
// runs for the demo client so the dashboard works locally and in tests. The caller validates the
// feed with SerpConsoleFeed (packages/shared) before storing anything.

export interface SerpConsoleClient {
  readonly mode: 'live' | 'fake';
  /** One raw page `{ runs: [...], nextPage }` of runs finished since `since` (all when null). */
  finishedRuns(since: Date | null, page?: number): Promise<unknown>;
}

export interface SerpConsoleLiveConfig {
  baseUrl: string;
  token: string;
  fetchImpl?: typeof fetch;
}

export class LiveSerpConsole implements SerpConsoleClient {
  readonly mode = 'live' as const;
  constructor(private readonly cfg: SerpConsoleLiveConfig) {}

  async finishedRuns(since: Date | null, page = 1): Promise<unknown> {
    const url = new URL('/api/ops-hub/ranking-runs', this.cfg.baseUrl);
    if (since) url.searchParams.set('since', since.toISOString());
    if (page > 1) url.searchParams.set('page', String(page));
    const res = await (this.cfg.fetchImpl ?? fetch)(url, {
      headers: { authorization: `Bearer ${this.cfg.token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(60_000),
    });
    // Status only: the body may hold client keywords and is not logged.
    if (!res.ok) throw new Error(`SERP Console feed failed with HTTP ${res.status}`);
    return res.json();
  }
}

const KEYWORDS: Array<[string, number | null, number | null, number | null]> = [
  // keyword, position now, previous check, baseline
  ['demo widgets', 2, 4, 18],
  ['buy demo widgets online', 5, 5, 34],
  ['demo widget repair', 9, 12, null],
  ['best demo widgets', 14, 11, 40],
  ['demo widgets near me', 3, 7, 25],
  ['cheap demo widgets', null, 88, null],
  ['demo widget parts', 21, 26, 60],
  ['demo co reviews', 1, 1, 6],
];

/** Two invented checks for the demo client (demo.example.com): one from 14 days ago and the latest. */
export class FakeSerpConsole implements SerpConsoleClient {
  readonly mode = 'fake' as const;
  constructor(private readonly now: () => Date = () => new Date()) {}

  async finishedRuns(_since: Date | null): Promise<unknown> {
    const iso = (daysAgo: number) => new Date(this.now().getTime() - daysAgo * 86_400_000).toISOString().slice(0, 10);
    const baselineOn = iso(90);
    const run = (runId: string, daysAgo: number, pick: (k: (typeof KEYWORDS)[number]) => [number | null, number | null], sent: boolean) => ({
      runId,
      domain: 'demo.example.com',
      department: 'SEO',
      checkedOn: iso(daysAgo),
      baselineOn,
      comparedOn: sent ? null : iso(14),
      clientReportOn: sent ? iso(daysAgo) : null,
      sourceFilename: 'Demo Co keywords.xlsx',
      reportSentAt: sent ? new Date(this.now().getTime() - (daysAgo - 1) * 86_400_000).toISOString() : null,
      keywords: KEYWORDS.map((k) => {
        const [position, previousPosition] = pick(k);
        return { keyword: k[0], position, previousPosition, previousListed: previousPosition !== null, baselinePosition: k[3], rankingUrl: position ? `https://demo.example.com/${k[0].replace(/\s+/g, '-')}` : null, fullUrl: 'demo.example.com', targetUrl: '*demo.*', locationName: 'India', seDomain: 'google.co.in', languageName: 'English' };
      }),
    });
    return {
      runs: [run('fake-demo-1', 14, (k) => [k[2], null], true), run('fake-demo-2', 0, (k) => [k[1], k[2]], false)],
    };
  }
}

export function serpConsoleFromEnv(env: { SERP_CONSOLE_MODE?: string; SERP_CONSOLE_URL?: string; SERP_CONSOLE_TOKEN?: string }): SerpConsoleClient {
  if (env.SERP_CONSOLE_MODE === 'live') {
    if (!env.SERP_CONSOLE_URL || !env.SERP_CONSOLE_TOKEN) throw new Error('SERP_CONSOLE_MODE=live needs SERP_CONSOLE_URL and SERP_CONSOLE_TOKEN');
    return new LiveSerpConsole({ baseUrl: env.SERP_CONSOLE_URL, token: env.SERP_CONSOLE_TOKEN });
  }
  return new FakeSerpConsole();
}
