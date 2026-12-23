// Admin > Import: staff list, ClickUp export and Loop Content Tracker files on one screen. Invented
// data only (Demo Co, example.com).
import type { ImportJobView, ImportPreviewView } from '@opshub/shared';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readStaffSheet } from '../src/import/staff-sheet';
import { AS, RUN, startApp, type TestContext } from './helpers';

let ctx: TestContext;
const QUINN = `Quinn Example${RUN}`;
const PAT = `Pat Example${RUN}`;
const MONTH = '2031-02';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function staffFile() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(['Employee Name ', 'Position', 'Phone Number']);
  ws.addRow([QUINN, 'Sr. SEO Executive', 'NA']);
  ws.addRow([PAT, 'Operation, Site & Control Manager', 'NA']);
  ws.addRow(['Manoj Member', 'SEO Executive', 'NA']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function contentFile() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Package clients - SEO');
  ws.addRow(['Package clients · SEO · February 2031']);
  ws.addRow([]);
  ws.addRow(['Client', 'What', 'How many', 'Done', 'Words', 'Writer', 'Asked by', 'Due', 'Blog Creation', 'Images for Blog', 'Client approval', 'Uploading', 'Indexing', 'Completed', 'On hold', 'Comments', 'Link']);
  ws.addRow(['Demo Co', 'Blog', 1, 0, '', '', '', '', 1, '', '', '', '', '', '', '', '']);
  ws.addRow([`beta-example${RUN}.com`, 'Blog', 1, 0, '', '', '', '', '', '', '', '', '', '', '', '', '']);
  ws.addRow([`Nowhere${RUN} Example Ltd`, 'Blog', 1, 0, '', '', '', '', '', '', '', '', '', '', '', '', '']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const clickupCsv = () =>
  Buffer.from(
    [
      'Folder,List,Task ID,Task Name,Subtask of,Status,Assignees,Created,Description,Comments,Archived',
      `Development,Web Development,imp${RUN},beta-example${RUN}.com,,in progress/ development,Zorro${RUN} Example,2026-03-03 10:00:00.000000,,,no`,
    ].join('\n'),
  );

let files: Array<{ name: string; body: Buffer; type: string }>;
const withFiles = (req: ReturnType<ReturnType<TestContext['http']>['post']>) => {
  for (const f of files) req.attach('files', f.body, { filename: f.name, contentType: f.type });
  return req;
};

beforeAll(async () => {
  ctx = await startApp();
  await ctx.prisma.contentItem.deleteMany({ where: { month: MONTH } });
  files = [
    // Out of order on purpose: the import sorts staff, ClickUp, content.
    { name: 'Content Tracker - February 2031.xlsx', body: await contentFile(), type: XLSX },
    { name: 'clickup-export.csv', body: clickupCsv(), type: 'text/csv' },
    { name: 'Employee Name & Designation.xlsx', body: await staffFile(), type: XLSX },
    { name: 'notes.txt', body: Buffer.from('hello'), type: 'text/plain' },
  ];
});

afterAll(async () => ctx?.close());

describe('Admin > Import', () => {
  it('is for Admin only', async () => {
    for (const who of [AS.PM_OWN, AS.PM_OTHER, AS.TEAM_LEADER, AS.TEAM_MEMBER, AS.ACCOUNTS, AS.HR]) {
      const res = await withFiles(ctx.http().post('/api/v1/admin/import/preview').set('Cookie', await ctx.cookieFor(who)));
      expect(res.status, who).toBe(403);
      expect((await ctx.http().get('/api/v1/admin/import/x').set('Cookie', await ctx.cookieFor(who))).status, who).toBe(403);
    }
    expect((await ctx.http().post('/api/v1/admin/import/preview')).status).toBe(401);
  });

  it('previews every file in order: staff with guesses, ClickUp counts, content counting ClickUp clients', async () => {
    const res = await withFiles(ctx.http().post('/api/v1/admin/import/preview').set('Cookie', await ctx.cookieFor(AS.ADMIN)));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const p = res.body as ImportPreviewView;
    expect(p.files.map((f) => f.kind)).toEqual(['STAFF', 'CLICKUP', 'CONTENT', null]);
    expect(p.files[3]!.error).toMatch(/Not a file/);

    const staff = p.files[0]!.staff!;
    const seoTeam = await ctx.prisma.team.findFirstOrThrow({ where: { department: 'SEO' }, orderBy: { name: 'asc' } });
    expect(staff.find((s) => s.name === QUINN)).toMatchObject({ status: 'NEW', role: 'TEAM_MEMBER', teamId: seoTeam.id, check: 'email filled in' });
    expect(staff.find((s) => s.name === QUINN)!.email).toMatch(/^quinn@/);
    const pat = staff.find((s) => s.name === PAT)!;
    expect(pat.role).toBe('TEAM_MEMBER'); // a manager is never guessed as Admin
    expect(pat.check).toMatch(/guessed/);
    expect(staff.find((s) => s.name === 'Manoj Member')).toMatchObject({ status: 'EXISTS', check: null });

    expect(p.files[1]!.clickup).toMatchObject({ clients: 1, projects: 1, tasks: 1, gaps: 0, canWrite: false, changes: { newClients: 1, newProjects: 1, dueDates: 0, moves: [], stays: [] }, unmatchedAssignees: [`Zorro${RUN} Example`] });
    // Demo Co exists; the ClickUp client comes first; Nowhere is a new client the import adds.
    expect(p.files[2]!.content).toMatchObject({ month: MONTH, dryRun: true, toAdd: 3, unmatchedClients: [], newClients: [`Nowhere${RUN} Example Ltd`] });
    expect(await ctx.prisma.contentItem.count({ where: { month: MONTH } })).toBe(0);
    expect(await ctx.prisma.user.count({ where: { name: QUINN } })).toBe(0);
  });

  it('imports in the background: staff added, ClickUp refused off the live site, content saved', async () => {
    const cookie = await ctx.cookieFor(AS.ADMIN);
    const email = `quinn.${RUN}@dev.local`;
    const req = ctx.http().post('/api/v1/admin/import').set('Cookie', cookie).field('payload', JSON.stringify({ staff: [{ name: QUINN, email, role: 'TEAM_MEMBER', teamId: null }] }));
    const res = await withFiles(req);
    expect(res.status, JSON.stringify(res.body)).toBe(202);
    let job = res.body as ImportJobView;
    for (let i = 0; i < 50 && job.state === 'RUNNING'; i++) {
      await new Promise((r) => setTimeout(r, 100));
      job = (await ctx.http().get(`/api/v1/admin/import/${job.id}`).set('Cookie', cookie)).body as ImportJobView;
    }
    expect(job.steps.map((s) => [s.kind, s.state])).toEqual([
      ['STAFF', 'DONE'],
      ['CLICKUP', 'FAILED'],
      ['CONTENT', 'DONE'],
    ]);
    expect(job.state).toBe('FAILED');
    expect(job.steps[0]!.summary).toBe('1 person added');
    expect(job.steps[1]!.error).toMatch(/live site/);
    expect(await ctx.prisma.user.findUnique({ where: { email } })).toMatchObject({ name: QUINN, roles: ['TEAM_MEMBER'] });
    expect(await ctx.prisma.contentItem.count({ where: { month: MONTH } })).toBe(3); // ClickUp did not run, so its client and Nowhere were added by name
  });
});

describe('staff sheet guesses', () => {
  it('maps positions to a team and role', () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Staff');
    ws.addRow(['Name', 'Designation']);
    const cases: Array<[string, string, string | null]> = [
      ['UI/UX Designer', 'TEAM_MEMBER', 'WEB_DEV'],
      ['Graphic Designer', 'TEAM_MEMBER', 'GRAPHIC_DESIGN'],
      ['Jr. SMM Executive', 'TEAM_MEMBER', 'SOCIAL_MEDIA'],
      ['Content Writer', 'TEAM_MEMBER', 'CONTENT'],
      ['Jr. Sales executive', 'TEAM_MEMBER', 'PRE_SALES'],
      ['Project Manager', 'PM', null],
      ['HR Business Partner', 'HR', null],
      ['Accountant', 'ACCOUNTS', null],
    ];
    cases.forEach(([pos], i) => ws.addRow([`Person ${i}`, pos]));
    const rows = readStaffSheet(ws);
    expect(rows.map((r) => [r.position, r.role, r.department])).toEqual(cases);
  });
});
