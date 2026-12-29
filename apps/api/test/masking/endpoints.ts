// Masking contract crawler registry (AGENTS.md "Tests you must write", step 2).
// Every GET route must appear here or in MASKING_EXEMPT; the suite fails otherwise.
import type { TestContext } from '../helpers';

export interface MaskingEndpoint {
  /** Route pattern as Nest reports it, e.g. /api/v1/users/:id */
  route: string;
  /** Concrete URL to request; defaults to `route`. */
  url?: (ctx: TestContext) => Promise<string>;
}

const demoClient = async (ctx: TestContext) =>
  (await ctx.prisma.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } })).id;
const demoProject = async (ctx: TestContext, department: 'SEO' | 'AMC') =>
  (await ctx.prisma.project.findFirstOrThrow({ where: { department, client: { companyName: 'Demo Co' } } })).id;
const memberTask = async (ctx: TestContext) =>
  (
    await ctx.prisma.task.findFirstOrThrow({
      where: { assignee: { email: 'member.seo@dev.local' }, project: { client: { companyName: 'Demo Co' } } },
    })
  ).id;

const seoTeam = async (ctx: TestContext) => (await ctx.prisma.team.findFirstOrThrow({ where: { department: 'SEO', name: 'SEO' } })).id;
const demoLeave = async (ctx: TestContext) =>
  (await ctx.prisma.leave.findFirstOrThrow({ where: { user: { email: 'member.seo@dev.local' } }, orderBy: { createdAt: 'asc' } })).id;

const waThread = async (ctx: TestContext) =>
  (await ctx.prisma.communication.findUniqueOrThrow({ where: { externalId: 'wamid.demo-banner-question' } })).threadKey;

const demoBilling = async (ctx: TestContext) =>
  (await ctx.prisma.billingRequest.findFirstOrThrow({ where: { client: { companyName: 'Demo Co' }, reason: 'ADDITIONAL_TASK' }, orderBy: { createdAt: 'asc' } })).id;

// A Demo Co quotation by its PM: 38475.50 plus GST 18% (6925.59) is 45401.09 (quotes.api.test covers the flow).
/** The contract of the Demo Co quotation (PRD 4.9), made once per database. */
const demoContract = async (ctx: TestContext) => {
  const quotationId = await demoQuote(ctx);
  const { clientId } = await ctx.prisma.quotation.findUniqueOrThrow({ where: { id: quotationId } });
  return (await ctx.prisma.contract.upsert({ where: { quotationId }, update: {}, create: { quotationId, clientId } })).id;
};
/** An open add-on request on the Demo Co SEO project (PRD 4.7), made once per database. */
const demoAddOn = async (ctx: TestContext) => {
  const projectId = await demoProject(ctx, 'SEO');
  const found = await ctx.prisma.addOnRequest.findFirst({ where: { projectId, item: 'Masking blogs' } });
  if (found) return found.id;
  const member = await ctx.prisma.user.findFirstOrThrow({ where: { email: 'member.seo@dev.local' } });
  return (await ctx.prisma.addOnRequest.create({ data: { projectId, item: 'Masking blogs', quantity: 2, reason: 'More blogs to push rankings', requestedById: member.id } })).id;
};
const demoQuote = async (ctx: TestContext) => {
  // Matched by its total: the API tests make other Demo Co quotations in the same database in CI.
  const found = await ctx.prisma.quotation.findFirst({ where: { client: { companyName: 'Demo Co' }, total: '45401.09' } });
  if (found) return found.id;
  const client = await ctx.prisma.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } });
  const pm = await ctx.prisma.user.findFirstOrThrow({ where: { email: 'pm@dev.local' } });
  const q = await ctx.prisma.quotation.create({
    data: {
      clientId: client.id,
      currency: 'INR',
      validUntil: new Date('2031-01-31T00:00:00Z'),
      gstPercent: '18',
      subtotal: '38475.50',
      tax: '6925.59',
      total: '45401.09',
      createdById: pm.id,
      items: { create: [{ sortOrder: 0, name: 'SEO + AEO + GEO', unit: 'MONTHLY', price: '38475.50', timeline: [{ phase: 'Audit', weeks: 2 }] }] },
    },
  });
  return q.id;
};

