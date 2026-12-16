// Ranking checks (PRD 6.4 New run): the same matching rules as SERP Console, and the keyword Excel.
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { FakeDataForSeo, LiveDataForSeo } from './client';
import { normalizeKeyword, parseDateLabel, readBaselineExcel } from './baseline-excel';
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

describe('previous ranking (baseline) Excel', () => {
  it('reads dates written in the ways agencies write them', () => {
    expect(parseDateLabel('31st August 2026')).toBe('2026-08-31');
    expect(parseDateLabel('2 Sept 26')).toBe('2026-09-02');
    expect(parseDateLabel('2026-08-31')).toBe('2026-08-31');
    expect(parseDateLabel('05/09/2026')).toBe('2026-09-05');
    expect(parseDateLabel('46265')).toBe('2026-08-31');
    expect(parseDateLabel('31 February 2026')).toBeNull();
    expect(parseDateLabel('Ranks')).toBeNull();
    expect(normalizeKeyword('  Demo   Widgets ')).toBe('demo widgets');
  });

  it('takes the newest date column under a title block and skips location rows', () => {
    const file = xlsx([
      ['Demo Co Keyword Ranking Report', '', ''],
      ['demo.example.com', '', ''],
      ['Keyword', '1st July 2026', '31st August 2026'],
      ['India', 'google.co.in', 'google.co.in'],
      ['Demo widgets', '12', '7'],
      ['buy demo widgets', 'Not in 100', 'Not in 100'],
      ['demo  widgets', '3', '3'],
      ['demo widget repair', '40', ''],
    ]);
    const b = readBaselineExcel(file);
    expect(b).toMatchObject({ baselineOn: '2026-08-31', dateLabel: '31st August 2026', dates: ['2026-07-01', '2026-08-31'] });
    expect(b.rows).toEqual([
      { keyword: 'Demo widgets', position: 7, display: '7' },
      { keyword: 'buy demo widgets', position: null, display: 'Not in 100' },
      { keyword: 'demo widget repair', position: null, display: null },
    ]);
  });

  it('finds the keywords left of the dates when there is no Keyword header, and refuses other files', () => {
    const b = readBaselineExcel(xlsx([['Term', '2026-06-01', '2026-07-01'], ['demo widgets', '9', '4']]));
    expect(b.rows).toEqual([{ keyword: 'demo widgets', position: 4, display: '4' }]);
    expect(() => readBaselineExcel(xlsx([['Keyword', 'Rank'], ['demo', '1']]))).toThrow(KeywordExcelError);
    expect(() => readBaselineExcel(xlsx([['Keyword', '2026-06-01']]))).toThrow(/no keywords/);
  });
});
