// First start of a production site (21 Dec 2026): a new database has no users, and sign-in lets in
// only people who already exist, so nobody could sign in. On an empty database this creates
// the teams, the default pipelines and packages, office holidays and one Admin. Once anyone exists
// it does nothing, so later deploys never touch what people changed. No demo data, ever.
import type { PrismaClient } from '@prisma/client';
import { seedCatalog } from './seed-catalog';
import { seedHolidays, seedTeams } from './seed-base';

export interface FirstAdmin {
  email: string;
  name: string;
  /** AUTH_MODE=password: hash of FIRST_ADMIN_PASSWORD. It works once; the Admin picks their own at first sign-in. */
  passwordHash?: string;
}

export type FirstStartResult =
  | { done: false; reason: 'HAS_USERS' }
  | { done: true; teams: number; pipelines: number; packages: number; holidays: number; adminEmail: string };

export async function seedFirstStart(prisma: PrismaClient, admin: FirstAdmin): Promise<FirstStartResult> {
  if ((await prisma.user.count()) > 0) return { done: false, reason: 'HAS_USERS' };
  const teams = await seedTeams(prisma);
  const catalog = await seedCatalog(prisma);
  const holidays = await seedHolidays(prisma);
  await prisma.user.create({
    data: {
      email: admin.email,
      name: admin.name,
      roles: ['ADMIN'],
      ...(admin.passwordHash ? { passwordHash: admin.passwordHash, mustChangePassword: true, passwordChangedAt: new Date() } : {}),
    },
  });
  return { done: true, teams: teams.size, pipelines: catalog.pipelines, packages: catalog.packages, holidays, adminEmail: admin.email };
}
