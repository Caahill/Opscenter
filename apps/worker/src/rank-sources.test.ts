import { describe, expect, it } from 'vitest';
import { rankSources } from './rank-sources';

describe('rank sources (PRD 6.4)', () => {
  it('never uses invented ranks in production', () => {
    expect(rankSources({ NODE_ENV: 'production' })).toEqual({ dataForSeo: null, serpConsole: null });
    expect(rankSources({ NODE_ENV: 'development' }).dataForSeo?.mode).toBe('fake');
  });

  it('picks Serper, and a missing setting fails that job only', async () => {
    const s = rankSources({ NODE_ENV: 'production', RANK_PROVIDER: 'serper', SERP_CONSOLE_MODE: 'live' });
    expect(s.dataForSeo?.provider).toBe('serper');
    const row = { keyword: 'demo', targetUrl: '*demo.*', fullUrl: 'demo.example.com', locationName: 'India', seDomain: 'google.co.in', languageName: 'English' };
    expect(await s.dataForSeo!.rank(row)).toEqual({ ok: false, retryable: false, error: 'SERPER_API_KEY is not set on the worker' });
    await expect(s.serpConsole!.finishedRuns(null)).rejects.toThrow(/SERP_CONSOLE_URL/);
    expect(await rankSources({ RANK_PROVIDER: 'dataforseo' }).dataForSeo!.rank(row)).toMatchObject({ ok: false, retryable: false });
  });
});