// A Demo Co NDA request (made here so the crawler has a row; nda.api.test covers the flow).
const demoNda = async (ctx: TestContext) => {
  const found = await ctx.prisma.ndaRequest.findFirst({ where: { client: { companyName: 'Demo Co' } } });
  if (found) return found.id;
  const client = await ctx.prisma.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } });
  const contact = await ctx.prisma.contact.findFirstOrThrow({ where: { clientId: client.id } });
  const pm = await ctx.prisma.user.findFirstOrThrow({ where: { email: 'pm@dev.local' } });
  return (await ctx.prisma.ndaRequest.create({ data: { clientId: client.id, contactId: contact.id, requestedById: pm.id, note: 'Mutual NDA' } })).id;
};

// The Demo Co SEO project channel; the demo seed posts a message in it that pastes client details.
const demoChannel = async (ctx: TestContext) =>
  (await ctx.prisma.chatChannel.findUniqueOrThrow({ where: { projectId: await demoProject(ctx, 'SEO') } })).id;

export const MASKING_ENDPOINTS: MaskingEndpoint[] = [
  { route: '/api/v1/admin/client-duplicates' },
  // Daily Log and MIS (PRD 1.5 daily log).
  { route: '/api/v1/me/mis/options' },
  // Weekly Plan (PRD 1.5 weekly plan).
  { route: '/api/v1/me/plan', url: async () => '/api/v1/me/plan?week=2026-12-07' },
  { route: '/api/v1/plans', url: async () => '/api/v1/plans?week=2026-12-07' },
  // Team dashboard (PRD 1.5 team dashboard).
  { route: '/api/v1/team-dashboard', url: async () => '/api/v1/team-dashboard?week=2026-12-07' },
  // Reminders (PRD 1.5 reminders).
  { route: '/api/v1/me/nudges' },
  { route: '/api/v1/me/worklog', url: async () => '/api/v1/me/worklog?from=2026-11-01&to=2026-12-31' },
  { route: '/api/v1/me/mis/days', url: async () => '/api/v1/me/mis/days?from=2026-11-30&to=2026-12-06' },
  { route: '/api/v1/mis/team', url: async () => '/api/v1/mis/team?from=2026-11-01&to=2026-12-31' },
  { route: '/api/v1/me' },
  { route: '/api/v1/users' },
  { route: '/api/v1/users', url: async () => '/api/v1/users?includeInactive=true' },
  { route: '/api/v1/teams' },
  { route: '/api/v1/sales-team' },
  { route: '/api/v1/audit-log' },
  { route: '/api/v1/dev/policy-preview' },

  { route: '/api/v1/clients' },
  { route: '/api/v1/clients', url: async () => '/api/v1/clients?search=demo' },
  { route: '/api/v1/clients/work' },
  // Ranking dashboard (PRD 6.4).
  { route: '/api/v1/rankings' },
  { route: '/api/v1/rankings/overview' },
  { route: '/api/v1/rankings/runs' },
  {
    route: '/api/v1/rankings/runs/:checkId',
    url: async (c) => `/api/v1/rankings/runs/${(await c.prisma.rankingCheck.findFirstOrThrow({ where: { externalId: 'fake-demo-2' } })).id}`,
  },
  {
    route: '/api/v1/rankings/manage',
    url: async (c) => {
      // A previous ranking for Demo Co, so the crawler sees the baseline block.
      const client = await c.prisma.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } });
      const user = await c.prisma.user.findFirstOrThrow({ where: { roles: { has: 'ADMIN' } } });
      if (!(await c.prisma.rankingBaseline.count({ where: { clientId: client.id } }))) {
        await c.prisma.rankingBaseline.create({
          data: { clientId: client.id, department: 'SEO', sourceFilename: 'masking old report.xlsx', baselineOn: new Date('2026-11-30'), createdById: user.id, rows: { create: [{ keyword: 'demo widgets', normalizedKeyword: 'demo widgets', position: 9, display: '9' }] } },
        });
      }
      return '/api/v1/rankings/manage';
    },
  },
  { route: '/api/v1/rankings/slots', url: async () => '/api/v1/rankings/slots' },
  { route: '/api/v1/rankings/slots/options', url: async () => '/api/v1/rankings/slots/options' },
  { route: '/api/v1/rankings/slots/clashes', url: async () => '/api/v1/rankings/slots/clashes?department=SEO&startsAt=2030-01-01T09:00:00Z&durationMinutes=60' },
  { route: '/api/v1/rankings/reports', url: async () => '/api/v1/rankings/reports' },
  { route: '/api/v1/rankings/reports/:id', url: async (c) => `/api/v1/rankings/reports/${await demoReport(c)}` },
  { route: '/api/v1/rankings/reports/:id/consolidated', url: async (c) => `/api/v1/rankings/reports/${await demoReport(c)}/consolidated` },
  { route: '/api/v1/rankings/status', url: async () => '/api/v1/rankings/status' },
  {
    route: '/api/v1/content',
    url: async (c) => {
      // A Demo Co blog with a comment, so the crawler sees a row (comments are masked below Admin and PM).
      const clientId = await demoClient(c);
      const user = await c.prisma.user.findFirstOrThrow({ where: { roles: { has: 'ADMIN' } } });
      if (!(await c.prisma.contentItem.count({ where: { month: '2030-01', clientId } }))) {
        await c.prisma.contentItem.create({ data: { month: '2030-01', section: 'SEO_PACKAGE', clientId, kind: 'BLOG', note: 'Sent to client', link: 'https://docs.example.com/demo', createdById: user.id } });
      }
      return '/api/v1/content?month=2030-01';
    },
  },
  {
    route: '/api/v1/social',
    url: async (c) => {
      // A Demo Co post sent back with a note and the report ticked, so the crawler sees every field.
      const clientId = await demoClient(c);
      const user = await c.prisma.user.findFirstOrThrow({ where: { roles: { has: 'ADMIN' } } });
      if (!(await c.prisma.socialPost.count({ where: { month: '2030-01', clientId } }))) {
        const at = new Date().toISOString();
        await c.prisma.socialPost.create({
          data: {
            month: '2030-01', clientId, title: 'Launch carousel', kind: 'CAROUSEL', step: 'DESIGN', note: 'Use the new logo', link: 'https://docs.example.com/demo-post', createdById: user.id,
            clientRequest: 'Post it on the 5th', clientRequestAt: new Date(), clientRequestById: user.id,
            history: [{ from: 'INTERNAL_REVIEW', to: 'DESIGN', at, byId: user.id, note: 'Fix the colours' }],
          },
        });
        await c.prisma.socialReport.create({ data: { clientId, month: '2030-01', sentById: user.id } });
      }
      return '/api/v1/social?month=2030-01';
    },
  },
  { route: '/api/v1/social/reminder' },
  { route: '/api/v1/rankings/queue/line', url: async () => '/api/v1/rankings/queue/line' },
  { route: '/api/v1/rankings/queue', url: async () => '/api/v1/rankings/queue' },
  {
    route: '/api/v1/rankings/queue/:id',
    url: async (c) => {
      // A demo run in line, so the crawler sees its keyword rows.
      const client = await c.prisma.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } });
      const user = await c.prisma.user.findFirstOrThrow({ where: { roles: { has: 'ADMIN' } } });
      const existing = await c.prisma.rankingRun.findFirst({ where: { clientId: client.id, sourceFilename: 'masking-crawl.xlsx' } });
      const run =
        existing ??
        (await c.prisma.rankingRun.create({
          data: {
            clientId: client.id,
            department: 'SEO',
            sourceFilename: 'masking-crawl.xlsx',
            totalRows: 1,
            createdById: user.id,
            rows: { create: [{ rowNumber: 2, keyword: 'demo widgets', fullUrl: 'demo.example.com', targetUrl: '*demo.*', locationName: 'India', seDomain: 'google.co.in', languageName: 'English' }] },
          },
        }));
      return `/api/v1/rankings/queue/${run.id}`;
    },
  },
  { route: '/api/v1/rankings/:clientId', url: async (c) => `/api/v1/rankings/${await demoClient(c)}` },
  { route: '/api/v1/clients/work', url: async () => '/api/v1/clients/work?search=demo' },
  { route: '/api/v1/clients/:id', url: async (c) => `/api/v1/clients/${await demoClient(c)}` },
  { route: '/api/v1/clients/:id/overview', url: async (c) => `/api/v1/clients/${await demoClient(c)}/overview` },
  { route: '/api/v1/clients/:id/contacts', url: async (c) => `/api/v1/clients/${await demoClient(c)}/contacts` },
  { route: '/api/v1/clients/:id/credentials', url: async (c) => `/api/v1/clients/${await demoClient(c)}/credentials` },
  { route: '/api/v1/projects' },
  { route: '/api/v1/projects', url: async (c) => `/api/v1/projects?clientId=${await demoClient(c)}` },
  { route: '/api/v1/projects/:id', url: async (c) => `/api/v1/projects/${await demoProject(c, 'SEO')}` },
  { route: '/api/v1/projects/:id', url: async (c) => `/api/v1/projects/${await demoProject(c, 'AMC')}` },
  { route: '/api/v1/tasks' },
  { route: '/api/v1/tasks', url: async () => '/api/v1/tasks?topLevel=true&search=demo&sort=recent' },
  { route: '/api/v1/tasks', url: async (c) => `/api/v1/tasks?clientId=${await demoClient(c)}&open=true` },
  { route: '/api/v1/tasks/:id', url: async (c) => `/api/v1/tasks/${await memberTask(c)}` },
  { route: '/api/v1/me/tasks' },
  { route: '/api/v1/me/tasks', url: async () => '/api/v1/me/tasks?view=todo' },
  { route: '/api/v1/me/tasks', url: async () => '/api/v1/me/tasks?view=queue' },
  { route: '/api/v1/me/tasks', url: async () => '/api/v1/me/tasks?view=assigned' },
  { route: '/api/v1/me/tasks', url: async () => '/api/v1/me/tasks?view=done' },
  { route: '/api/v1/me/task-summary' },
  { route: '/api/v1/task-projects' },
  { route: '/api/v1/boards' },
  { route: '/api/v1/boards/:department', url: async () => '/api/v1/boards/SEO' },
  { route: '/api/v1/boards/:department', url: async () => '/api/v1/boards/AMC?includeClosed=true' },
  { route: '/api/v1/pipelines' },
  { route: '/api/v1/packages' },

  // Phase 1C. The demo leave may lie in the past by the time this runs, so list from the start.
  { route: '/api/v1/leave', url: async () => '/api/v1/leave?from=2000-01-01' },
  { route: '/api/v1/leave/:id/impact', url: async (c) => `/api/v1/leave/${await demoLeave(c)}/impact` },
  { route: '/api/v1/holidays' },
  { route: '/api/v1/leave/out-today' },
  { route: '/api/v1/capacity' },
  { route: '/api/v1/planner/:teamId', url: async (c) => `/api/v1/planner/${await seoTeam(c)}` },
  { route: '/api/v1/notifications' },

  // Phase 1D: demo inbox (apps/api/src/seed/inbox-demo.ts) holds Demo Co addresses, numbers and a login.
  { route: '/api/v1/inbox/threads' },
  { route: '/api/v1/inbox/threads', url: async () => '/api/v1/inbox/threads?view=triage' },
  { route: '/api/v1/inbox/threads', url: async () => '/api/v1/inbox/threads?view=unmatched' },
  // Emails on a task (email from a task, like ClickUp): the demo FAQ message sits on the member's task.
  { route: '/api/v1/inbox/threads', url: async (c) => `/api/v1/inbox/threads?taskId=${await memberTask(c)}&channel=EMAIL` },
  { route: '/api/v1/inbox/threads/:key', url: async () => '/api/v1/inbox/threads/demo-thread-banner' },
  { route: '/api/v1/inbox/threads/:key', url: async () => '/api/v1/inbox/threads/demo-thread-faq' },
  { route: '/api/v1/inbox/threads/:key', url: async () => '/api/v1/inbox/threads/demo-thread-renewal-2023' },
  { route: '/api/v1/inbox/threads/:key', url: async (c) => `/api/v1/inbox/threads/${encodeURIComponent(await waThread(c))}` },
  { route: '/api/v1/inbox/unmatched' },
  { route: '/api/v1/inbox/settings' },
  { route: '/api/v1/mailboxes' },
  { route: '/api/v1/mailboxes', url: async () => '/api/v1/mailboxes?manage=true' },
  { route: '/api/v1/search', url: async () => '/api/v1/search?q=Demo%20renewal' },
  { route: '/api/v1/search', url: async () => '/api/v1/search?q=banner' },

  // Phase 1E: the demo request carries the 15750 amount; nothing here may carry a project value.
  { route: '/api/v1/billing-requests' },
  { route: '/api/v1/billing-requests', url: async (c) => `/api/v1/billing-requests?clientId=${await demoClient(c)}` },
  { route: '/api/v1/billing-requests/:id', url: async (c) => `/api/v1/billing-requests/${await demoBilling(c)}` },
  { route: '/api/v1/billing-requests/options' },
  { route: '/api/v1/accounts/outstanding' },
  { route: '/api/v1/accounts/expenses', url: async () => '/api/v1/accounts/expenses?month=2026-12' },
  { route: '/api/v1/accounts/reconcile', url: async () => '/api/v1/accounts/reconcile?month=2026-12' },
  { route: '/api/v1/incentives' },
  { route: '/api/v1/incentive-rates' },
  { route: '/api/v1/contracts' },
  { route: '/api/v1/contracts/:id', url: async (c) => `/api/v1/contracts/${await demoContract(c)}` },
  { route: '/api/v1/ndas' },
  { route: '/api/v1/ndas/:id', url: async (c) => `/api/v1/ndas/${await demoNda(c)}` },
  { route: '/api/v1/quote-prices' },
  { route: '/api/v1/quote-templates' },
  { route: '/api/v1/quote-clients' },
  { route: '/api/v1/quotes', url: async (c) => (await demoQuote(c), '/api/v1/quotes') },
  // Add-on requests (PRD 4.7).
  { route: '/api/v1/projects/:id/add-ons', url: async (c) => (await demoAddOn(c), `/api/v1/projects/${await demoProject(c, 'SEO')}/add-ons`) },
  { route: '/api/v1/add-ons', url: async (c) => (await demoAddOn(c), '/api/v1/add-ons') },
  { route: '/api/v1/add-ons/:id', url: async (c) => `/api/v1/add-ons/${await demoAddOn(c)}` },
  { route: '/api/v1/quotes', url: async (c) => `/api/v1/quotes?clientId=${await demoClient(c)}` },
  { route: '/api/v1/quotes/:id', url: async (c) => `/api/v1/quotes/${await demoQuote(c)}` },
  { route: '/api/v1/renewals' },
  { route: '/api/v1/renewals', url: async () => '/api/v1/renewals?within=365' },

  // Phase 1F: chat, notification settings, dashboards and the dev outbox.
  { route: '/api/v1/chat/channels' },
  { route: '/api/v1/chat/channels/:id/messages', url: async (c) => `/api/v1/chat/channels/${await demoChannel(c)}/messages` },
  { route: '/api/v1/chat/mention-options', url: async () => '/api/v1/chat/mention-options?q=demo' },
  { route: '/api/v1/notifications/settings' },
  { route: '/api/v1/dashboards/admin' },
  { route: '/api/v1/dashboards/pm' },
  { route: '/api/v1/dashboards/tl' },
  { route: '/api/v1/dashboards/me' },
  { route: '/api/v1/dashboards/accounts' },
  { route: '/api/v1/dashboards/hr' },
  { route: '/api/v1/dev/mail' },

  // HR Recruitment (PRD 8): HR and Admin only; every other role gets 403 (recruit.api.test).
  { route: '/api/v1/recruit/settings' },
  { route: '/api/v1/recruit/applications' },
  { route: '/api/v1/recruit/duplicates' },
  { route: '/api/v1/recruit/candidates/:id', url: async (c) => `/api/v1/recruit/candidates/${await demoCandidate(c)}` },
  { route: '/api/v1/recruit/interviews' },
  { route: '/api/v1/recruit/reminders' },
  { route: '/api/v1/recruit/mis' },

  // Pods (PRD 9): everyone sees the spaces and bookings; the interview's candidate only HR and Admin (pods.api.test).
  { route: '/api/v1/pods/spaces' },
  { route: '/api/v1/pods/day', url: async (c) => `/api/v1/pods/day?date=${await demoPodDay(c)}` },
  { route: '/api/v1/pods/now' },
  { route: '/api/v1/pods/free', url: async (c) => `/api/v1/pods/free?date=${await demoPodDay(c)}&start=09:30&minutes=60` },
];

