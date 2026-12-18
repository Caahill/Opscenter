// Loop Content Tracker import (PRD 1.5): Admin uploads the Excel Loop downloads, previews it, then
// imports it. Invented data only: Demo Co and made-up client names.
import type { ContentImportView, ContentMonthView } from '@opshub/shared';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

let ctx: TestContext;
const MONTH = '2031-01';
const WRITER = `quill.import.${RUN}@dev.local`;
const FIRST = `Quill${RUN}`;
const HEAD = ['Client', 'What', 'How many', 'Done', 'Words', 'Writer', 'Asked by', 'Due', 'Blog Creation', 'Images for Blog', 'Client approval', 'Uploading', 'Indexing', 'Completed', 'On hold', 'Comments', 'Link'];

/** A workbook laid out like Loop's download: a Summary sheet, then one sheet per section. */
async function loopFile(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet('Summary').addRow(['Content Tracker · January 2031']);
  const sheet = (name: string, rows: unknown[][]) => {
    const ws = wb.addWorksheet(name);
    ws.addRow([name]);
    ws.addRow([]);
    ws.addRow(HEAD);
    for (const r of rows) ws.addRow(r);
  };
  sheet('Package clients - SEO', [
    ['Demo Co', 'Blog', 2, 0, '1000-1500', FIRST, '', '2031-01-20', 1, 1, '', '', '', '', '', 'Sent to client', 'https://demo.example.com/blog'],
    ['Nowhere Pty Ltd', 'Blog', 1, 0, '', FIRST, '', '', '', '', '', '', '', '', '', '', ''],
  ]);
  sheet('Non-package clients - ADV SEO', [['demo co', 'Blog', 1, 1, '2000', 'Nobody Known', '', '', 1, 1, 1, 1, 1, 1, '', 'Completed', '']]);
  sheet('Web pages - content changes', [
    ['Demo Co', 'Content changes', 4, 1, '', '', 'Manoj', '', '', '', '', '', '', '', 'Hold', 'Waiting on pages', ''],
    ['Demo Co', 'Mystery', 1, 0, '', '', '', '', '', '', '', '', '', '', '', '', ''],
  ]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

let file: Buffer;
const send = async (who: string, dryRun: boolean, body: Buffer = file, month = MONTH) =>
  ctx
    .http()
    .post('/api/v1/content/import')
    .set('Cookie', await ctx.cookieFor(who))
    .field('month', month)
    .field('dryRun', String(dryRun))
    .attach('file', body, { filename: 'Content Tracker - January 2031.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

beforeAll(async () => {
  ctx = await startApp();
  const content = await ctx.prisma.team.findFirstOrThrow({ where: { department: 'CONTENT' } });
  // Loop shows first names; a unique one matches the person.
  await ctx.prisma.user.create({ data: { email: WRITER, name: `${FIRST} Import`, roles: ['TEAM_MEMBER'], teamId: content.id } });
  await ctx.prisma.contentItem.deleteMany({ where: { month: MONTH } });
  file = await loopFile();
});

afterAll(async () => ctx?.close());

describe('Loop Content Tracker import', () => {
  it('is for Admin only', async () => {
    for (const who of [AS.PM_OWN, AS.PM_OTHER, AS.TEAM_LEADER, AS.TEAM_MEMBER, AS.ACCOUNTS, AS.HR]) {
      expect((await send(who, true)).status, who).toBe(403);
    }
    expect((await ctx.http().post('/api/v1/content/import').field('month', MONTH).field('dryRun', 'true')).status).toBe(401);
  });

  it('previews without saving: rows by section, clients and names not found, rows it cannot read', async () => {
    const res = await send(AS.ADMIN, true);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const r = res.body as ContentImportView;
    // Demo Co: 2 blogs + 1 ADV blog + 1 pages row; Nowhere Pty Ltd is not a client; "Mystery" is not a kind.
    expect(r).toMatchObject({ month: MONTH, dryRun: true, rows: 4, created: 0, skipped: 0 });
    expect(r.bySection).toEqual(
      expect.arrayContaining([
        { section: 'SEO_PACKAGE', rows: 2 },
        { section: 'ADV_NON_PACKAGE', rows: 1 },
        { section: 'PAGES', rows: 1 },
      ]),
    );
    expect(r.unmatchedClients).toEqual(['Nowhere Pty Ltd']);
    expect(r.unmatchedPeople).toEqual(['Nobody Known']);
    expect(r.problems).toHaveLength(1);
    expect(await ctx.prisma.contentItem.count({ where: { month: MONTH } })).toBe(0);
  });

  it('imports the rows with their steps, hold, writer, notes and links; a rerun adds nothing', async () => {
    const res = await send(AS.ADMIN, false);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ dryRun: false, rows: 4, created: 4, skipped: 0 });

    const month = (await ctx.http().get(`/api/v1/content?month=${MONTH}`).set('Cookie', await ctx.cookieFor(AS.ADMIN))).body as ContentMonthView;
    const seo = month.items.filter((i) => i.section === 'SEO_PACKAGE');
    expect(seo).toHaveLength(2);
    expect(seo[0]).toMatchObject({ clientName: 'Demo Co', kind: 'BLOG', qty: 1, words: '1000-1500', writerName: `${FIRST} Import`, dueDate: '2031-01-20', link: 'https://demo.example.com/blog', hold: false });
    expect(Object.keys(seo[0]!.steps).sort()).toEqual(['images', 'written']);
    const adv = month.items.find((i) => i.section === 'ADV_NON_PACKAGE')!;
    expect(Object.keys(adv.steps).sort()).toEqual(['approval', 'completed', 'images', 'uploaded', 'written']);
    expect(adv).toMatchObject({ done: 1, writerName: null });
    const pages = month.items.find((i) => i.section === 'PAGES')!;
    expect(pages).toMatchObject({ kind: 'CONTENT_CHANGES', qty: 4, done: 1, hold: true, askedByName: 'Manoj Member' });

    const again = await send(AS.ADMIN, false);
    expect(again.body).toMatchObject({ rows: 4, created: 0, skipped: 4 });
    expect(await ctx.prisma.contentItem.count({ where: { month: MONTH } })).toBe(4);
  });

  it('reads the month from the file when none is given', async () => {
    const res = await ctx
      .http()
      .post('/api/v1/content/import')
      .set('Cookie', await ctx.cookieFor(AS.ADMIN))
      .field('dryRun', 'true')
      .attach('file', file, { filename: 'Content Tracker - January 2031.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ month: MONTH, dryRun: true });
  });

  it('refuses a file that is not a Loop Content Tracker Excel', async () => {
    const res = await send(AS.ADMIN, true, Buffer.from('not a spreadsheet'));
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/Excel/);
  });
});
