// Action checks (TechSpec 5.1): which role may do what, and at which scope (5.2).
// Add actions here as each phase introduces routes; never grant from anywhere else.
import { EXTRA_ACCESS, type Department, type Role } from '@opshub/shared';

/**
 * SEO_TEAMS: clients of the viewer's own SEO or Advanced SEO team only. A Team Leader or Member in
 * any other team holds nothing through it (PRD 6.4 ranking dashboard).
 * SALES_TEAM: the Pre-Sales team only. Billing requests they raised themselves, on any active client
 * (PRD 4.4 invoice requests). Quotations and leads by sales level (PRD 4.8): own, team or all.
 * Dropped for a Team Leader or Member in any other team.
 * SOCIAL_TEAM: the Social Media team only. Every client's posts in the Social Media Tracker (PRD 1.5).
 * Dropped for a Team Leader or Member in any other team.
 */
export const SCOPES = ['ALL', 'OWN_CLIENTS', 'OWN_TEAM', 'ASSIGNED', 'BILLING', 'PEOPLE', 'SEO_TEAMS', 'SALES_TEAM', 'SOCIAL_TEAM', 'OPEN_TEAMS'] as const;
export type Scope = (typeof SCOPES)[number];

export const ACTIONS = [
  'user.read',
  'user.manage',
  'team.read',
  'team.manage',
  'audit.read',
  'client.read',
  'client.manage',
  'credential.read',
  'credential.manage',
  'credential.reveal',
  'project.read',
  'project.manage',
  // Move a client's card between board stages (PRD 1.1, 31 Dec 2026). Stopping still needs project.manage.
  'project.move',
  // Department boards (PRD 1.1). Separate from project.read so Accounts, who reads projects only for
  // billing, does not get the delivery boards (decided by Vedika on 22 Dec 2026).
  'board.read',
  'task.read',
  'task.create',
  'task.update',
  // Loop parity (PRD 1.5 team queue): give a task to anyone or a team; take one from your team's queue.
  'task.assign',
  'task.claim',
  // Daily Log and MIS (PRD 1.5 daily log): everyone logs their own work; MIS of others is limited.
  'worklog.write',
  'mis.read',
  'pipeline.read',
  'pipeline.manage',
  'leave.read',
  'leave.manage',
  // Leave requests (22 Dec 2026): everyone asks for their own; TL approves own team, then HR.
  'leave.request',
  'leave.approve',
  'holiday.manage',
  'capacity.read',
  'planner.read',
  'planner.manage',
  'inbox.read',
  'inbox.triage',
  'inbox.link',
  'inbox.send',
  'inbox.import',
  // WhatsApp with clients (PRD 2.6, 31 Dec 2026): not for SEO, Advanced SEO and Web, who use email only.
  'inbox.whatsapp',
  'mailbox.manage',
  'billing.read',
  'billing.create',
  'billing.update',
  'renewal.read',
  'dashboard.admin',
  'dashboard.pm',
  'dashboard.tl',
  'dashboard.accounts',
  'dashboard.hr',
  // Ranking dashboard (PRD 6.4): Admin, PMs and the SEO and Advanced SEO teams only.
  'rankings.read',
  // Ranking reports (PRD 6.4 Reports): write and send the client email for a run. Sending also
  // follows the inbox send rules (a Team Member only where the PM turned client email on).
  'rankings.report',
  // Run slots (PRD 6.4): book and remove a team's time for ranking runs.
  'rankings.book',
  // Client management (PRD 6.4): pause tracking and set each client's report defaults.
  'rankings.manage',
  // New run (PRD 6.4): upload a keyword file and check its Google ranks; Start all for a run slot.
  'rankings.run',
  // Rankings Status (PRD 6.4): the rank source, SERP Console mode, the run queue and failures. Admin only.
  'rankings.status',
  // Content Tracker (PRD 1.5, from Loop): monthly blog and page requests from SEO and Advanced SEO to the
  // Content team. SEO teams by role; anyone else only when Admin gives it to them (EXTRA_ACCESS).
  'content.tracker',
  /** One-time import of Loop's Content Tracker Excel (Admin only, via ALL). */
  'content.import',
  /** Admin > Import: staff list, ClickUp export and Loop files on one screen (Admin only, via ALL). */
  'data.import',
  /** Admin > Duplicates: merge two records of one client (Admin only, via ALL). */
  'client.merge',
  // Social Media Tracker (PRD 1.5): posts through plan, client approval, design, review and posting.
  // Admin, PMs on their own clients, the Social Media team, and people Admin gives it to (EXTRA_ACCESS).
  'social.tracker',
  // NDA requests (added 21 Dec 2026): the client's PM or Admin asks; whoever Admin ticks "Makes NDAs"
  // (EXTRA_ACCESS) uploads the PDF. nda.read lists them: Admin, PMs on their clients, NDA makers.
  'nda.read',
  'nda.request',
  'nda.make',
  // Quotations (PRD 4.6, 22 Dec 2026): Admin, PMs on their own clients and the Pre-Sales team make and
  // send them. quote.prices edits the price list (Admin only). quote.followup is the 3-day no-reply
  // reminder, given by Admin as Extra access ("Gets quotation reminders"); it also lists every quotation.
  'quote.read',
  'quote.create',
  'quote.prices',
  'quote.followup',
  // Add-on requests (PRD 4.7, 28 Dec 2026): anyone on a project asks for more than the package gives;
  // addon.handle (Admin, and whoever has "Gets quotation reminders") lists them and declines or quotes them.
  'addon.request',
  'addon.handle',
  // Sales incentives (PRD 4.10, 29 Dec 2026): Admin sets the % per service (incentive.manage); Accounts
  // sees everyone's and marks them paid out; the Pre-Sales team sees only their own.
  'incentive.read',
  'incentive.manage',
  'incentive.pay',
  // Accounts module (PRD 4.11, 29 Dec 2026): client payments, outstanding, expenses and bank debits.
  'accounts.manage',
  // HR Recruitment (PRD 8, 22 Dec 2026): candidates, calls, interviews and MIS. HR and Admin only.
  'recruit.read',
  'recruit.manage',
  // Pods (PRD 9, 29 Dec 2026): every signed-in person sees the office spaces and books a free time;
  // pods.book ASSIGNED changes or cancels only their own bookings, ALL (Admin) any. pods.manage
  // (Admin) renames, adds or switches off a space.
  'pods.read',
  'pods.book',
  'pods.manage',
] as const;
export type Action = (typeof ACTIONS)[number];

