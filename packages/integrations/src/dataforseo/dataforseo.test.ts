// Ranking checks (PRD 6.4 New run): the same matching rules as SERP Console, and the keyword Excel.
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { FakeDataForSeo, LiveDataForSeo } from './client';
import { readKeywordExcel, KeywordExcelError } from './keyword-excel';
import { buildLiveRequest, mapLiveResponse, normalizeMatchDomain, normalizeSeDomain, urlFromBreadcrumb, type RankRow } from './rank-check';

const row: RankRow = { keyword: 'demo widgets', targetUrl: '*demo.*', fullUrl: 'demo.example.com/', locationName: 'India', seDomain: 'Google.co.in', languageName: 'English' };
const ok = (items: object[], pages = 10, code = 20000) => ({ body: { status_code: 20000, tasks: [{ status_code: code, status_message: 'x', result: [{ items, pages_count: pages }] }] } });

describe('DataForSEO request', () => {
  it('cleans hand-typed domains and asks for the top 100 without target', () => {
    expect(normalizeSeDomain(' https://www.Google.co.in/ ')).toBe('google.co.in');
    expect(normalizeMatchDomain('https://www.Example.com/page?x=1')).toBe('example.com');
    expect(normalizeMatchDomain('*brand.*')).toBeNull();
    const req = buildLiveRequest(row);
    expect(req).toMatchObject({ keyword: 'demo widgets', se_domain: 'google.co.in', depth: 100, device: 'desktop', stop_crawl_on_match: [{ match_type: 'with_subdomains', match_value: 'demo.example.com' }] });
    expect(req).not.toHaveProperty('target');
    expect(buildLiveRequest({ ...row, fullUrl: null })).not.toHaveProperty('stop_crawl_on_match');
  });
});

