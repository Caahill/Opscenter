// ClickUp import, write mode (TechSpec 7.4). Production, or a staging rehearsal with --scramble.
//
//   pnpm --filter @opshub/api import:clickup:write --from-csv <export.csv> --pm <admin email> \
//     --confirm <database host> [--staff-domain syspreedigital.com] [--scramble]
//
// Run the dry run first (pnpm import:clickup --dry-run --from-csv ...) and review its report.
// Never run against a local database: AGENTS.md forbids it, and the guard below refuses.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@opshub/db';
import { loadEnv } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { createKeyProvider } from '../crypto/key-providers';
import { parseCsv, tasksFromExport } from '../../../../tools/clickup-import/src/export-file';
import { loadMapping } from '../../../../tools/clickup-import/src/mapping';
import { buildPlan } from '../../../../tools/clickup-import/src/plan';
import { importRecords } from '../../../../tools/clickup-import/src/source';
import { writeImport } from './clickup-writer';

const rootEnv = resolve(__dirname, '../../../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const all = (name: string) => process.argv.flatMap((a, i) => (a === name && process.argv[i + 1] ? [process.argv[i + 1]!] : []));

async function main() {
  const env = loadEnv();
  const scramble = process.argv.includes('--scramble');
  if (env.APP_ENV !== 'production' && !(env.APP_ENV === 'staging' && scramble)) {
    throw new Error('Write mode runs only on production (APP_ENV=production), or on staging with --scramble. Real client data never goes anywhere else.');
  }
  const host = new URL(env.DATABASE_URL).hostname;
  if (arg('--confirm') !== host) throw new Error(`Pass --confirm ${host} to confirm the database this import writes to.`);
  const csv = arg('--from-csv');
  const pmEmail = arg('--pm');
  if (!csv || !pmEmail) throw new Error('Pass --from-csv <ClickUp export CSV> and --pm <email of the Admin who will own imported clients>.');

  const cwd = process.env.INIT_CWD ?? process.cwd();
  const mapping = loadMapping(arg('--mapping') ?? resolve(__dirname, '../../../../tools/clickup-import/mapping.yaml'));
  const read = tasksFromExport(parseCsv(readFileSync(resolve(cwd, csv), 'utf8')), mapping);
  const plan = buildPlan(mapping, read.tasksByList);
  if (plan.gaps.length) throw new Error(`mapping.yaml does not cover ${plan.gaps.length} list/status pairs. Run the dry run and fix mapping-gaps.csv first.`);
  const records = importRecords(mapping, read.tasksByList, plan);

  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    const pm = await prisma.user.findUnique({ where: { email: pmEmail.toLowerCase() } });
    if (!pm || !pm.active || !pm.roles.includes('ADMIN')) throw new Error(`--pm must be an active Admin account in Ops Hub (${pmEmail} is not).`);
    const stats = await writeImport(prisma, new CryptoService(createKeyProvider(env), env), records, {
      actorId: pm.id,
      pmId: pm.id,
      staffDomains: all('--staff-domain'),
      scramble,
      log: (l) => console.warn(l),
    });
    const unmatched = [...stats.unmatchedAssignees.entries()].sort((a, b) => b[1] - a[1]);
    console.warn(`Done. Tasks: ${stats.tasks.created} created. Stage not found (put on the first stage): ${stats.missingStage}.`);
    if (unmatched.length) {
      console.warn(`No Ops Hub account for these assignees, so their tasks are unassigned (invite them, then re-run: the re-run assigns their unassigned imported tasks):`);
      for (const [name, count] of unmatched) console.warn(`  ${name}: ${count}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
