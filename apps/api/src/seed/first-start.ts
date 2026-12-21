// Run at API start on the production site (apps/api/scripts/start.sh). On an empty database it
// creates the teams, pipelines, packages, holidays and the first Admin from FIRST_ADMIN_EMAIL and
// FIRST_ADMIN_NAME (and FIRST_ADMIN_PASSWORD with AUTH_MODE=password), so that person can sign in
// and add everyone else. Does nothing once anyone exists. Never seeds demo data.
import { PrismaClient, seedFirstStart } from '@opshub/db';
import { PASSWORD_MIN_LENGTH } from '@opshub/shared';
import { hashPassword } from '../auth/password';
import { loadEnv, type Env } from '../config/env';

/** What is wrong with the first Admin settings, or null. Never echoes the values. */
export function firstAdminProblem(
  env: Pick<Env, 'GOOGLE_ALLOWED_DOMAINS' | 'AUTH_MODE'>,
  email: string | undefined,
  name: string | undefined,
  password?: string,
): string | null {
  if (!email?.trim()) return 'FIRST_ADMIN_EMAIL is not set';
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return 'FIRST_ADMIN_EMAIL is not an email address';
  const domain = clean.split('@')[1]!;
  if (env.AUTH_MODE === 'google' && env.GOOGLE_ALLOWED_DOMAINS.length && !env.GOOGLE_ALLOWED_DOMAINS.includes(domain)) {
    return 'FIRST_ADMIN_EMAIL must be on one of GOOGLE_ALLOWED_DOMAINS, or Google sign-in will refuse it';
  }
  if (!name?.trim()) return 'FIRST_ADMIN_NAME is not set';
  if (env.AUTH_MODE === 'password') {
    if (!password) return 'FIRST_ADMIN_PASSWORD is not set';
    if (password.length < PASSWORD_MIN_LENGTH) return `FIRST_ADMIN_PASSWORD must be at least ${PASSWORD_MIN_LENGTH} characters`;
  }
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
    const password = process.env.FIRST_ADMIN_PASSWORD;
    const problem = firstAdminProblem(env, email, name, password);
    if (problem) {
      // Stop the deploy: a production site nobody can sign in to is no use.
      throw new Error(`First start: the database is empty and ${problem}. Set it on the api service and redeploy.`);
    }
    const passwordHash = env.AUTH_MODE === 'password' ? await hashPassword(password!) : undefined;
    const r = await seedFirstStart(prisma, { email: email!.trim().toLowerCase(), name: name!.trim(), passwordHash });
    if (r.done) {
      const how = env.AUTH_MODE === 'password' ? 'with FIRST_ADMIN_PASSWORD (it asks for a new one), then delete that variable' : 'with Google';
      console.warn(`First start: ${r.teams} teams, ${r.pipelines} pipelines, ${r.packages} packages, ${r.holidays} holidays and the first Admin created. Sign in as that Admin ${how}.`);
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
