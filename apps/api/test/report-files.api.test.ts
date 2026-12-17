// Ranking report attachments (PRD 6.4 Attachments and Consolidated report, like SERP Console): files
// added to the email (PDF or Excel) with view and download, leaving the ranking Excel off, and the
// consolidated Excel built from the client's last one. Against the fake Gmail (AGENTS.md).
import ExcelJS from 'exceljs';
import { importRankingRuns } from '@opshub/db';
import { FakeGmailClient } from '@opshub/integrations';
import type { ConsolidatedInfoView, FilePreviewView, RankingReportView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GMAIL } from '../src/inbox/providers';
import { columnLabel, previewXlsx, shiftFormula } from '../src/rankings/consolidated-xlsx';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
let gmail: FakeGmailClient;
let clientId = '';
const clientName = `Files Co ${RUN}`;
const domain = `files-${RUN}.example.com`;
const WEB = `web.files.${RUN}@dev.local`;
const kw = (n: string) => `${n} keyword ${RUN}`;
const cookie = (who: string) => ctx.cookieFor(who in AS ? AS[who as Who] : who);
const get = async (who: string, url: string) =>
  ctx
    .http()
    .get(url)
    .set('Cookie', await cookie(who));
const post = async (who: string, url: string, body: object = {}) =>
  ctx
    .http()
    .post(url)
    .set('Cookie', await cookie(who))
    .send(body);
const patch = async (who: string, url: string, body: object) =>
  ctx
    .http()
    .patch(url)
    .set('Cookie', await cookie(who))
    .send(body);
const upload = async (who: string, url: string, bytes: Buffer, name: string) =>
  ctx
    .http()
    .post(url)
    .set('Cookie', await cookie(who))
    .attach('file', bytes, name);
const del = async (who: string, url: string) =>
  ctx
    .http()
    .delete(url)
    .set('Cookie', await cookie(who));

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');

