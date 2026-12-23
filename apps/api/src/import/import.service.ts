// Admin > Import (PRD 1.5 / TechSpec 7.4): every one-time move on one screen. Files are recognised by
// themselves and run in order: staff list, then the ClickUp export (clients, projects, tasks), then
// Loop's Content Tracker months. Preview saves nothing. Import runs in the background; the page
// polls the job. Each step is safe to run again (users by email, ClickUp by task id, content by count).
import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { buildPlan, importRecords, loadMapping, MAPPING_PATH, parseCsv, tasksFromExport, type Mapping } from '@opshub/clickup-import';
import { present } from '@opshub/policy';
import {
  IMPORT_KINDS,
  type ClickUpImportChanges,
  type ClickUpImportSummary,
  type ImportFileView,
  type ImportJobView,
  type ImportKind,
  type ImportRunInput,
  type StaffImportRow,
  dayDate,
  todayIn,
} from '@opshub/shared';
import ExcelJS from 'exceljs';
import type { PrismaClient } from '@opshub/db';
import { ENV, type Env } from '../config/env';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { ContentService } from '../content/content.service';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import type { IncomingFile } from '../projects/projects.service';
import { UsersService } from '../users/users.service';
import { planFill } from './clickup-fill';
import { assigneeFinder, SOURCE, writeImport } from './clickup-writer';
import { ImportJobDto, ImportPreviewDto } from './import.dtos';
import { findStaffHeader, guessEmail, readStaffSheet } from './staff-sheet';

const LOOP_SHEET = /clients\s*-\s*(adv(anced)? )?seo|^web pages/i;
const ORDER = new Map(IMPORT_KINDS.map((k, i) => [k, i]));
const KEEP_JOBS = 20;

interface Detected {
  file: IncomingFile;
  kind: ImportKind | null;
  error: string | null;
  workbook?: ExcelJS.Workbook;
}

@Injectable()
export class ImportService {
  private readonly jobs = new Map<string, ImportJobView>();
  private mapping: Mapping | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly content: ContentService,
    private readonly crypto: CryptoService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** The ClickUp write runs only on the live site (AGENTS.md: never against local or staging). */
  private get canWriteClickUp() {
    return this.env.APP_ENV === 'production';
  }

  private get staffDomain() {
    return this.env.GOOGLE_ALLOWED_DOMAINS[0] ?? 'syspreedigital.com';
  }

  private loadMapping() {
    this.mapping ??= loadMapping(MAPPING_PATH);
    return this.mapping;
  }

