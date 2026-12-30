// Job registry (TechSpec 8). Each job is idempotent, so retries and reruns are safe.
import { deliverPush, importRankingRuns, processRankingRuns, tickRankingSlots, notifyLeaveImpact, sendDigests, sendDueReminders, sendRenewalAlerts, sendQuoteFollowups, sendRecruitReminders, sendReportReminders, sendSocialReminders, releasePodWatches, type PrismaClient, type SendMail, type SendPush } from '@opshub/db';
import type { DataForSeoClient, SerpConsoleClient } from '@opshub/integrations';
import { SerpConsoleFeed, SerpConsoleRun } from '@opshub/shared';
import { generateCycles, istDate } from './cycle-generate';

export interface JobContext {
  prisma: PrismaClient;
  now: () => Date;
  /** Notification delivery; set by main.ts and run-once.ts from the environment. */
  mail?: SendMail;
  push?: SendPush;
  appUrl?: string;
  /** Ranking feed (PRD 6.4); fake unless SERP_CONSOLE_MODE=live. */
  serpConsole?: SerpConsoleClient | null;
  /** Ranking checks for runs started in Ops Hub (PRD 6.4 New run). */
  /** Null in production while no rank source is set: queued runs wait instead of getting invented ranks. */
  dataForSeo?: DataForSeoClient | null;
}

const istDay = (at: Date) => {
  const { y, m, d } = istDate(at);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

export interface JobDefinition {
  /** Repeat schedule, cron in IST. Omit for jobs that are only enqueued on demand. */
  cron?: string;
  run: (ctx: JobContext, data: unknown) => Promise<Record<string, unknown>>;
}

/** `pnpm jobs:run <job> <arg>` passes `{ arg }`; queued jobs pass named fields. */
const field = (data: unknown, name: string): unknown => {
  const d = data as Record<string, unknown> | null;
  return d?.[name] ?? d?.arg;
};

/** `pnpm jobs:run cycle.generate 2026-11-15` runs as if it were that day. */
function dateArg(data: unknown, now: () => Date): Date {
  const date = field(data, 'date');
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) return new Date(`${date}T12:00:00+05:30`);
  return now();
}

/** Set when a full copy of SERP Console's history has finished (rankings.sync). */
const FULL_COPY = { source: 'serp-console', externalId: 'full-copy' };

