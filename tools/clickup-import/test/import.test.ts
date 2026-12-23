// Dry-run behaviour on invented data (AGENTS.md rule 9: no real client data in fixtures).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dryRun, dryRunFromExport } from '../src/cli';
import { parseCsv, tasksFromExport } from '../src/export-file';
import { ClickUpClient, type ClickUpTask, type Fetcher } from '../src/clickup';
import { loadMapping, resolveStatus, statusKey } from '../src/mapping';
import { clientKey, domainFromName } from '../src/normalize';
import { buildPlan } from '../src/plan';
import { importRecords } from '../src/source';

const mapping = loadMapping(resolve(__dirname, '../mapping.yaml'));
const task = (id: string, name: string, status: string, extra: Partial<ClickUpTask> = {}): ClickUpTask => ({ id, name, status: { status }, ...extra });

describe('client names', () => {
  it.each([
    ['https://www.alpha-example.com.au/', 'alpha-example.com.au'],
    ['alpha-example.com.au', 'alpha-example.com.au'],
    ['http://Beta-Example.co.uk/services?x=1', 'beta-example.co.uk'],
    ['www.gamma.example', 'gamma.example'],
  ])('%s -> %s', (name, domain) => expect(domainFromName(name)).toBe(domain));

  it('falls back to a company key for names that are not URLs', () => {
    expect(domainFromName('Delta Traders Pvt Ltd')).toBeNull();
    expect(clientKey('Delta Traders Pvt. Ltd.').key).toBe(clientKey('delta traders').key);
  });
});

describe('status mapping (TechSpec 7.4)', () => {
  it('turns a person in a status name into an assignee hint', () => {
    expect(resolveStatus(mapping, 'SEO', 'Create Baseline - Utkarsha')).toMatchObject({ stage: 'Baseline', assigneeHint: 'Utkarsha' });
    expect(resolveStatus(mapping, 'WEB_DEV', 'Mockup / Figma - Pranita')).toMatchObject({ stage: 'Design (Figma)', assigneeHint: 'Pranita' });
  });

  it('keeps Google Ads working stages open (ClickUp files them under Done)', () => {
    expect(resolveStatus(mapping, 'GOOGLE_ADS', 'Ads Live')).toMatchObject({ stage: 'Live optimisation', statusType: 'ACTIVE' });
  });

  it('treats every flavour of stopped work the same', () => {
    for (const s of ['Stop Work', 'Stopped Work', 'Project Stopped']) {
      expect(resolveStatus(mapping, 'SOCIAL_MEDIA', s)).toMatchObject({ statusType: 'STOPPED', stageUnknown: true });
    }
  });

  it('maps completion to the last Done stage of the department', () => {
    expect(resolveStatus(mapping, 'GRAPHIC_DESIGN', 'Complete')).toMatchObject({ stage: 'Final files delivered', statusType: 'DONE' });
  });

  it('reports statuses it does not know instead of guessing', () => {
    expect(resolveStatus(mapping, 'SEO', 'Something new')).toBeNull();
  });
});