type Grants = Partial<Record<Action, Scope | readonly Scope[]>>;

/** Actions an extra access also grants, so the person can see what they work on. */
const EXTRA_IMPLIES: Partial<Record<string, Action[]>> = { 'nda.make': ['nda.read'], 'quote.followup': ['quote.read', 'addon.handle'] };

/** PRD access matrix, translated into action -> scope per role. */
export const ROLE_GRANTS: Record<Role, Grants> = {
  ADMIN: Object.fromEntries(ACTIONS.filter((a) => a !== 'mis.read').map((a) => [a, 'ALL'])) as Grants,
  PM: {
    'pods.read': 'ALL',
    'pods.book': 'ASSIGNED',
    'user.read': 'ALL',
    'team.read': 'ALL',
    // NDA requests on their own clients.
    'nda.read': 'OWN_CLIENTS',
    'nda.request': 'OWN_CLIENTS',
    // PMs may open any client; unmasked fields only on their own (fields.ts, PM_OWN vs PM_OTHER).
    'client.read': 'ALL',
    'client.manage': 'OWN_CLIENTS',
    'credential.read': 'OWN_CLIENTS',
    'credential.manage': 'OWN_CLIENTS',
    'credential.reveal': 'OWN_CLIENTS',
    'project.read': 'ALL',
    // Add-on requests on their own clients' projects (PRD 4.7).
    'addon.request': 'OWN_CLIENTS',
    'board.read': 'ALL',
    'project.manage': 'OWN_CLIENTS',
    'project.move': 'OWN_CLIENTS',
    // "Create and assign tasks: any team".
    'task.read': 'ALL',
    'task.create': 'ALL',
    'task.update': 'ALL',
    'task.assign': 'ALL',
    'pipeline.read': 'ALL',
    // "Leave records: view availability"; "Capacity view: all"; "Set priority and weekly plan: yes".
    'leave.read': 'ALL',
    'leave.request': 'ASSIGNED',
    'capacity.read': 'ALL',
    'planner.read': 'ALL',
    'planner.manage': 'ALL',
    // Inbox: every client's threads, unmasked only on their own clients (fields.ts).
    'inbox.read': 'ALL',
    'inbox.triage': 'ALL',
    'inbox.link': 'ALL',
    'inbox.send': 'ALL',
    'inbox.import': 'ALL',
    'inbox.whatsapp': 'ALL',
    // "Billing requests: create" on their own clients; amounts are PM_OWN only (fields.ts).
    'billing.read': 'OWN_CLIENTS',
    'billing.create': 'OWN_CLIENTS',
    'billing.update': 'OWN_CLIENTS',
    'renewal.read': 'OWN_CLIENTS',
    // Quotations for their own clients and leads (PRD 4.6).
    'quote.read': 'OWN_CLIENTS',
    'quote.create': 'OWN_CLIENTS',
    // Social Media Tracker (PRD 1.5): their own clients' posts, to chase client approvals.
    'social.tracker': 'OWN_CLIENTS',
    // Dashboards (PRD 6.2): one per role, each built from that role's own scope.
    'dashboard.pm': 'OWN_CLIENTS',
    'worklog.write': 'ASSIGNED',
    // Every SEO and Advanced SEO client, not only their own (decided by Vedika, 15 Dec 2026).
    'rankings.read': 'ALL',
    'rankings.report': 'ALL',
    'rankings.book': 'ALL',
    'rankings.manage': 'ALL',
    'rankings.run': 'ALL',
  },
  TEAM_LEADER: {
    'pods.read': 'ALL',
    'pods.book': 'ASSIGNED',
    'user.read': 'ALL',
    'team.read': 'ALL',
    'client.read': 'OWN_TEAM',
    // Credentials only through a per-task grant from the PM.
    'credential.read': 'ASSIGNED',
    'credential.reveal': 'ASSIGNED',
    'project.read': 'OWN_TEAM',
    'addon.request': 'OWN_TEAM',
    'board.read': 'OWN_TEAM',
    'project.move': 'OPEN_TEAMS',
    'task.read': 'OWN_TEAM',
    'task.create': 'OWN_TEAM',
    'task.update': 'OWN_TEAM',
    // Anyone may give a task to anyone or to a team queue, as in Loop (PRD 1.5 team queue).
    'task.assign': 'ALL',
    'task.claim': 'OWN_TEAM',
    'pipeline.read': 'ALL',
    'leave.read': 'OWN_TEAM',
    'leave.request': 'ASSIGNED',
    // First step of a request from someone in a team they lead; HR gives the final yes.
    'leave.approve': 'OWN_TEAM',
    'capacity.read': 'OWN_TEAM',
    'planner.read': 'OWN_TEAM',
    'planner.manage': 'OWN_TEAM',
    // "Linked projects, masked"; sends from shared mailboxes only (enforced in the send service).
    'inbox.read': 'OWN_TEAM',
    'inbox.triage': 'OWN_TEAM',
    'inbox.send': 'OWN_TEAM',
    'inbox.import': 'OWN_TEAM',
    'inbox.whatsapp': 'OWN_TEAM',
    'dashboard.tl': 'OWN_TEAM',
    'worklog.write': 'ASSIGNED',
    // Team MIS for their own team (Loop gives it to the Ops Manager; Admin has it for everyone).
    'mis.read': 'OWN_TEAM',
    'rankings.read': 'SEO_TEAMS',
    'rankings.report': 'SEO_TEAMS',
    'rankings.book': 'SEO_TEAMS',
    'rankings.manage': 'SEO_TEAMS',
    'rankings.run': 'SEO_TEAMS',
    'content.tracker': 'SEO_TEAMS',
    'social.tracker': 'SOCIAL_TEAM',
    // Pre-Sales (the sales team) asks Accounts for invoices and approves them (PRD 4.4).
    'billing.read': 'SALES_TEAM',
    'billing.create': 'SALES_TEAM',
    // The Pre-Sales team makes quotations for leads and clients (PRD 4.6).
    'quote.read': 'SALES_TEAM',
    'quote.create': 'SALES_TEAM',
    // Their own incentives only (PRD 4.10).
    'incentive.read': 'SALES_TEAM',
  },
  TEAM_MEMBER: {
    'pods.read': 'ALL',
    'pods.book': 'ASSIGNED',
    'user.read': 'ALL',
    'team.read': 'ALL',
    // Teams without a Team Leader see every client of their own team (OPEN_TEAMS, 31 Dec 2026).
    'client.read': ['ASSIGNED', 'OPEN_TEAMS'],
    'credential.read': 'ASSIGNED',
    'credential.reveal': 'ASSIGNED',
    'project.read': ['ASSIGNED', 'OPEN_TEAMS'],
    'addon.request': 'ASSIGNED',
    'board.read': ['ASSIGNED', 'OPEN_TEAMS'],
    'project.move': 'OPEN_TEAMS',
    'task.read': 'ASSIGNED',
    // Subtasks of their own tasks only (enforced in the task service).
    'task.create': 'ASSIGNED',
    'task.update': 'ASSIGNED',
    'task.assign': 'ALL',
    'task.claim': 'OWN_TEAM',
    'pipeline.read': 'ALL',
    // Own leave and own load only.
    'leave.read': 'ASSIGNED',
    'leave.request': 'ASSIGNED',
    'capacity.read': 'ASSIGNED',
    // "Linked tasks, masked"; sending only where the PM enabled it per project (PRD OQ10).
    'inbox.read': ['ASSIGNED', 'OPEN_TEAMS'],
    'inbox.send': 'ASSIGNED',
    'inbox.whatsapp': 'ASSIGNED',
    'worklog.write': 'ASSIGNED',
    'rankings.read': 'SEO_TEAMS',
    'rankings.report': 'SEO_TEAMS',
    'rankings.book': 'SEO_TEAMS',
    'rankings.manage': 'SEO_TEAMS',
    'rankings.run': 'SEO_TEAMS',
    'content.tracker': 'SEO_TEAMS',
    'social.tracker': 'SOCIAL_TEAM',
    'billing.read': 'SALES_TEAM',
    'billing.create': 'SALES_TEAM',
    // The Pre-Sales team makes quotations for leads and clients (PRD 4.6).
    'quote.read': 'SALES_TEAM',
    'quote.create': 'SALES_TEAM',
    // Their own incentives only (PRD 4.10).
    'incentive.read': 'SALES_TEAM',
  },
  ACCOUNTS: {
    'pods.read': 'ALL',
    'pods.book': 'ASSIGNED',
    'user.read': 'ALL',
    'team.read': 'ALL',
    'client.read': 'BILLING',
    'project.read': 'BILLING',
    'pipeline.read': 'ALL',
    // Billing threads only, masked; replies from shared mailboxes.
    'inbox.read': 'BILLING',
    'inbox.send': 'BILLING',
    'inbox.whatsapp': 'BILLING',
    // "Billing requests: process"; renewal alerts for every retainer and AMC (PRD 4.3).
    'billing.read': 'BILLING',
    'billing.update': 'BILLING',
    'renewal.read': 'BILLING',
    'incentive.read': 'BILLING',
    'incentive.pay': 'BILLING',
    'accounts.manage': 'BILLING',
    'dashboard.accounts': 'BILLING',
    'worklog.write': 'ASSIGNED',
    // Their own leave and requests only (22 Dec 2026).
    'leave.read': 'ASSIGNED',
    'leave.request': 'ASSIGNED',
  },
  HR: {
    'pods.read': 'ALL',
    'pods.book': 'ASSIGNED',
    'user.read': 'ALL',
    'team.read': 'ALL',
    // Records leave and holidays; sees capacity (hours only, no client data), never the planner.
    'leave.read': 'PEOPLE',
    'leave.manage': 'PEOPLE',
    'leave.request': 'ASSIGNED',
    'leave.approve': 'PEOPLE',
    'holiday.manage': 'PEOPLE',
    'capacity.read': 'PEOPLE',
    'dashboard.hr': 'PEOPLE',
    'recruit.read': 'PEOPLE',
    'recruit.manage': 'PEOPLE',
    'worklog.write': 'ASSIGNED',
  },
};