/** GET routes that cannot return client data as JSON, with the reason. */
export const MASKING_EXEMPT: Record<string, string> = {
  '/api/v1/billing-requests/:id/invoice': 'invoice PDF download; same row scope as /billing-requests/:id (invoice.api.test)',
  '/api/v1/ndas/:id/file': 'NDA PDF download; same row scope as /ndas/:id (nda.api.test)',
  '/api/v1/quotes/:id/pdf': 'quotation PDF; only Admin, the client PM and whoever made it (quotes.api.test)',
  '/api/v1/contracts/:id/pdf': 'contract PDF; only Admin, the client PM and whoever made the quotation (contracts.api.test)',
  '/api/v1/contracts/:id/signed': 'signed contract PDF; same people as /contracts/:id/pdf (contracts.api.test)',
  '/api/v1/recruit/files/:id': 'resume download; HR and Admin only (recruit.api.test)',
  '/api/v1/recruit/mis/export': 'Excel download of /recruit/mis; HR and Admin only (recruit.api.test)',
  '/healthz': 'static status',
  '/api/v1/auth/google': 'redirect to Google',
  '/api/v1/auth/callback': 'redirect after sign-in',
  '/api/v1/auth/dev/users': 'seed staff list, dev only',
  '/api/v1/me/mis/export': 'Excel download of your own log; same fields as /me/worklog (worklog.api.test)',
  '/api/v1/mis/export': 'Excel download; same people and fields as /mis/team (worklog.api.test)',
  '/api/v1/rankings/runs/:checkId/excel': 'Excel download of the run; same scope and data as /rankings/runs/:checkId (rankings-buttons.api.test)',
  '/api/v1/rankings/reports/:id/attachment': 'Excel download of the keyword table; same run data as /rankings/runs/:checkId (rankings-reports.api.test)',
  '/api/v1/rankings/reports/:id/attachment/preview': 'the same Excel as /reports/:id/attachment shown as a table (report-files.api.test)',
  '/api/v1/rankings/reports/:id/files/:fileId': 'a file the team added to the report email; same scope as /rankings/reports/:id (report-files.api.test)',
  '/api/v1/rankings/reports/:id/files/:fileId/preview': 'an added Excel shown as a table; same scope as /rankings/reports/:id (report-files.api.test)',
  '/api/v1/admin/import/:id': 'Admin-only import job (in memory, made by POST /admin/import); counts and step messages; roles in import.api.test',
  '/api/v1/content/export': 'Excel download; built from the same presented rows as /content (content.api.test)',
  '/api/v1/team-dashboard/export': 'Excel download; same people and data as /team-dashboard (team-dash.api.test)',
  '/api/v1/attachments/:id': 'file download; access checked per task or project (tasks.api.test)',
  '/api/v1/chat/attachments/:id': 'file download; channel members only (collab.api.test)',
  '/api/v1/social/files/:fileId': 'file download; scoped to clients the viewer sees (design-tracker.api.test)',
  '/api/v1/inbox/messages/:id/attachments/:index': 'file download; access checked per message (inbox.api.test)',
  '/api/v1/webhooks/whatsapp': "Meta's subscription check; echoes the challenge only",
  '/api/v1/mailboxes/connect': 'redirect to Google consent',
  '/api/v1/mailboxes/oauth/callback': 'redirect after Google consent',
};