describe('DataForSEO answer', () => {
  it("takes the client's own best organic result, not another site matching the pattern or an ad", () => {
    const r = mapLiveResponse(
      ok([
        { type: 'paid', rank_group: 1, url: 'https://demo.example.com/ad', domain: 'demo.example.com' },
        { type: 'organic', rank_group: 3, url: 'https://demotools.example.org/', domain: 'demotools.example.org' },
        { type: 'organic', rank_group: 7, url: 'https://www.demo.example.com/widgets', domain: 'www.demo.example.com' },
      ]),
      row,
    );
    expect(r).toEqual({ ok: true, position: 7, display: '7', rankingUrl: 'https://www.demo.example.com/widgets' });
  });

  it('reads a Google redirect link by its breadcrumb', () => {
    expect(urlFromBreadcrumb('https://www.demo.example.com › services › …')).toBe('https://www.demo.example.com/services');
    const r = mapLiveResponse(ok([{ type: 'organic', rank_group: 1, url: 'https://www.google.co.in/goto?url=abc', domain: 'www.google.co.in', breadcrumb: 'https://www.demo.example.com › services' }]), row);
    expect(r).toEqual({ ok: true, position: 1, display: '1', rankingUrl: 'https://www.demo.example.com/services' });
  });

  it('trusts "Not in 100" only after a full crawl', () => {
    expect(mapLiveResponse(ok([], 10, 40102), row)).toMatchObject({ ok: true, position: null, display: 'Not in 100' });
    expect(mapLiveResponse(ok([], 2, 40102), row)).toMatchObject({ ok: false, retryable: true });
    expect(mapLiveResponse(ok([], 10), row)).toMatchObject({ ok: true, position: null });
  });

  it('retries transient errors and network failures, not bad requests', () => {
    expect(mapLiveResponse({ transportError: new Error('timeout') }, row)).toMatchObject({ ok: false, retryable: true });
    expect(mapLiveResponse(ok([], 10, 50000), row)).toMatchObject({ ok: false, retryable: true });
    expect(mapLiveResponse(ok([], 10, 40501), row)).toMatchObject({ ok: false, retryable: false });
    expect(mapLiveResponse({ body: { status_code: 40100, status_message: 'You are not authorized' } }, row)).toMatchObject({ ok: false, retryable: false });
  });

  it('the live client posts one task with the login and reads the answer', async () => {
    let sent: { url: string; init: RequestInit } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      sent = { url, init };
      return new Response(JSON.stringify(ok([{ type: 'organic', rank_group: 4, url: 'https://demo.example.com/', domain: 'demo.example.com' }]).body));
    }) as unknown as typeof fetch;
    const r = await new LiveDataForSeo({ login: 'user', password: 'pass', fetchImpl }).rank(row);
    expect(r).toMatchObject({ ok: true, position: 4 });
    expect(sent!.url).toContain('/serp/google/organic/live/regular');
    expect((sent!.init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from('user:pass').toString('base64')}`);
    expect(JSON.parse(sent!.init.body as string)).toHaveLength(1);
  });

  it('the fake gives steady ranks, a "missing" keyword is not ranked and a "flaky" one fails once', async () => {
    const fake = new FakeDataForSeo();
    const a = await fake.rank(row);
    expect(a).toEqual(await fake.rank(row));
    expect(await fake.rank({ ...row, keyword: 'missing widgets' })).toMatchObject({ ok: true, position: null });
    expect(await fake.rank({ ...row, keyword: 'flaky widgets' })).toMatchObject({ ok: false, retryable: true });
    expect(await fake.rank({ ...row, keyword: 'flaky widgets' })).toMatchObject({ ok: true });
  });
});

/** A tiny .xlsx: shared strings for text, an inline string and a number. */
function xlsx(rows: string[][]): Uint8Array {
  const strings: string[] = [];
  const col = (i: number) => String.fromCharCode(65 + i);
  const sheetRows = rows
    .map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => (v === '' ? '' : `<c r="${col(ci)}${ri + 1}" t="s"><v>${strings.push(v) - 1}</v></c>`)).join('')}</row>`)
    .join('');
  return zipSync({
    'xl/workbook.xml': strToU8('<workbook xmlns:r="r"><sheets><sheet name="Keywords" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/sharedStrings.xml': strToU8(`<sst>${strings.map((s) => `<si><t>${s.replace(/&/g, '&amp;')}</t></si>`).join('')}</sst>`),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet><sheetData>${sheetRows}</sheetData></worksheet>`),
  });
}

describe('keyword Excel', () => {
  const header = ['Keywords', 'Full URL', 'URL', 'Concatenate', 'Location', 'Domain', 'Language', 'Status', 'Ranks', 'Ranking URL'];

  it('reads the template by column name and reports rows it cannot check', () => {
    const file = xlsx([header, ['demo widgets', 'demo.example.com', '*demo.*', '', 'India', 'google.co.in', 'English', 'Pending', '', ''], ['', '', '', '', '', '', '', '', '', ''], ['no location & co', 'demo.example.com', '*demo.*', '', '', 'google.co.in', 'English', '', '', '']]);
    const { rows, problems } = readKeywordExcel(file);
    expect(rows).toEqual([{ rowNumber: 2, keyword: 'demo widgets', fullUrl: 'demo.example.com', targetUrl: '*demo.*', concatenate: null, locationName: 'India', seDomain: 'google.co.in', languageName: 'English' }]);
    expect(problems).toEqual([{ rowNumber: 4, reason: 'Missing Location' }]);
  });

  it('refuses a file without the template columns, or that is not Excel', () => {
    expect(() => readKeywordExcel(xlsx([['Keyword', 'Rank']]))).toThrow(KeywordExcelError);
    expect(() => readKeywordExcel(xlsx([['Keyword', 'Rank']]))).toThrow(/Keywords, URL, Location, Domain, Language/);
    expect(() => readKeywordExcel(strToU8('not a zip'))).toThrow(KeywordExcelError);
  });
});