/** Departments whose teams see the ranking dashboard (PRD 6.4). */
export const SEO_DEPARTMENTS = ['SEO', 'ADVANCED_SEO'] as const satisfies readonly Department[];

/**
 * Teams that work without a Team Leader (PRD access matrix, 31 Dec 2026): everyone in them sees all of
 * their own team's clients, projects and board, and moves the cards. Fields stay masked as for any member.
 */
export const OPEN_TEAM_DEPARTMENTS = ['SEO', 'ADVANCED_SEO', 'WEB_DEV'] as const satisfies readonly Department[];

/** Teams that write to clients by email only, never WhatsApp (PRD 2.6, 31 Dec 2026). */
export const EMAIL_ONLY_DEPARTMENTS = ['SEO', 'ADVANCED_SEO', 'WEB_DEV'] as const satisfies readonly Department[];

/** The viewer's SEO departments among the departments of the teams they lead or belong to. */
export function seoDepartmentsOf(teamDepartments: readonly Department[]): Department[] {
  return SEO_DEPARTMENTS.filter((d) => teamDepartments.includes(d));
}

/**
 * Scopes a user holds for an action: the union across their roles. Empty means denied.
 * Pass the departments of the viewer's teams to drop SEO_TEAMS when none of them is an SEO team;
 * without them SEO_TEAMS is kept and the service narrows it in SQL.
 */
