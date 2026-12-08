// pnpm import:clickup --dry-run [--out ./import-report] [--mapping tools/clickup-import/mapping.yaml]
// pnpm import:clickup --dry-run --from-csv ./clickup-export.csv [--out ...]   (ClickUp "Export tasks" CSV; no token)
// Phase 1B: dry run only. Write mode (staging, then production) arrives with Phase 1G.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ClickUpClient, type ClickUpTask } from './clickup';
import { parseCsv, tasksFromExport } from './export-file';
import { loadMapping, type Mapping } from './mapping';
import { buildPlan } from './plan';
import { writeReport } from './report';

const root = resolve(__dirname, '../../..');
if (existsSync(resolve(root, '.env'))) process.loadEnvFile(resolve(root, '.env'));

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** TechSpec 7.4: re-read the hierarchy and stop if a mapped list id no longer matches. */
export async function verifyHierarchy(client: ClickUpClient, mapping: Mapping): Promise<void> {
  const spaces = await client.spaces(mapping.workspace.teamId);
  if (!spaces.some((s) => s.id === mapping.workspace.spaceId)) {
    throw new Error(`Space ${mapping.workspace.spaceId} (${mapping.workspace.spaceName}) not found in workspace ${mapping.workspace.teamId}`);
  }
  const folders = await client.folders(mapping.workspace.spaceId);
  const lists = new Map<string, string>();
  for (const f of folders) for (const l of f.lists) lists.set(l.id, l.name);
  for (const l of await client.folderlessLists(mapping.workspace.spaceId)) lists.set(l.id, l.name);
  const missing = mapping.lists.filter((l) => !lists.has(l.id));
  if (missing.length) {
    throw new Error(`These mapped lists no longer exist in ClickUp; update mapping.yaml:\n${missing.map((l) => `  ${l.id} ${l.name}`).join('\n')}`);
  }
}

export async function dryRun(client: ClickUpClient, mapping: Mapping, outDir: string, log = console.warn) {
  await verifyHierarchy(client, mapping);
  const tasksByList = new Map<string, ClickUpTask[]>();
  for (const list of mapping.lists) {
    const tasks = await client.tasks(list.id);
    log(`${list.name}: ${tasks.length} tasks`);
    tasksByList.set(list.id, tasks);
  }
  const plan = buildPlan(mapping, tasksByList);
  const files = writeReport(plan, outDir, { generatedAt: new Date().toISOString(), lists: mapping.lists.length });
  log(`Report written to ${outDir}: ${files.join(', ')}`);
  return plan;
}

/** The same dry run from a ClickUp "Export tasks" CSV: no token, and no check against the live hierarchy. */
export function dryRunFromExport(csvText: string, mapping: Mapping, outDir: string, log = console.warn) {
  const read = tasksFromExport(parseCsv(csvText), mapping);
  for (const list of mapping.lists) log(`${list.name}: ${read.tasksByList.get(list.id)?.length ?? 0} tasks`);
  const plan = buildPlan(mapping, read.tasksByList);
  const files = writeReport(plan, outDir, { generatedAt: new Date().toISOString(), lists: mapping.lists.length });
  const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const table = (head: string, rows: Map<string, number>) =>
    [head, ...[...rows.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${q(k)},${n}`)].join('\n') + '\n';
  writeFileSync(join(outDir, 'unmatched-lists.csv'), table('folder_and_list,tasks', read.unmatched));
  writeFileSync(join(outDir, 'people.csv'), table('assignee,tasks', read.people));
  log(`Rows read: ${read.rows}. Archived in ClickUp and left out: ${read.archivedSkipped}. In lists mapping.yaml does not cover: ${[...read.unmatched.values()].reduce((a, b) => a + b, 0)}.`);
  log(`Report written to ${outDir}: ${[...files, 'unmatched-lists.csv', 'people.csv'].join(', ')}`);
  return { plan, read };
}

async function main() {
  if (!process.argv.includes('--dry-run')) {
    console.error('Only --dry-run is available in Phase 1B. The real import runs against staging, then production, in Phase 1G.');
    process.exit(2);
  }
  const mapping = loadMapping(arg('--mapping') ?? resolve(__dirname, '../mapping.yaml'));
  const outDir = resolve(process.env.INIT_CWD ?? process.cwd(), arg('--out') ?? 'import-report');
  const fromCsv = arg('--from-csv');
  if (fromCsv) {
    dryRunFromExport(readFileSync(resolve(process.env.INIT_CWD ?? process.cwd(), fromCsv), 'utf8'), mapping, outDir);
    return;
  }
  const token = process.env.CLICKUP_TOKEN;
  if (!token) {
    console.error('Set CLICKUP_TOKEN (a personal API token from an Admin account, for the import window only), or pass --from-csv with a ClickUp task export.');
    process.exit(2);
  }
  await dryRun(new ClickUpClient(token), mapping, outDir);
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