/** Websocket events the socket crawl (sockets.test.ts) triggers and checks; must match SOCKET_EVENTS. */
export const MASKING_SOCKET_EVENTS: string[] = ['notification.new', 'chat.message_new', 'inbox.message_new', 'pods.changed'];

/** A draft for the demo run, so the crawler sees the recipients list. */
async function demoReport(c: TestContext): Promise<string> {
  const check = await c.prisma.rankingCheck.findFirstOrThrow({ where: { externalId: 'fake-demo-2' } });
  const user = await c.prisma.user.findFirstOrThrow({ where: { roles: { has: 'ADMIN' } } });
  const contacts = await c.prisma.contact.findMany({ where: { clientId: check.clientId }, select: { id: true } });
  const report = await c.prisma.rankingReport.upsert({
    where: { checkId: check.id },
    update: {},
    create: { checkId: check.id, subject: 'Demo Co Keyword Ranking Report', body: 'Dear Client', contactIds: contacts.map((x) => x.id), ccContactIds: [], periodStart: check.checkedOn, periodEnd: check.checkedOn, createdById: user.id },
  });
  return report.id;
}

/** A Monday far ahead with Pod 1 booked for an interview with the invented candidate, so the crawl sees a candidate name. */
const POD_DEMO_DAY = '2030-01-07';
async function demoPodDay(c: TestContext): Promise<string> {
  const candidateId = await demoCandidate(c);
  const hr = await c.userId('hr@dev.local');
  const opening = await c.prisma.recruitOpening.upsert({
    where: { title_departmentId: { title: 'Masking demo opening', departmentId: 'rd_web' } },
    update: {},
    create: { title: 'Masking demo opening', departmentId: 'rd_web' },
  });
  const application = await c.prisma.jobApplication.upsert({
    where: { candidateId_openingId: { candidateId, openingId: opening.id } },
    update: {},
    create: { candidateId, openingId: opening.id, sourceId: 'rs_naukri', receivedOn: new Date('2029-12-01T00:00:00Z'), createdById: hr },
  });
  const startsAt = new Date(`${POD_DEMO_DAY}T10:00:00+05:30`);
  const endsAt = new Date(`${POD_DEMO_DAY}T11:00:00+05:30`);
  const booked = await c.prisma.podBooking.findFirst({ where: { spaceId: 'pod_1', startsAt, cancelledAt: null } });
  if (!booked) {
    const iv = await c.prisma.recruitInterview.create({ data: { applicationId: application.id, round: 'HR', at: startsAt, interviewer: 'Hema HR', mode: 'IN_OFFICE', createdById: hr } });
    await c.prisma.podBooking.create({ data: { spaceId: 'pod_1', startsAt, endsAt, kind: 'INTERVIEW', bookedById: hr, interviewId: iv.id } });
  }
  return POD_DEMO_DAY;
}

/** An invented candidate, so the crawler opens a real profile. */
async function demoCandidate(c: TestContext): Promise<string> {
  const phoneHash = 'masking-demo-candidate';
  const row = await c.prisma.candidate.upsert({
    where: { phoneHash },
    update: {},
    create: { name: 'Demo Candidate', phoneHash, phoneLast4: '0000', keyId: 'test', createdById: await c.userId('hr@dev.local') },
  });
  return row.id;
}
