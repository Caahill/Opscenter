// pnpm --filter @opshub/api keys:rewrap [--check]
// After putting a new version first in PII_KEYRING / VAULT_KEYRING and redeploying: moves every
// stored data key onto the new version, then reports how many values are still on old versions.
// --check only counts. Prints table names and counts, never values.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@opshub/db';
import { loadEnv } from '../config/env';
import { CryptoService } from './crypto.service';
import { createKeyProvider } from './key-providers';
import { prismaTables, rewrapAll, type TableReport } from './rewrap';

const rootEnv = resolve(__dirname, '../../../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const print = (title: string, reports: TableReport[]) => {
  console.warn(title);
  for (const r of reports) {
    console.warn(`  ${r.table}: ${r.values} value(s), ${r.rewrapped} re-wrapped, ${r.remaining} on an old version${r.failed ? `, ${r.failed} failed` : ''}`);
  }
};

async function main() {
  const env = loadEnv();
  if (env.KMS_MODE !== 'env') throw new Error('keys:rewrap needs KMS_MODE=env (KMS rotates its own keys)');
  const crypto = new CryptoService(createKeyProvider(env), env);
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    const tables = prismaTables(prisma);
    console.warn(`Current versions: ${crypto.keyIdFor('pii')}, ${crypto.keyIdFor('vault')}`);
    if (!process.argv.includes('--check')) print('Re-wrap:', await rewrapAll(tables, crypto, { write: true }));
    const check = await rewrapAll(tables, crypto, { write: false });
    print('Check:', check);
    const remaining = check.reduce((n, r) => n + r.remaining + r.failed, 0);
    console.warn(remaining === 0 ? 'All values are on the current version. Older versions can be removed from the keyrings.' : `${remaining} value(s) are not on the current version. Keep the older versions in the keyrings.`);
    if (remaining > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