describe('buildPlan', () => {
  const lists = new Map<string, ClickUpTask[]>([
    ['11936099', [task('a1', 'https://alpha-example.com.au/', 'Active AMC'), task('a2', 'alpha-example.com.au', 'Project Closed')]],
    ['9802117', [task('g1', 'www.alpha-example.com.au', 'Ads Live'), task('g2', 'beta.example', 'Mystery status')]],
    [
      '49349407',
      [
        task('s1', 'beta.example', 'Implementation - Pooja', {
          text_content: 'Contact owner@beta.example or +44 7700 900123\nWP login - username: betaadmin password: Tr0ub4dor!',
        }),
        task('s2', 'Kickoff notes', 'On Page', { parent: 's1' }),
      ],
    ],
  ]);
  const plan = buildPlan(mapping, lists);

  it('merges one client across lists by domain', () => {
    const alpha = plan.clients.find((c) => c.key === 'alpha-example.com.au')!;
    expect(alpha.projects).toBe(3);
    expect(alpha.lists.sort()).toEqual(['AMC', 'Google Ads']);
  });

  it('archives finished work and keeps subtasks off the project list', () => {
    expect(plan.projects.find((p) => p.taskId === 'a2')).toMatchObject({ archived: true, statusType: 'DONE' });
    expect(plan.projects.map((p) => p.taskId)).not.toContain('s2');
    expect(plan.subtasks).toBe(1);
  });

  it('collects unmapped statuses as gaps', () => {
    expect(plan.gaps).toEqual([{ listName: 'Google Ads', department: 'GOOGLE_ADS', clickupStatus: 'Mystery status', tasks: 1 }]);
  });

  it('finds contact details and logins, and previews them masked', () => {
    expect(plan.extractions.map((e) => e.kind).sort()).toEqual(['credential', 'email', 'phone']);
    const text = JSON.stringify(plan.extractions);
    expect(text).not.toContain('owner@beta.example');
    expect(text).not.toContain('900123');
    expect(text).not.toContain('Tr0ub4dor');
    expect(text).toContain('o***@beta.example');
  });
});

describe('dry run against a fake ClickUp', () => {
  function fakeClickUp(listIds: string[], tasks: Record<string, ClickUpTask[]>): Fetcher {
    return async (url) => {
      const path = url.replace('https://api.clickup.com/api/v2', '');
      let body: unknown;
      if (path.startsWith('/team/')) body = { spaces: [{ id: mapping.workspace.spaceId, name: mapping.workspace.spaceName }] };
      else if (path.includes('/folder?')) body = { folders: [{ id: 'f1', name: 'All', lists: listIds.map((id) => ({ id, name: id })) }] };
      else if (path.includes('/list?')) body = { lists: [] };
      else {
        const id = path.split('/')[2]!;
        const page = Number(new URL(`http://x${path}`).searchParams.get('page'));
        body = { tasks: page === 0 ? (tasks[id] ?? []) : [], last_page: true };
      }
      return { ok: true, status: 200, headers: new Headers(), json: async () => body };
    };
  }

  it('writes the four report files with masked values only', async () => {
    const ids = mapping.lists.map((l) => l.id);
    const client = new ClickUpClient('token', fakeClickUp(ids, { '49349407': [task('s1', 'beta.example', 'On Page', { text_content: 'pass: hunter2hunter2' })] }));
    const out = mkdtempSync(join(tmpdir(), 'opshub-import-'));
    await dryRun(client, mapping, out, () => {});
    expect(readFileSync(join(out, 'summary.md'), 'utf8')).toContain('Projects: 1');
    for (const f of ['mapping-gaps.csv', 'clients-dedup.csv', 'pii-extractions.csv', 'projects.csv']) {
      expect(readFileSync(join(out, f), 'utf8')).not.toContain('hunter2hunter2');
    }
    expect(readFileSync(join(out, 'pii-extractions.csv'), 'utf8')).toContain('[credential,');
  });

  it('stops when a mapped list no longer exists in ClickUp', async () => {
    const ids = mapping.lists.map((l) => l.id).filter((id) => id !== '7777694');
    const client = new ClickUpClient('token', fakeClickUp(ids, {}));
    await expect(dryRun(client, mapping, mkdtempSync(join(tmpdir(), 'opshub-import-')), () => {})).rejects.toThrow(/7777694 Web Development/);
  });
});