async function xlsx(rows: Array<Array<string | number | null>>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Ranks');
  for (const r of rows) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** The client's last consolidated report: title, header with two dates (newest first), keyword rows. */
const history = () =>
  xlsx([
    [`${clientName} Keyword Ranking Report`],
    ['Keyword', '30th Nov 26', '15th Nov 26'],
    [kw('alpha'), 5, 7],
    [kw('beta'), 2, 3],
    [kw('gone'), 9, 12],
  ]);

async function draft(checkedOn: string) {
  const runId = `files-${checkedOn}-${RUN}`;
  await importRankingRuns(ctx.prisma, [
    {
      runId,
      domain,
      department: 'SEO',
      checkedOn,
      baselineOn: null,
      reportSentAt: null,
      keywords: [
        {
          keyword: kw('alpha'),
          position: 1,
          previousPosition: 5,
          baselinePosition: null,
          rankingUrl: null,
        },
        {
          keyword: kw('beta'),
          position: 4,
          previousPosition: 2,
          baselinePosition: null,
          rankingUrl: null,
        },
        {
          keyword: kw('new'),
          position: null,
          previousPosition: null,
          baselinePosition: null,
          rankingUrl: null,
        },
      ],
    },
  ]);
  const check = await ctx.prisma.rankingCheck.findUniqueOrThrow({ where: { externalId: runId } });
  const res = await post('PM_OWN', `/api/v1/rankings/runs/${check.id}/report`);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as RankingReportView;
}

beforeAll(async () => {
  ctx = await startApp();
  gmail = ctx.app.get(GMAIL);
  const p = ctx.prisma;
  const pm = await p.user.findUniqueOrThrow({ where: { email: AS.PM_OWN } });
  clientId = (
    await p.client.create({
      data: { companyName: clientName, website: `https://${domain}/`, market: 'IN', pmId: pm.id },
    })
  ).id;
  // An SEO project, so Client management lists the client.
  const pipeline = await p.pipeline.findFirstOrThrow({
    where: { department: 'SEO', active: true },
    include: { stages: { orderBy: { order: 'asc' } } },
  });
  const seoTeam = await p.team.findFirstOrThrow({ where: { department: 'SEO' } });
  await p.project.create({
    data: {
      clientId,
      department: 'SEO',
      pipelineId: pipeline.id,
      stageId: pipeline.stages[0]!.id,
      statusType: 'ACTIVE',
      type: 'RETAINER',
      pmId: pm.id,
      teamId: seoTeam.id,
      startDate: new Date('2026-01-01T00:00:00Z'),
    },
  });
  const contact = await post('PM_OWN', `/api/v1/clients/${clientId}/contacts`, {
    role: 'MARKETING',
    name: 'Files Owner',
    email: `owner.${RUN}@${domain}`,
  });
  expect(contact.status, JSON.stringify(contact.body)).toBe(201);
  await p.rankingClientSetting.create({
    data: {
      clientId,
      department: 'SEO',
      contactIds: [contact.body.id],
      ccContactIds: [],
      updatedById: pm.id,
    },
  });
  const webTeam = await p.team.findFirstOrThrow({ where: { department: 'WEB_DEV' } });
  await p.user.create({
    data: { email: WEB, name: 'Web Files', roles: ['TEAM_MEMBER'], teamId: webTeam.id },
  });
});

afterAll(async () => ctx?.close());

describe('consolidated Excel helpers', () => {
  it('writes the new column header in the style of the newest one', () => {
    expect(columnLabel('2026-12-03', '30th Nov 26')).toBe('03rd Dec 26');
    expect(columnLabel('2026-12-11', '17th November 2026')).toBe('11th December 2026');
  });

  it('moves formulas one column right past the new column', () => {
    expect(shiftFormula('B3-C3', 0, 2)).toBe('C3-D3');
    expect(shiftFormula('A3&"B3"', 2, 2)).toBe('A5&"B3"');
  });

  it('shows a merged title once in the table view', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Ranks');
    ws.addRow(['Demo Co Keyword Ranking Report']);
    ws.addRow(['Keyword', '30th Nov 26', '15th Nov 26']);
    ws.mergeCells('A1:C1');
    const preview = await previewXlsx(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(preview.sheets[0]!.rows[0]).toEqual(['Demo Co Keyword Ranking Report', '', '']);
  });
});

describe('files added to the report email', () => {
  let report: RankingReportView;
  beforeAll(async () => {
    report = await draft('2026-12-10');
  });

  it('Accounts, HR and other teams cannot add or see files', async () => {
    for (const who of ['ACCOUNTS', 'HR', WEB]) {
      expect(
        (await upload(who, `/api/v1/rankings/reports/${report.id}/files`, PDF, 'GA report.pdf'))
          .status,
        who,
      ).toBe(403);
      expect(
        (await get(who, `/api/v1/rankings/reports/${report.id}/consolidated`)).status,
        who,
      ).toBe(403);
    }
  });

  it('the SEO team adds a PDF and an Excel; the report lists them', async () => {
    const a = await upload(
      'TEAM_MEMBER',
      `/api/v1/rankings/reports/${report.id}/files`,
      PDF,
      'GA report.pdf',
    );
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    const b = await upload(
      'TEAM_LEADER',
      `/api/v1/rankings/reports/${report.id}/files`,
      await xlsx([
        ['Page', 'Visits'],
        ['/home', 120],
      ]),
      'GA pages.xlsx',
    );
    expect(b.status, JSON.stringify(b.body)).toBe(200);
    const view = b.body as RankingReportView;
    expect(view.files.map((f) => [f.fileName, f.contentType])).toEqual([
      ['GA report.pdf', 'application/pdf'],
      ['GA pages.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    ]);
    expect(view.attachRanking).toBe(true);
    expect(view.consolidated).toBe(false);
  });

  it('only PDF or Excel files, and at most 5', async () => {
    expect(
      (
        await upload(
          'PM_OWN',
          `/api/v1/rankings/reports/${report.id}/files`,
          Buffer.from('hello'),
          'notes.txt',
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await upload(
          'PM_OWN',
          `/api/v1/rankings/reports/${report.id}/files`,
          Buffer.from('hello'),
          'fake.pdf',
        )
      ).status,
    ).toBe(400);
    for (let i = 0; i < 3; i++)
      expect(
        (
          await upload(
            'PM_OWN',
            `/api/v1/rankings/reports/${report.id}/files`,
            PDF,
            `extra ${i}.pdf`,
          )
        ).status,
      ).toBe(200);
    expect(
      (await upload('PM_OWN', `/api/v1/rankings/reports/${report.id}/files`, PDF, 'sixth.pdf'))
        .status,
    ).toBe(400);
  });

  it('a PDF opens in the browser with ?inline=1 and downloads without it', async () => {
    const pdf = (await get('PM_OWN', `/api/v1/rankings/reports/${report.id}`)).body.files[0];
    const view = await get(
      'PM_OTHER',
      `/api/v1/rankings/reports/${report.id}/files/${pdf.id}?inline=1`,
    );
    expect(view.status).toBe(200);
    expect(view.headers['content-type']).toBe('application/pdf');
    expect(view.headers['content-disposition']).toMatch(/^inline;/);
    const down = await get('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}/files/${pdf.id}`);
    expect(down.headers['content-disposition']).toMatch(/^attachment;/);
    expect((await get('HR', `/api/v1/rankings/reports/${report.id}/files/${pdf.id}`)).status).toBe(
      403,
    );
  });

  it('an Excel shows as a table, and so does the ranking Excel', async () => {
    const files = (await get('PM_OWN', `/api/v1/rankings/reports/${report.id}`)).body
      .files as RankingReportView['files'];
    const sheet = await get(
      'TEAM_MEMBER',
      `/api/v1/rankings/reports/${report.id}/files/${files[1]!.id}/preview`,
    );
    expect(sheet.status, JSON.stringify(sheet.body)).toBe(200);
    expect((sheet.body as FilePreviewView).sheets[0]!.rows).toEqual([
      ['Page', 'Visits'],
      ['/home', '120'],
    ]);
    expect(
      (
        await get(
          'TEAM_MEMBER',
          `/api/v1/rankings/reports/${report.id}/files/${files[0]!.id}/preview`,
        )
      ).status,
    ).toBe(400);
    const ranking = await get(
      'TEAM_MEMBER',
      `/api/v1/rankings/reports/${report.id}/attachment/preview`,
    );
    expect(ranking.status).toBe(200);
    expect(JSON.stringify(ranking.body)).toContain(kw('alpha'));
  });

  it('a file can be removed', async () => {
    const files = (await get('PM_OWN', `/api/v1/rankings/reports/${report.id}`)).body
      .files as RankingReportView['files'];
    const res = await del(
      'TEAM_MEMBER',
      `/api/v1/rankings/reports/${report.id}/files/${files.at(-1)!.id}`,
    );
    expect(res.status).toBe(200);
    expect((res.body as RankingReportView).files).toHaveLength(4);
    expect(
      (await del('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}/files/${files.at(-1)!.id}`))
        .status,
    ).toBe(404);
  });

  it('with the ranking Excel left off, only the added files go', async () => {
    const off = await patch('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}`, {
      attachRanking: false,
    });
    expect(off.body.attachRanking).toBe(false);
    const before = gmail.sent.length;
    const res = await post('PM_OWN', `/api/v1/rankings/reports/${report.id}/send`);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(gmail.sent.length).toBe(before + 1);
    const raw = gmail.sent.at(-1)!.raw;
    expect(raw).toContain('GA report.pdf');
    expect(raw).toContain('GA pages.xlsx');
    expect(raw).not.toContain('Keyword Ranking Report -');
    // Sent: files are fixed.
    expect(
      (await upload('PM_OWN', `/api/v1/rankings/reports/${report.id}/files`, PDF, 'late.pdf'))
        .status,
    ).toBe(422);
  });
});

describe('consolidated report', () => {
  let report: RankingReportView;
  beforeAll(async () => {
    report = await draft('2026-12-14');
  });

  it('is off until the team turns it on for the client', async () => {
    expect(
      (await get('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}/consolidated`)).body,
    ).toMatchObject({ enabled: false });
    const on = await patch('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}`, {
      consolidated: true,
    });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    expect(on.body).toMatchObject({
      consolidated: true,
      attachmentName: `${clientName} - Consolidated Keyword Ranking Report.xlsx`,
    });
  });

  it('cannot be built or sent until the last consolidated Excel is uploaded', async () => {
    const info = (await get('TEAM_MEMBER', `/api/v1/rankings/reports/${report.id}/consolidated`))
      .body as ConsolidatedInfoView;
    expect(info).toMatchObject({ enabled: true, ready: false, history: null });
    expect(info.error).toContain('not uploaded yet');
    const send = await post('PM_OWN', `/api/v1/rankings/reports/${report.id}/send`);
    expect(send.status).toBe(422);
    expect((await get('PM_OWN', `/api/v1/rankings/reports/${report.id}`)).body.status).toBe(
      'DRAFT',
    );
    // Not a consolidated report: refused with the reason.
    const wrong = await upload(
      'TEAM_MEMBER',
      `/api/v1/rankings/reports/${report.id}/consolidated`,
      await xlsx([['Hello']]),
      'wrong.xlsx',
    );
    expect(wrong.status).toBe(400);
  });

  it('adds this run as a new column in front, sorted by the new ranks', async () => {
    const res = await upload(
      'TEAM_MEMBER',
      `/api/v1/rankings/reports/${report.id}/consolidated`,
      await history(),
      'Files Co - Consolidated.xlsx',
    );
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const info = res.body as ConsolidatedInfoView;
    expect(info).toMatchObject({
      enabled: true,
      ready: true,
      newColumnLabel: '14th Dec 26',
      dateColumns: 3,
      keywordCount: 3,
      added: [kw('new')],
      dropped: [kw('gone')],
    });
    expect(info.history).toMatchObject({
      newestOn: '2026-11-30',
      source: 'UPLOADED',
      dateColumns: 2,
      keywordCount: 3,
    });
    const file = await ctx
      .http()
      .get(`/api/v1/rankings/reports/${report.id}/attachment`)
      .set('Cookie', await cookie('PM_OWN'))
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file.body as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    const text = (r: number) =>
      (ws.getRow(r).values as unknown[])
        .slice(1)
        .map((v) => (v === null || v === undefined ? '' : String(v)));
    expect(text(2)).toEqual(['Keyword', '14th Dec 26', '30th Nov 26', '15th Nov 26']);
    expect(text(3)).toEqual([kw('alpha'), '1', '5', '7']);
    expect(text(4)).toEqual([kw('beta'), '4', '2', '3']);
    expect(text(5).slice(0, 2)).toEqual([kw('new'), 'Not in 100']);
  });

  it('sends the consolidated Excel and keeps it for the next report', async () => {
    const before = gmail.sent.length;
    const res = await post('PM_OWN', `/api/v1/rankings/reports/${report.id}/send`);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(gmail.sent.length).toBe(before + 1);
    expect(gmail.sent.at(-1)!.raw).toContain('Consolidated Keyword Ranking Report.xlsx');
    const kept = await ctx.prisma.rankingConsolidated.findUniqueOrThrow({
      where: { clientId_department: { clientId, department: 'SEO' } },
    });
    expect(kept).toMatchObject({ source: 'SENT', reportId: report.id, dateColumns: 3 });
    expect(kept.newestOn.toISOString().slice(0, 10)).toBe('2026-12-14');
    // Client management shows the setting and the history.
    const rows = (await get('TEAM_LEADER', '/api/v1/rankings/manage')).body as Array<{
      clientId: string;
      consolidated: boolean;
      consolidatedHistory: { source: string } | null;
    }>;
    expect(rows.find((r) => r.clientId === clientId)).toMatchObject({
      consolidated: true,
      consolidatedHistory: { source: 'SENT' },
    });
  });

  it('an older report would add a column in front of a newer one, so it is refused', async () => {
    const older = await draft('2026-12-12');
    const info = (await get('TEAM_MEMBER', `/api/v1/rankings/reports/${older.id}/consolidated`))
      .body as ConsolidatedInfoView;
    expect(info.ready).toBe(false);
    expect(info.error).toContain('already goes up to 2026-12-14');
  });
});
