// ClickUp import, write mode (TechSpec 7.4). Turns the dry-run plan into clients, projects and
// tasks. Re-runnable: every source record is linked through ImportLink, so a second run creates
// nothing twice; it only fills due dates, priorities and assignees still blank (clickup-fill.ts). Contact details and logins found in task text go to the encrypted vault and the
// task text keeps only the masked placeholders.
import { randomUUID } from 'node:crypto';
import type { Department, Priority, Prisma, PrismaClient, StatusType, TaskType } from '@opshub/db';
import { PROJECT_TYPE_BY_DEPARTMENT } from '@opshub/db';
import { findSensitive, maskBody } from '@opshub/policy';
import { MARKET_CALLING_CODES } from '@opshub/shared';
import type { CryptoService } from '../crypto/crypto.service';
import { applyFill, isStaleDue, planFill } from './clickup-fill';

export const SOURCE = 'clickup';

export interface SourceClient {
  key: string;
  kind: 'domain' | 'name';
  /** First task name seen for the client; the company name for name-only clients. */
  name: string;
}

export interface SourceProject {
  taskId: string;
  department: Department;
  stage: string | null;
  statusType: StatusType | null;
  clientKey: string;
  taskType: TaskType;
}

export interface SourceTask {
  id: string;
  name: string;
  text: string;
  createdAt: Date | null;
  assignees: string[];
  parentId: string | null;
  statusType: StatusType;
  /** Due day, as midnight UTC like every Ops Hub due date. */
  dueDate?: Date | null;
  /** Null when ClickUp had none. */
  priority?: Priority | null;
}

export interface ImportSource {
  clients: SourceClient[];
  projects: SourceProject[];
  tasks: SourceTask[];
}

export interface WriteOptions {
  /** Admin running the import (audit log, comments). */
  actorId: string;
  /** PM given to every imported client and project until Admin reassigns them. */
  pmId: string;
  /** Email domains of SySpree staff: their addresses are not client contacts. */
  staffDomains: string[];
  /** Staging rehearsal: invented names, no task text, no contacts or logins. */
  scramble: boolean;
  log?: (line: string) => void;
}

export interface WriteStats {
  clients: { created: number; existing: number };
  projects: { created: number; existing: number };
  tasks: { created: number; existing: number };
  contacts: { created: number; existing: number; skippedStaff: number };
  credentials: { created: number; existing: number };
  unmatchedAssignees: Map<string, number>;
  missingStage: number;
  /** Filled on tasks imported before; `moved` counts Advanced SEO projects put on their own board. */
  filled: { dueDates: number; priorities: number; assignees: number; moved: number };
}

const TLD_MARKET: Array<[RegExp, string]> = [
  [/\.(com\.)?au$/, 'AU'],
  [/\.(co\.)?nz$/, 'NZ'],
  [/\.(co\.)?uk$/, 'UK'],
  [/\.ae$/, 'AE'],
  [/\.(com\.)?sa$/, 'SA'],
  [/\.ca$/, 'CA'],
  [/\.(co\.|org\.|net\.)?in$/, 'IN'],
  [/\.us$/, 'US'],
];

/** Market from the client's website; India (SySpree's home market) when the domain does not say. */
export function marketFor(client: SourceClient): string {
  if (client.kind !== 'domain') return 'IN';
  return TLD_MARKET.find(([re]) => re.test(client.key))?.[1] ?? 'IN';
}

const lower = (s: string) => s.trim().toLowerCase();

/** Who a ClickUp assignee is in Ops Hub: by name, email or a first name only one active person has. */
export function assigneeFinder(users: Array<{ id: string; name: string; email: string; active: boolean }>, unmatched = new Map<string, number>()) {
  const byName = new Map<string, string | null>();
  for (const u of users) {
    if (!u.active) continue;
    for (const k of [lower(u.name), lower(u.email), lower(u.name.split(/\s+/)[0] ?? '')]) {
      if (!k) continue;
      // A first name two people share matches nobody.
      byName.set(k, byName.has(k) && byName.get(k) !== u.id ? null : u.id);
    }
  }
  return (names: string[]): string | null => {
    for (const n of names) {
      const id = byName.get(lower(n)) ?? byName.get(lower(n.split(/\s+/)[0] ?? ''));
      if (id) return id;
    }
    for (const n of names) unmatched.set(n, (unmatched.get(n) ?? 0) + 1);
    return null;
  };
}