  private async detect(file: IncomingFile): Promise<Detected> {
    const name = file.originalname ?? 'file';
    if (/\.csv$/i.test(name)) return { file, kind: 'CLICKUP', error: null };
    if (!/\.xlsx$/i.test(name)) return { file, kind: null, error: 'Not a file this import reads. Use the ClickUp export (.csv) or an Excel (.xlsx).' };
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(file.buffer as unknown as ArrayBuffer);
    } catch {
      return { file, kind: null, error: 'This file could not be opened as an Excel (.xlsx) file.' };
    }
    if (workbook.worksheets.some((ws) => LOOP_SHEET.test(ws.name.trim()))) return { file, kind: 'CONTENT', error: null, workbook };
    if (workbook.worksheets.some((ws) => findStaffHeader(ws))) return { file, kind: 'STAFF', error: null, workbook };
    return { file, kind: null, error: 'Not recognised: not a Loop Content Tracker file, and no Name and Position columns for a staff list.' };
  }

  private async detectAll(files: IncomingFile[]) {
    if (!files.length) throw Errors.validation('files: attach at least one file');
    const all = await Promise.all(files.map((f) => this.detect(f)));
    return all.sort((a, b) => (a.kind ? ORDER.get(a.kind)! : 99) - (b.kind ? ORDER.get(b.kind)! : 99));
  }

  private async staffRows(d: Detected, alsoComing: Set<string>): Promise<StaffImportRow[]> {
    const ws = d.workbook!.worksheets.find((w) => findStaffHeader(w))!;
    const sheet = readStaffSheet(ws);
    const [users, teams] = await Promise.all([
      this.prisma.user.findMany({ select: { name: true, email: true } }),
      this.prisma.team.findMany({ select: { id: true, department: true }, orderBy: { name: 'asc' } }),
    ]);
    const taken = new Set(users.map((u) => u.email.toLowerCase()));
    const names = new Set(users.map((u) => u.name.trim().toLowerCase()));
    const teamOf = new Map<string, string>();
    for (const t of teams) if (!teamOf.has(t.department)) teamOf.set(t.department, t.id);
    return sheet.map((s) => {
      const exists = names.has(s.name.toLowerCase()) || (s.email !== null && taken.has(s.email));
      const email = s.email ?? guessEmail(s.name, this.staffDomain, new Set([...taken, ...alsoComing]));
      alsoComing.add(email);
      const checks = [s.email ? null : 'email filled in', s.guessed ? 'team or role guessed' : null].filter(Boolean);
      return {
        line: s.line,
        name: s.name,
        position: s.position,
        email,
        role: s.role,
        teamId: s.department ? (teamOf.get(s.department) ?? null) : null,
        status: exists ? 'EXISTS' : 'NEW',
        check: exists || !checks.length ? null : checks.join(', '),
      };
    });
  }

  private readClickUp(d: Detected) {
    const mapping = this.loadMapping();
    let read;
    try {
      read = tasksFromExport(parseCsv(d.file.buffer.toString('utf8')), mapping);
    } catch (e) {
      throw Errors.validation(`${d.file.originalname}: ${e instanceof Error ? e.message : 'could not read the ClickUp export'}`);
    }
    const plan = buildPlan(mapping, read.tasksByList);
    return { plan, records: importRecords(mapping, read.tasksByList, plan) };
  }

  private async clickUpSummary(d: Detected, staffComing: string[]): Promise<ClickUpImportSummary> {
    const { plan, records } = this.readClickUp(d);
    const users = await this.prisma.user.findMany({ where: { active: true }, select: { name: true, email: true } });
    const keys = new Map<string, number>();
    const add = (k: string) => k && keys.set(k, (keys.get(k) ?? 0) + 1);
    for (const n of [...users.map((u) => u.name), ...staffComing]) {
      add(n.toLowerCase());
      add((n.split(/\s+/)[0] ?? '').toLowerCase());
    }
    for (const u of users) add(u.email.toLowerCase());
    const known = (a: string) => keys.has(a.toLowerCase()) || keys.has((a.split(/\s+/)[0] ?? '').toLowerCase());
    const unmatched = new Set<string>();
    for (const t of records.tasks) if (t.assignees.length && !t.assignees.some(known)) t.assignees.forEach((a) => unmatched.add(a));
    return {
      clients: records.clients.length,
      projects: records.projects.length,
      tasks: records.tasks.filter((t) => !t.parentId).length,
      subtasks: plan.subtasks,
      gaps: plan.gaps.length,
      sensitive: plan.extractions.length,
      unmatchedAssignees: [...unmatched].sort(),
      clientNames: records.clients.map((c) => c.name),
      changes: await this.clickUpChanges(records),
      canWrite: this.canWriteClickUp,
    };
  }

  /** Reads only: the same plan the import saves (clickup-fill.ts). */
  private async clickUpChanges(records: ReturnType<typeof importRecords>): Promise<ClickUpImportChanges> {
    const links = new Map((await this.prisma.importLink.findMany({ where: { source: SOURCE } })).map((l) => [l.externalId, l.entityId]));
    const users = await this.prisma.user.findMany({ select: { id: true, name: true, email: true, active: true } });
    const plan = await planFill(this.prisma as unknown as PrismaClient, records, links, assigneeFinder(users));
    const today = dayDate(todayIn('Asia/Kolkata'));
    const due = plan.tasks.filter((t) => t.dueDate);
    const priorities = plan.tasks.filter((t) => t.priority);
    return {
      newClients: records.clients.filter((c) => !links.has(`client:${c.key}`)).length,
      newProjects: records.projects.filter((p) => !links.has(`task:${p.taskId}`)).length,
      newSubtasksLeftOut: records.tasks.filter((t) => t.parentId && links.has(`task:${t.parentId}`) && !links.has(`task:${t.id}`)).length,
      dueDates: due.length,
      dueDatesOpen: due.filter((t) => t.open).length,
      overdue: due.filter((t) => t.open && t.dueDate! < today).length,
      oldDueDates: plan.oldDueDates,
      priorities: priorities.length,
      prioritiesOpen: priorities.filter((t) => t.open).length,
      assignees: plan.tasks.filter((t) => t.assigneeId).length,
      kept: plan.kept,
      moves: plan.moves.map(({ client, stage, open }) => ({ client, stage, open })),
      stays: plan.stays,
    };
  }

  async preview(v: AuthedViewer, files: IncomingFile[]) {
    const detected = await this.detectAll(files);
    const out: ImportFileView[] = [];
    const comingEmails = new Set<string>();
    const staffNames: string[] = [];
    const comingClients: string[] = [];
    for (const d of detected) {
      const view: ImportFileView = { file: d.file.originalname, kind: d.kind, error: d.error, staff: null, clickup: null, content: null };
      try {
        if (d.kind === 'STAFF') {
          view.staff = await this.staffRows(d, comingEmails);
          staffNames.push(...view.staff.filter((s) => s.status === 'NEW').map((s) => s.name));
        } else if (d.kind === 'CLICKUP') {
          view.clickup = await this.clickUpSummary(d, staffNames);
          comingClients.push(...view.clickup.clientNames);
        } else if (d.kind === 'CONTENT') {
          view.content = await this.content.importLoopView(v, { dryRun: true }, d.file, { comingClients });
        }
      } catch (e) {
        view.error = e instanceof Error ? e.message : 'Could not read this file';
      }
      out.push(view);
    }
    const teams = await this.prisma.team.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } });
    return present(ImportPreviewDto, { files: out, teams });
  }

  /** Starts the import in the background and returns the job to poll. */
  async start(v: AuthedViewer, files: IncomingFile[], input: ImportRunInput) {
    const detected = (await this.detectAll(files)).filter((d) => d.kind);
    if (!detected.length) throw Errors.validation('files: none of these files can be imported');
    const job: ImportJobView = {
      id: randomUUID(),
      state: 'RUNNING',
      steps: detected.map((d) => ({ file: d.file.originalname, kind: d.kind!, state: 'WAITING', summary: null, error: null })),
    };
    this.jobs.set(job.id, job);
    while (this.jobs.size > KEEP_JOBS) this.jobs.delete(this.jobs.keys().next().value!);
    void this.run(v, job, detected, input);
    return present(ImportJobDto, job);
  }

  job(id: string) {
    const job = this.jobs.get(id);
    if (!job) throw Errors.notFound('Import');
    return present(ImportJobDto, job);
  }

  private async run(v: AuthedViewer, job: ImportJobView, detected: Detected[], input: ImportRunInput) {
    let staffDone = false;
    for (const [i, d] of detected.entries()) {
      const step = job.steps[i]!;
      step.state = 'RUNNING';
      try {
        if (d.kind === 'STAFF') {
          if (staffDone) step.summary = 'Same staff list as above';
          else step.summary = await this.runStaff(v, input);
          staffDone = true;
        } else if (d.kind === 'CLICKUP') step.summary = await this.runClickUp(v, d);
        else if (d.kind === 'CONTENT') {
          const r = await this.content.importLoopView(v, { dryRun: false }, d.file);
          step.summary = `${r.month}: ${r.created} rows added${r.skipped ? `, ${r.skipped} already there` : ''}${r.newClients.length ? `, ${r.newClients.length} new clients` : ''}${r.unmatchedClients.length ? `, ${r.unmatchedClients.length} clients not found` : ''}`;
        }
        step.state = 'DONE';
      } catch (e) {
        step.state = 'FAILED';
        step.error = e instanceof Error ? e.message : 'Failed';
      }
    }
    job.state = job.steps.some((s) => s.state === 'FAILED') ? 'FAILED' : 'DONE';
  }

  private async runStaff(v: AuthedViewer, input: ImportRunInput) {
    let created = 0;
    let existing = 0;
    const failed: string[] = [];
    for (const row of input.staff) {
      if (await this.prisma.user.findUnique({ where: { email: row.email }, select: { id: true } })) {
        existing++;
        continue;
      }
      try {
        await this.users.create(v, { email: row.email, name: row.name, roles: [row.role], teamId: row.teamId });
        created++;
      } catch (e) {
        failed.push(`${row.name} (${e instanceof Error ? e.message : 'failed'})`);
      }
    }
    if (failed.length) throw new Error(`${created} added; not added: ${failed.join('; ')}`);
    return `${created} ${created === 1 ? 'person' : 'people'} added${existing ? `, ${existing} already there` : ''}`;
  }

  private async runClickUp(v: AuthedViewer, d: Detected) {
    if (!this.canWriteClickUp) throw new Error('The ClickUp import saves only on the live site. The preview works everywhere.');
    const { plan, records } = this.readClickUp(d);
    if (plan.gaps.length) throw new Error(`mapping.yaml does not cover ${plan.gaps.length} ClickUp list and status pairs. Ask the developer to add them, then import again.`);
    const stats = await writeImport(this.prisma as unknown as PrismaClient, this.crypto, records, {
      actorId: v.userId,
      pmId: v.userId,
      staffDomains: this.env.GOOGLE_ALLOWED_DOMAINS,
      scramble: false,
    });
    const unmatched = stats.unmatchedAssignees.size;
    return `${stats.clients.created} clients, ${stats.projects.created} projects, ${stats.tasks.created} tasks added${stats.tasks.existing ? ` (${stats.tasks.existing} already there)` : ''}${unmatched ? `; ${unmatched} assignees not found, their tasks are unassigned` : ''}; filled ${stats.filled.dueDates} due dates, ${stats.filled.priorities} priorities and ${stats.filled.assignees} assignees; ${stats.filled.moved} projects moved to the Advanced SEO board`;
  }
}