describe('dry run from a ClickUp CSV export (invented data)', () => {
  const csvText = [
    'Folder,List,Task ID,Task Name,Subtask of,Status,Assignees,Created,Description,Comments,Archived',
    'SEO,SEO,t1,https://alpha-example.com/,,On Page Creation ,"Asha Example,Ravi Example",2026-03-01 10:00:00.000000,"Owner phone +91 98200 12345","ops@example.com: Dear Client, mail us at hello@alpha-example.com",no',
    'SEO,SEO,t2,Fix titles,t1,to do,Asha Example,2026-03-02 10:00:00.000000,,,no',
    'Development,Web Development,t3,beta-example.com,,in progress/ development,Ravi Example,2026-03-03 10:00:00.000000,"line one\nline two, with ""quotes""",,no',
    'Development,Web Development,t4,gamma-example.com,,complete,,2026-03-04 10:00:00.000000,,,yes',
    'SEO,Link Building Requests,t5,delta-example.com,,to do,,2026-03-05 10:00:00.000000,,,no',
    'PRE SALES,"SERP ,Backlinks, GA Request",t6,epsilon-example.com,,complete,,2026-03-06 10:00:00.000000,,,no',
    'Google Ads,List,t7,zeta-example.com,,awaiting invoice ,,2026-03-07 10:00:00.000000,,,no',
  ].join('\n');

  it('reads quoted fields with commas, quotes and line breaks', () => {
    const rows = parseCsv('a,b\n"x, y","he said ""hi""\nnext line"\n');
    expect(rows).toEqual([
      ['a', 'b'],
      ['x, y', 'he said "hi"\nnext line'],
    ]);
  });

  it('finds lists by name or by folder, skips archived rows and reports lists it does not know', () => {
    const read = tasksFromExport(parseCsv(csvText), mapping);
    expect(read.rows).toBe(7);
    expect(read.archivedSkipped).toBe(1);
    expect([...read.unmatched.entries()]).toEqual([['SEO / Link Building Requests', 1]]);
    // "SERP ,Backlinks, GA Request" matches the mapped "SERP, Backlinks, GA Request"; Google Ads' "List" matches its folder.
    expect(read.tasksByList.get('193331004')?.map((t) => t.id)).toEqual(['t6']);
    expect(read.tasksByList.get('9802117')?.map((t) => t.id)).toEqual(['t7']);
    expect(read.people.get('Asha Example')).toBe(2);
    expect(read.tasksByList.get('7777694')?.[0]?.text_content).toBe('line one\nline two, with "quotes"');
  });

  it('brings due dates (the day in India) and priorities, and puts Advanced seo on its own board', () => {
    const lines = [
      'Folder Name/Path,List Name,Task ID,Task Name,Parent ID,Status,Date Created,Due Date,Priority',
      // 1772404200000 is 2 Mar 2026 04:00 in India, still 1 Mar in UTC.
      'SEO,Advanced seo,d1,https://alpha-example.com/,null,implementation- (pooja),1772445600000,1772404200000,1',
      'SEO,SEO,d2,beta-example.com,null,on page,1772445600000,,null',
      'SEO,SEO,d3,gamma-example.com,null,on page,1772445600000,2026-03-05,low',
    ];
    const read = tasksFromExport(parseCsv(lines.join('\n')), mapping);
    const plan = buildPlan(mapping, read.tasksByList);
    expect(plan.gaps).toEqual([]);
    const { tasks, projects } = importRecords(mapping, read.tasksByList, plan);
    const day = (id: string) => tasks.find((t) => t.id === id)!;
    expect(day('d1')).toMatchObject({ dueDate: new Date('2026-03-02T00:00:00.000Z'), priority: 'URGENT' });
    expect(day('d2')).toMatchObject({ dueDate: null, priority: null });
    expect(day('d3')).toMatchObject({ dueDate: new Date('2026-03-05T00:00:00.000Z'), priority: 'LOW' });
    expect(projects.find((p) => p.taskId === 'd1')).toMatchObject({ department: 'ADVANCED_SEO', stage: 'On-page Implementation' });
  });

  it('reads the 2026 export layout: bracketed folders and assignees, epoch dates, JSON comments', () => {
    const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const head = ['Task ID', 'Task Name', 'Task Content', 'Status', 'Date Created', 'Parent ID', 'Assignees', 'Tags', 'List Name', 'Folder Name/Path', 'Comments'];
    const comments = JSON.stringify([{ text: 'Client asked to use hello@delta-example.com', by: 'ops@example.com', assigned: false }]);
    const lines = [
      head.join(','),
      ['n1', '[Draft] Delta Example', 'brief', 'to do', '1772445600000', 'null', '[Asha Example,Ravi Example]', '[]', 'List', '["Google Ads"]', comments].map(q).join(','),
      ['n2', 'Delta keyword check', '', 'complete', '1772445600000', 'n1', '[Asha Example]', '[urgent]', 'SEO - Keyword Analysis', '["PRE SALES"]', '[]'].map(q).join(','),
    ];
    const read = tasksFromExport(parseCsv(lines.join('\n')), mapping);
    expect([...read.unmatched.keys()]).toEqual([]);
    const ads = read.tasksByList.get('9802117')![0]!;
    // Task names keep their brackets; only list columns are unwrapped.
    expect(ads).toMatchObject({ name: '[Draft] Delta Example', parent: null, date_created: '1772445600000' });
    expect(ads.assignees).toEqual([{ username: 'Asha Example' }, { username: 'Ravi Example' }]);
    // Only the comment text is kept, not the staff author.
    expect(ads.text_content).toContain('hello@delta-example.com');
    expect(ads.text_content).not.toContain('ops@example.com');
    const sub = [...read.tasksByList.values()].flat().find((t) => t.id === 'n2')!;
    expect(sub).toMatchObject({ parent: 'n1', tags: [{ name: 'urgent' }] });
    expect(read.people.get('Asha Example')).toBe(2);
  });

  it('matches statuses whatever their spacing, and still reports real unknowns', () => {
    expect(statusKey('in progress/ development')).toBe(statusKey('in progress / development'));
    const read = tasksFromExport(parseCsv(csvText), mapping);
    const plan = buildPlan(mapping, read.tasksByList);
    expect(plan.projects.find((p) => p.taskId === 't3')?.stage).toBe('Development');
    expect(plan.projects.find((p) => p.taskId === 't1')?.stage).toBe('Mapped Page Content');
    expect(plan.subtasks).toBe(1);
    expect(plan.gaps.map((g) => g.clickupStatus.trim())).toEqual(['awaiting invoice']);
  });

  it('turns the plan into records for the write step: subtasks keep their parent, statuses resolve per department', () => {
    const read = tasksFromExport(parseCsv(csvText), mapping);
    const plan = buildPlan(mapping, read.tasksByList);
    const rec = importRecords(mapping, read.tasksByList, plan);
    expect(rec.projects.map((p) => p.taskId)).toEqual(plan.projects.map((p) => p.taskId));
    expect(rec.projects.find((p) => p.taskId === 't6')?.taskType).toBe('PRESALES_REQUEST');
    expect(rec.projects.find((p) => p.taskId === 't1')?.taskType).toBe('DELIVERABLE');
    const sub = rec.tasks.find((t) => t.id === 't2');
    expect(sub).toMatchObject({ parentId: 't1', statusType: 'NOT_STARTED', assignees: ['Asha Example'] });
    expect(sub?.createdAt?.toISOString()).toBe('2026-03-02T10:00:00.000Z');
    expect(rec.clients.find((c) => c.key === 'alpha-example.com')).toMatchObject({ kind: 'domain' });
  });

  it('scans comments as well as descriptions, and writes masked previews plus people and unmatched lists', () => {
    const out = mkdtempSync(join(tmpdir(), 'opshub-import-csv-'));
    const { plan } = dryRunFromExport(csvText, mapping, out, () => {});
    const kinds = plan.extractions.filter((e) => e.taskId === 't1').map((e) => e.kind).sort();
    // The comment author (ops@example.com) is staff and is not counted; the client's address is.
    expect(kinds).toEqual(['email', 'phone']);
    const pii = readFileSync(join(out, 'pii-extractions.csv'), 'utf8');
    expect(pii).not.toContain('98200');
    expect(pii).not.toContain('hello@alpha-example.com');
    expect(readFileSync(join(out, 'people.csv'), 'utf8')).toContain('"Asha Example",2');
    expect(readFileSync(join(out, 'unmatched-lists.csv'), 'utf8')).toContain('"SEO / Link Building Requests",1');
  });
});