export async function writeImport(prisma: PrismaClient, crypto: CryptoService, source: ImportSource, opts: WriteOptions): Promise<WriteStats> {
  const log = opts.log ?? (() => undefined);
  const stats: WriteStats = {
    clients: { created: 0, existing: 0 },
    projects: { created: 0, existing: 0 },
    tasks: { created: 0, existing: 0 },
    contacts: { created: 0, existing: 0, skippedStaff: 0 },
    credentials: { created: 0, existing: 0 },
    unmatchedAssignees: new Map(),
    missingStage: 0,
    filled: { dueDates: 0, priorities: 0, assignees: 0, moved: 0 },
  };

  // Lookups loaded once.
  const linkRows = await prisma.importLink.findMany({ where: { source: SOURCE } });
  const links = new Map(linkRows.map((l) => [l.externalId, l.entityId]));
  const pipelines = await prisma.pipeline.findMany({ where: { active: true }, orderBy: { version: 'desc' }, include: { stages: { orderBy: { order: 'asc' } } } });
  const pipelineFor = new Map<Department, (typeof pipelines)[number]>();
  for (const p of pipelines) if (!pipelineFor.has(p.department)) pipelineFor.set(p.department, p);
  const teams = await prisma.team.findMany({ orderBy: { name: 'asc' } });
  const users = await prisma.user.findMany({ select: { id: true, name: true, email: true, active: true } });
  const staffEmails = new Set(users.map((u) => lower(u.email)));
  const staffDomains = new Set(opts.staffDomains.map(lower));
  const assigneeFor = assigneeFinder(users, stats.unmatchedAssignees);
  // Tasks a finished run already read for contacts: one deleted in Ops Hub since then stays deleted.
  const lastRun = await prisma.auditLog.findFirst({ where: { action: 'IMPORT', entity: 'Import', entityId: SOURCE }, orderBy: { at: 'desc' }, select: { at: true } });
  const contactsRead = new Set(lastRun ? linkRows.filter((l) => l.createdAt <= lastRun.at).map((l) => l.externalId) : []);
  // Planned before anything new is created, so only earlier imports are filled.
  const fill = await planFill(prisma, source, links, assigneeFor);

  const link = async (tx: Prisma.TransactionClient, externalId: string, entity: string, entityId: string) => {
    await tx.importLink.create({ data: { source: SOURCE, externalId, entity, entityId } });
    links.set(externalId, entityId);
  };

  const tasks = new Map(source.tasks.map((t) => [t.id, t]));
  const subtasksOf = new Map<string, SourceTask[]>();
  for (const t of source.tasks) if (t.parentId) subtasksOf.set(t.parentId, [...(subtasksOf.get(t.parentId) ?? []), t]);
  const projectsOf = new Map<string, SourceProject[]>();
  for (const p of source.projects) projectsOf.set(p.clientKey, [...(projectsOf.get(p.clientKey) ?? []), p]);

  // 1. Clients.
  let n = 0;
  for (const c of source.clients) {
    n++;
    const key = `client:${c.key}`;
    if (links.has(key)) {
      stats.clients.existing++;
      continue;
    }
    const own = projectsOf.get(c.key) ?? [];
    const open = own.some((p) => p.statusType !== 'DONE' && p.statusType !== 'STOPPED');
    const prospectOnly = own.length > 0 && own.every((p) => p.department === 'PRE_SALES');
    const fake = `client-${String(n).padStart(4, '0')}.example.com`;
    await prisma.$transaction(async (tx) => {
      const client = await tx.client.create({
        data: {
          companyName: opts.scramble ? `Demo Client ${n}` : c.kind === 'domain' ? c.key : c.name,
          website: opts.scramble ? fake : c.kind === 'domain' ? c.key : null,
          market: opts.scramble ? 'IN' : marketFor(c),
          status: open ? 'ACTIVE' : 'PAUSED',
          pmId: opts.pmId,
          tags: ['clickup-import', ...(prospectOnly ? ['prospect'] : [])],
          emailDomains: [],
        },
      });
      await link(tx, key, 'Client', client.id);
    });
    stats.clients.created++;
  }
  log(`Clients: ${stats.clients.created} created, ${stats.clients.existing} already imported`);

  // 2. Projects, each with one task carrying the ClickUp task, and its subtasks under it.
  let done = 0;
  for (const p of source.projects) {
    const src = tasks.get(p.taskId);
    const clientId = links.get(`client:${p.clientKey}`);
    if (!src || !clientId) continue;
    const projectKey = `task:${p.taskId}`;
    if (links.has(projectKey)) {
      stats.projects.existing++;
      continue;
    }
    const pipeline = pipelineFor.get(p.department);
    if (!pipeline || pipeline.stages.length === 0) throw new Error(`No active pipeline for ${p.department}; run the base seed first`);
    let stage = pipeline.stages.find((s) => s.name === p.stage);
    if (!stage) {
      stats.missingStage++;
      stage = pipeline.stages[0]!;
    }
    const statusType = p.statusType ?? stage.statusType;
    const created = src.createdAt ?? new Date();
    const closed = statusType === 'DONE' || statusType === 'STOPPED';
    const title = opts.scramble ? `Imported task ${p.taskId}` : src.name;
    const description = opts.scramble ? null : maskBody(src.text).trim() || null;

    await prisma.$transaction(
      async (tx) => {
        const project = await tx.project.create({
          data: {
            clientId,
            department: p.department,
            pipelineId: pipeline.id,
            stageId: stage.id,
            statusType,
            type: PROJECT_TYPE_BY_DEPARTMENT[p.department],
            startDate: created,
            // Retainer cycles stay off until Admin sets the package and cycle day.
            cycleDay: null,
            holdReason: statusType === 'ON_HOLD' ? 'On hold in ClickUp before the import' : null,
            stopReason: statusType === 'STOPPED' ? 'CLIENT_PAUSED' : null,
            stopNote: statusType === 'STOPPED' ? 'Stopped in ClickUp before the import; the reason was not recorded there' : null,
            pmId: opts.pmId,
            teamId: teams.find((t) => t.department === p.department)?.id ?? null,
            stageEnteredAt: created,
            createdAt: created,
          },
        });
        await link(tx, projectKey, 'Project', project.id);
        stats.projects.created++;

        const main = await tx.task.create({
          data: {
            projectId: project.id,
            title,
            type: p.taskType,
            description,
            assigneeId: assigneeFor(src.assignees),
            dueDate: isStaleDue(src.dueDate, !closed) ? null : (src.dueDate ?? null),
            priority: src.priority ?? 'NORMAL',
            teamId: project.teamId,
            statusType,
            source: 'IMPORT',
            createdById: opts.actorId,
            createdAt: created,
            completedAt: closed ? created : null,
          },
        });
        await link(tx, `main:${p.taskId}`, 'Task', main.id);
        stats.tasks.created++;

        let i = 0;
        for (const sub of subtasksOf.get(p.taskId) ?? []) {
          i++;
          const subKey = `task:${sub.id}`;
          if (links.has(subKey)) {
            stats.tasks.existing++;
            continue;
          }
          const subClosed = sub.statusType === 'DONE' || sub.statusType === 'STOPPED';
          const t = await tx.task.create({
            data: {
              projectId: project.id,
              parentTaskId: main.id,
              title: opts.scramble ? `Subtask ${i}` : sub.name,
              type: p.taskType,
              description: opts.scramble ? null : maskBody(sub.text).trim() || null,
              assigneeId: assigneeFor(sub.assignees),
              dueDate: isStaleDue(sub.dueDate, !subClosed) ? null : (sub.dueDate ?? null),
              priority: sub.priority ?? 'NORMAL',
              teamId: project.teamId,
              statusType: sub.statusType,
              source: 'IMPORT',
              createdById: opts.actorId,
              createdAt: sub.createdAt ?? created,
              completedAt: subClosed ? (sub.createdAt ?? created) : null,
            },
          });
          await link(tx, subKey, 'Task', t.id);
          stats.tasks.created++;
        }
      },
      { timeout: 60_000 },
    );
    if (++done % 250 === 0) log(`Projects: ${done} of ${source.projects.length}`);
  }
  log(`Projects: ${stats.projects.created} created, ${stats.projects.existing} already imported`);

  // 3. What earlier imports left blank, and Advanced SEO work on the SEO board.
  stats.filled = await applyFill(prisma, fill, opts.actorId);
  log(`Filled: ${stats.filled.dueDates} due dates, ${stats.filled.priorities} priorities, ${stats.filled.assignees} assignees; ${stats.filled.moved} projects moved to Advanced SEO`);

  // 4. Contacts and logins found in task text (the text itself now holds only placeholders).
  if (!opts.scramble) {
    for (const [clientKey, projects] of projectsOf) {
      const clientId = links.get(`client:${clientKey}`);
      if (!clientId) continue;
      const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { market: true } });
      const sources = projects.flatMap((p) => [tasks.get(p.taskId), ...(subtasksOf.get(p.taskId) ?? [])]).filter((t): t is SourceTask => !!t);
      for (const t of sources) {
        const read = contactsRead.has(t.parentId ? `task:${t.id}` : `main:${t.id}`);
        const found = findSensitive(t.text);
        for (const f of found) {
          if (read || f.kind === 'credential') continue;
          const email = f.kind === 'email' ? f.value.trim() : null;
          if (email && (staffEmails.has(lower(email)) || staffDomains.has(lower(email.split('@')[1] ?? '')))) {
            stats.contacts.skippedStaff++;
            continue;
          }
          const hash = email ? crypto.hash('email', email) : crypto.hash('phone', f.value, MARKET_CALLING_CODES[client.market]);
          const existing = await prisma.contact.findFirst({ where: email ? { emailHash: hash } : { phoneHash: hash }, select: { id: true } });
          if (existing) {
            stats.contacts.existing++;
            continue;
          }
          const id = randomUUID();
          const seal = async (v: string) => (await crypto.encrypt(v, 'pii', `contact:${id}`)).ciphertext;
          await prisma.contact.create({
            data: {
              id,
              clientId,
              role: 'MARKETING',
              label: 'Contact from ClickUp (check role)',
              nameEnc: await seal(email ? email.split('@')[0]! : 'Phone contact'),
              emailEnc: email ? await seal(email) : null,
              phoneEnc: email ? null : await seal(f.value),
              emailHash: email ? hash : null,
              phoneHash: email ? null : hash,
              keyId: crypto.keyIdFor('pii'),
            },
          });
          stats.contacts.created++;
        }

        const logins = found.filter((f) => f.kind === 'credential').map((f) => f.value);
        if (logins.length === 0) continue;
        const credKey = `cred:${t.id}`;
        if (links.has(credKey)) {
          stats.credentials.existing++;
          continue;
        }
        const id = randomUUID();
        const sealed = await crypto.encrypt(JSON.stringify({ username: '', password: '', notes: logins.join('\n') }), 'vault', `credential:${id}`);
        await prisma.$transaction(async (tx) => {
          await tx.credential.create({
            data: { id, clientId, system: 'WEBSITE_ADMIN', label: 'Login noted in ClickUp (check and tidy)', secretEnc: sealed.ciphertext, keyId: sealed.keyId },
          });
          await link(tx, credKey, 'Credential', id);
        });
        stats.credentials.created++;
      }
    }
    log(`Contacts: ${stats.contacts.created} created, ${stats.contacts.existing} already there, ${stats.contacts.skippedStaff} staff addresses skipped`);
    log(`Logins: ${stats.credentials.created} stored in the vault, ${stats.credentials.existing} already imported`);
  }

  await prisma.auditLog.create({
    data: {
      actorId: opts.actorId,
      action: 'IMPORT',
      entity: 'Import',
      entityId: SOURCE,
      meta: {
        scramble: opts.scramble,
        clients: stats.clients.created,
        projects: stats.projects.created,
        tasks: stats.tasks.created,
        contacts: stats.contacts.created,
        credentials: stats.credentials.created,
        ...stats.filled,
      },
    },
  });
  return stats;
}