export function scopesFor(roles: readonly Role[], action: Action, teamDepartments?: readonly Department[], extraAccess?: readonly string[]): Scope[] {
  const out = new Set<Scope>();
  for (const role of roles) {
    const scope = ROLE_GRANTS[role]?.[action];
    for (const s of scope ? [scope].flat() : []) out.add(s);
  }
  if (teamDepartments && out.has('SEO_TEAMS') && seoDepartmentsOf(teamDepartments).length === 0) out.delete('SEO_TEAMS');
  if (teamDepartments && out.has('SALES_TEAM') && !teamDepartments.includes('PRE_SALES')) out.delete('SALES_TEAM');
  if (teamDepartments && out.has('SOCIAL_TEAM') && !teamDepartments.includes('SOCIAL_MEDIA')) out.delete('SOCIAL_TEAM');
  if (teamDepartments && out.has('OPEN_TEAMS') && !OPEN_TEAM_DEPARTMENTS.some((d) => teamDepartments.includes(d))) out.delete('OPEN_TEAMS');
  // Someone who also works in another team keeps WhatsApp for that team's clients.
  if (action === 'inbox.whatsapp' && teamDepartments?.length && teamDepartments.every((d) => (EMAIL_ONLY_DEPARTMENTS as readonly Department[]).includes(d))) {
    out.delete('OWN_TEAM');
    out.delete('ASSIGNED');
  }
  // Access Admin gave this one person (only actions listed in EXTRA_ACCESS can be given this way).
  if (extraAccess?.includes(action) && (EXTRA_ACCESS as readonly string[]).includes(action)) out.add('ALL');
  // An extra access can bring the reading it needs (an NDA maker sees the NDA requests).
  if (extraAccess?.some((x) => (EXTRA_ACCESS as readonly string[]).includes(x) && EXTRA_IMPLIES[x]?.includes(action))) out.add('ALL');
  return [...out];
}

export function permissionsFor(roles: readonly Role[], teamDepartments?: readonly Department[], extraAccess?: readonly string[]): Action[] {
  return ACTIONS.filter((a) => scopesFor(roles, a, teamDepartments, extraAccess).length > 0);
}