export const JOBS = {
  /** Revoke credential grants past expiry (min of task close and 7 days). TechSpec 5.7. */
  'grants.expire': {
    cron: '0 * * * *',
    run: async ({ prisma, now }: JobContext, _data: unknown) => {
      const { count } = await prisma.credentialGrant.updateMany({
        where: { revokedAt: null, expiresAt: { lte: now() } },
        data: { revokedAt: now() },
      });
      return { revoked: count };
    },
  },
  /** Daily 00:30 IST: monthly retainer tasks for projects whose cycle day is today. */
  'cycle.generate': {
    cron: '30 0 * * *',
    run: async ({ prisma, now }: JobContext, data: unknown) => generateCycles(prisma, dateArg(data, now)),
  },
  /** Daily 18:30 IST (TechSpec 8): one email per person with what they have not read. */
  'digest.email': {
    cron: '30 18 * * *',
    run: async ({ prisma, now, mail, appUrl }: JobContext, _data: unknown) => {
      if (!mail) throw new Error('digest.email needs a mailer');
      return sendDigests(prisma, mail, { appUrl: appUrl ?? 'http://localhost:3000', now: now() });
    },
  },
  /** Daily 08:30 IST: tasks due today and overdue, once per person per day. */
  'due.reminders': {
    cron: '30 8 * * *',
    run: async ({ prisma, now }: JobContext, data: unknown) => sendDueReminders(prisma, istDay(dateArg(data, now))),
  },
  /** Every minute: push anything from the last hour not pushed yet (the API pushes straight away). */
  'notify.push': {
    cron: '* * * * *',
    run: async ({ prisma, now, push }: JobContext, _data: unknown) => {
      if (!push) throw new Error('notify.push needs a push sender');
      return deliverPush(prisma, push, { now: now() });
    },
  },
  /** Daily 09:00 IST (PRD 4.3): 30 and 7 days before a retainer or AMC ends. `pnpm jobs:run renewal.alerts 2026-12-01` time-travels. */
  'renewal.alerts': {
    cron: '0 9 * * *',
    run: async ({ prisma, now }: JobContext, data: unknown) => {
      const { y, m, d } = istDate(dateArg(data, now));
      return sendRenewalAlerts(prisma, `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    },
  },
  /** Daily 09:00 IST: weekly and monthly client reports due tomorrow, today, or missed yesterday. */
  'report.reminders': {
    cron: '0 9 * * *',
    run: async ({ prisma, now }: JobContext, data: unknown) => sendReportReminders(prisma, istDay(dateArg(data, now))),
  },
  /** Daily 10:00 IST: quotations with no reply for 3 days remind the people ticked for it (PRD 4.6). */
  'quote.followup': {
    cron: '0 10 * * *',
    run: async ({ prisma, now }: JobContext, data: unknown) => sendQuoteFollowups(prisma, dateArg(data, now)),
  },
  /** Monday to Saturday 09:30 IST: how many recruitment reminders each HR person has today (PRD 8). */
  'recruit.reminders': {
    cron: '30 9 * * 1-6',
    run: async ({ prisma, now }: JobContext, data: unknown) => sendRecruitReminders(prisma, dateArg(data, now)),
  },
  /** Every minute: "Tell me when it is free" (PRD 9), for bookings that simply end. */
  'pods.watch': {
    cron: '* * * * *',
    run: async ({ prisma, now }: JobContext, _data: unknown) => ({ told: (await releasePodWatches(prisma, now())).told }),
  },
  /** Hourly: Social Media reminders, each person at the hour they picked (IST). */
  'social.reminders': {
    cron: '0 * * * *',
    run: async ({ prisma, now }: JobContext, data: unknown) => sendSocialReminders(prisma, dateArg(data, now)),
  },
  /**
   * Nightly 03:00 IST (TechSpec 10): rebuilds message search text, e.g. after a client is renamed.
   * The API keeps it current on every write; this catches anything that drifted.
   */
  'search.reindex': {
    cron: '0 3 * * *',
    run: async ({ prisma }: JobContext, _data: unknown) => {
      const updated = await prisma.$executeRaw`
        UPDATE "Communication" c
        SET "searchVector" = to_tsvector('english',
          coalesce(c."subjectMasked", '') || ' ' || c."bodyMasked" || ' ' ||
          coalesce((SELECT "companyName" FROM "Client" WHERE id = c."clientId"), ''))`;
      return { updated };
    },
  },
  /**
   * On leave create or change: alert the TL and affected PMs (PRD 3.2). The API runs this inline
   * after each leave write; the job reruns it, e.g. `pnpm jobs:run leave.impact <leaveId>`.
   */
  'leave.impact': {
    run: async ({ prisma, now }: JobContext, data: unknown) => {
      const leaveId = field(data, 'leaveId');
      if (typeof leaveId !== 'string' || !leaveId) throw new Error('leave.impact needs a leaveId');
      const { y, m, d } = istDate(now());
      const today = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      return notifyLeaveImpact(prisma, leaveId, today);
    },
  },
  /**
   * Every 30 minutes (PRD 6.4): copy finished SERP Console runs into the ranking dashboard. Rereads
   * two days back so a report sent after its run still shows as sent, and everything once a night, so a
   * client whose website is added later still gets its history. A full copy that stops partway starts
   * again from the beginning on the next run: only a finished one leaves its mark. A run that fails
   * validation is skipped and named in the result by id. Idempotent by run id.
   */
  'rankings.sync': {
    cron: '*/30 * * * *',
    run: async ({ prisma, serpConsole, now }: JobContext, _data: unknown) => {
      if (serpConsole === null) return { mode: 'off', imported: 0 };
      if (!serpConsole) throw new Error('rankings.sync needs a SERP Console client');
      const at = new Date(now().getTime() + 5.5 * 3_600_000); // IST
      const nightly = at.getUTCHours() === 3 && at.getUTCMinutes() < 30;
      const fullDone = await prisma.importLink.findUnique({ where: { source_externalId: FULL_COPY } });
      // Runs made in Ops Hub do not count as synced.
      const last = await prisma.rankingCheck.aggregate({ where: { NOT: { externalId: { startsWith: 'ops-run:' } } }, _max: { syncedAt: true } });
      const since = fullDone && !nightly && last._max.syncedAt ? new Date(last._max.syncedAt.getTime() - 2 * 86_400_000) : null;
      if (!since && fullDone) await prisma.importLink.deleteMany({ where: FULL_COPY });
      let imported = 0;
      let unmatched = 0;
      const skippedRuns: string[] = [];
      for (let page: number | null = 1; page !== null && page <= 500; ) {
        const feed: SerpConsoleFeed = SerpConsoleFeed.parse(await serpConsole.finishedRuns(since, page));
        const runs: SerpConsoleRun[] = [];
        for (const [i, raw] of feed.runs.entries()) {
          const run = SerpConsoleRun.safeParse(raw);
          if (run.success) runs.push(run.data);
          else {
            // Where and what kind only: the values are client data.
            const id = (raw as { runId?: unknown } | null)?.runId;
            const issue = run.error.issues[0];
            skippedRuns.push(`${typeof id === 'string' ? id.slice(0, 100) : `page ${page} run ${i + 1}`}: ${issue?.path.join('.') ?? ''} ${issue?.code ?? ''}`.trim());
          }
        }
        const r = await importRankingRuns(prisma, runs);
        imported += r.imported;
        unmatched += r.unmatched;
        page = feed.nextPage && feed.nextPage > page ? feed.nextPage : null;
      }
      if (!since) await prisma.importLink.upsert({ where: { source_externalId: FULL_COPY }, create: { ...FULL_COPY, entity: 'RankingCheck', entityId: 'all' }, update: {} });
      return { mode: serpConsole.mode, full: !since, imported, unmatched, skipped: skippedRuns.length, ...(skippedRuns.length ? { skippedRuns: skippedRuns.slice(0, 20) } : {}) };
    },
  },
  /** PRD 6.4 Run slots: remind the team when its slot opens; move repeating slots on. */
  'rankings.slots': {
    cron: '* * * * *',
    run: async ({ prisma }: JobContext, _data: unknown) => tickRankingSlots(prisma),
  },
  /** PRD 6.4 New run: check the next batch of keywords of the oldest queued run with the rank source set (Serper). */
  'rankings.run': {
    cron: '* * * * *',
    run: async ({ prisma, dataForSeo, now }: JobContext, _data: unknown) => {
      if (dataForSeo === null) return { mode: 'off', checked: 0 };
      if (!dataForSeo) throw new Error('rankings.run needs a DataForSEO client');
      return { mode: dataForSeo.mode, ...(await processRankingRuns(prisma, (row) => dataForSeo.rank(row), { now, parallel: dataForSeo.provider === 'serper' ? 4 : 1 })) };
    },
  },
} satisfies Record<string, JobDefinition>;

export type JobName = keyof typeof JOBS;

export const isJobName = (name: string): name is JobName => name in JOBS;
