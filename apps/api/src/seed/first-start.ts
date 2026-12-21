// Run at API start on the production site (apps/api/scripts/start.sh). On an empty database it
// creates the teams, pipelines, packages, holidays and the first Admin from FIRST_ADMIN_EMAIL and
// FIRST_ADMIN_NAME, so that person can sign in with Google and add everyone else. Does nothing once
// anyone exists. Never seeds demo data.
import { PrismaClient, seedFirstStart } from '@opshub/db';
import { loadEnv, type Env } from '../config/env';

/** What is wrong with the first Admin settings, or null. Never echoes the values. */
export function firstAdminProblem(env: Pick<Env, 'GOOGLE_ALLOWED_DOMAINS'>, email: string | undefined, name: string | undefined): string | null {
  if (!email?.trim()) return 'FIRST_ADMIN_EMAIL is not set';
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return 'FIRST_ADMIN_EMAIL is not an email address';
  const domain = clean.split('@')[1]!;
  if (env.GOOGLE_ALLOWED_DOMAINS.length && !env.GOOGLE_ALLOWED_DOMAINS.includes(domain)) {
    return 'FIRST_ADMIN_EMAIL must be on one of GOOGLE_ALLOWED_DOMAINS, or Google sign-in will refuse it';
  }
  if (!name?.trim()) return 'FIRST_ADMIN_NAME is not set';
  return null;
}

async function main() {
  const env = loadEnv();
  if (env.APP_ENV !== 'production') return;
  const prisma = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    if ((await prisma.user.count()) > 0) return;
    const email = process.env.FIRST_ADMIN_EMAIL;
    const name = process.env.FIRST_ADMIN_NAME;
    const problem = firstAdminProblem(env, email, name);
    if (problem) {
      // Stop the deploy: a production site nobody can sign in to is no use.
      throw new Error(`First start: the database is empty and ${problem}. Set it on the api service and redeploy.`);
    }
    const r = await seedFirstStart(prisma, { email: email!.trim().toLowerCase(), name: name!.trim() });
    if (r.done) {
      console.warn(`First start: ${r.teams} teams, ${r.pipelines} pipelines, ${r.packages} packages, ${r.holidays} holidays and the first Admin created. Sign in with Google as that Admin.`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
