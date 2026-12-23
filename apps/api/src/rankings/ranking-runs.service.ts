// New run (PRD 6.4, like SERP Console's): the team uploads its keyword Excel for a client and the
// worker's rankings.run job checks each keyword with Serper, one run at a time in upload order.
// A finished run becomes a RankingCheck, so it shows on Overview, Runs, Reports and Clients.
// "Start all" on a run slot queues each of the slot's clients again with its last keyword list.
import { Inject, Injectable } from '@nestjs/common';
import { slotClientWhere, type RankingRun } from '@opshub/db';
import { KeywordExcelError, rankProviderOf, readKeywordExcel } from '@opshub/integrations';
import { present, type Scope } from '@opshub/policy';
import type { CreateRankingRunInput, RankingDepartment } from '@opshub/shared';
import { Errors } from '../common/errors';
import { ENV, type Env } from '../config/env';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import type { IncomingFile } from '../projects/projects.service';
import { RankingQueueDetailDto, RankingQueueRowDto, RankingQueueRunDto, RankingRunCreatedDto, RankingSlotStartDto, RankingStatusDto } from './rankings.dtos';
import { RankingsService } from './rankings.service';

const DAY = 86_400_000;
const ACTIVE = ['QUEUED', 'RUNNING'];
const ROW_FIELDS = { rowNumber: true, keyword: true, fullUrl: true, targetUrl: true, concatenate: true, locationName: true, seDomain: true, languageName: true } as const;

@Injectable()
export class RankingRunsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rankings: RankingsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** In production a run without a rank source would sit in line or get invented ranks, so it is refused. */
  private notConnected() {
    return this.env.NODE_ENV === 'production' && rankProviderOf(this.env) === 'fake';
  }

  private assertConnected() {
    if (this.notConnected()) throw Errors.invalidState('Rank checks are not connected yet. Ask the Ops Hub Admin to set up Serper.');
  }

  private async views(runs: Array<RankingRun & { client: { companyName: string } }>) {
    const ids = runs.map((r) => r.id);
    const [counts, users, line] = await Promise.all([
      this.prisma.rankingRunRow.groupBy({ by: ['runId', 'status'], where: { runId: { in: ids } }, _count: { _all: true } }),
      this.prisma.user.findMany({ where: { id: { in: [...new Set(runs.map((r) => r.createdById))] } }, select: { id: true, name: true } }),
      // The whole queue, every team: runs share one line.
      this.prisma.rankingRun.findMany({ where: { status: { in: ACTIVE } }, orderBy: [{ startedAt: { sort: 'asc', nulls: 'last' } }, { queuedAt: 'asc' }], select: { id: true } }),
    ]);
    const count = (id: string, status: string) => counts.find((c) => c.runId === id && c.status === status)?._count._all ?? 0;
    const names = new Map(users.map((u) => [u.id, u.name]));
    const place = new Map(line.map((r, i) => [r.id, i]));
    return runs.map((r) =>
      present(RankingQueueRunDto, {
        id: r.id,
        clientId: r.clientId,
        clientName: r.client.companyName,
        department: r.department,
        sourceFilename: r.sourceFilename,
        status: r.status,
        totalRows: r.totalRows,
        done: count(r.id, 'DONE'),
        failed: count(r.id, 'FAILED'),
        // Runs ahead of this one (0 = being checked now or next).
        inLine: r.status === 'QUEUED' ? (place.get(r.id) ?? null) : null,
        fromSlot: !!r.slotId,
        createdByName: names.get(r.createdById) ?? null,
        queuedAt: r.queuedAt.toISOString(),
        startedAt: r.startedAt?.toISOString() ?? null,
        completedAt: r.completedAt?.toISOString() ?? null,
        checkId: r.checkId,
      }),
    );
  }

  /** The viewer's teams' runs: everything in line, and the last two weeks' finished ones. */
  async list(v: AuthedViewer, scopes: Scope[]) {
    const mine = await this.rankings.departments(v, scopes);
    const runs = await this.prisma.rankingRun.findMany({
      where: { department: { in: mine }, OR: [{ status: { in: ACTIVE } }, { queuedAt: { gte: new Date(Date.now() - 14 * DAY) } }] },
      orderBy: { queuedAt: 'desc' },
      take: 100,
      include: { client: { select: { companyName: true } } },
    });
    return this.views(runs);
  }

  async detail(v: AuthedViewer, scopes: Scope[], id: string) {
    const mine = await this.rankings.departments(v, scopes);
    const run = await this.prisma.rankingRun.findFirst({ where: { id, department: { in: mine } }, include: { client: { select: { companyName: true } } } });
    if (!run) throw Errors.notFound('Ranking run');
    const rows = await this.prisma.rankingRunRow.findMany({ where: { runId: id }, orderBy: { rowNumber: 'asc' } });
    return present(RankingQueueDetailDto, {
      run: (await this.views([run]))[0],
      rows: rows.map((r) =>
        present(RankingQueueRowDto, {
          rowNumber: r.rowNumber,
          keyword: r.keyword,
          locationName: r.locationName,
          status: r.status,
          rank: r.display,
          rankingUrl: r.rankingUrl,
          attempts: r.attempts,
          error: r.status === 'DONE' ? null : r.lastError,
        }),
      ),
    });
  }

  private async assertClient(v: AuthedViewer, scopes: Scope[], department: RankingDepartment, clientId: string) {
    if (!(await this.rankings.departments(v, scopes)).includes(department)) throw Errors.forbidden("You can start runs for your own team's clients only");
    const client = await this.prisma.client.findFirst({ where: { AND: [{ id: clientId }, slotClientWhere(department, [clientId])] }, select: { id: true } });
    if (!client) throw Errors.validation("clientId: pick one of this team's active clients");
  }

  async create(v: AuthedViewer, scopes: Scope[], input: CreateRankingRunInput, file: IncomingFile | undefined) {
    this.assertConnected();
    await this.assertClient(v, scopes, input.department, input.clientId);
    if (!file) throw Errors.validation('file: add the keyword Excel (.xlsx)');
    let parsed: ReturnType<typeof readKeywordExcel>;
    try {
      parsed = readKeywordExcel(new Uint8Array(file.buffer));
    } catch (err) {
      if (err instanceof KeywordExcelError) throw Errors.validation(`file: ${err.message}`);
      throw err;
    }
    if (!parsed.rows.length) throw Errors.validation(parsed.problems.length ? `file: no row can be checked. Row ${parsed.problems[0]!.rowNumber}: ${parsed.problems[0]!.reason}` : 'file: the sheet has no keywords');
    const run = await this.prisma.rankingRun.create({
      data: {
        clientId: input.clientId,
        department: input.department,
        sourceFilename: file.originalname.slice(0, 200),
        totalRows: parsed.rows.length,
        createdById: v.userId,
        rows: { create: parsed.rows },
      },
      include: { client: { select: { companyName: true } } },
    });
    return present(RankingRunCreatedDto, { run: (await this.views([run]))[0], problems: parsed.problems.slice(0, 50) });
  }

  /** Takes a run out of line before it starts. */
  async remove(v: AuthedViewer, scopes: Scope[], id: string) {
    const mine = await this.rankings.departments(v, scopes);
    const gone = await this.prisma.rankingRun.deleteMany({ where: { id, department: { in: mine }, status: 'QUEUED' } });
    if (gone.count) return;
    if (await this.prisma.rankingRun.count({ where: { id, department: { in: mine } } })) throw Errors.conflict('This run has already started');
    throw Errors.notFound('Ranking run');
  }

  /** Start all: queues each of the slot's clients with the keyword list of its last run. */
  async startSlot(v: AuthedViewer, scopes: Scope[], slotId: string) {
    this.assertConnected();
    const mine = await this.rankings.departments(v, scopes);
    const slot = await this.prisma.rankingSlot.findFirst({ where: { id: slotId, department: { in: mine } } });
    if (!slot) throw Errors.notFound('Run slot');
    const department = slot.department as RankingDepartment;
    const clients = await this.prisma.client.findMany({ where: slotClientWhere(department, slot.clientIds), orderBy: { companyName: 'asc' }, select: { id: true, companyName: true } });
    const started: Array<{ clientId: string; clientName: string; runId: string; keywords: number }> = [];
    const skipped: Array<{ clientId: string; clientName: string; reason: string }> = [];
    for (const c of clients) {
      if (await this.prisma.rankingRun.count({ where: { clientId: c.id, department, status: { in: ACTIVE } } })) {
        skipped.push({ clientId: c.id, clientName: c.companyName, reason: 'Already in line' });
        continue;
      }
      const last = await this.prisma.rankingRun.findFirst({
        where: { clientId: c.id, department, status: { not: 'FAILED' } },
        orderBy: { queuedAt: 'desc' },
        include: { rows: { select: ROW_FIELDS, orderBy: { rowNumber: 'asc' } } },
      });
      if (!last?.rows.length) {
        skipped.push({ clientId: c.id, clientName: c.companyName, reason: 'No keyword file yet. Start its first run from New run.' });
        continue;
      }
      const run = await this.prisma.rankingRun.create({
        data: { clientId: c.id, department, sourceFilename: last.sourceFilename, totalRows: last.rows.length, createdById: v.userId, slotId: slot.id, rows: { create: last.rows } },
      });
      started.push({ clientId: c.id, clientName: c.companyName, runId: run.id, keywords: last.rows.length });
    }
    return present(RankingSlotStartDto, { started, skipped });
  }

  /** Rankings Status (Admin only, every team): is the rank source, SERP Console and the run queue working. */
  async status() {
    const now = Date.now();
    const week = new Date(now - 7 * DAY);
    const [sync, serpRuns, queued, running, oldest, done, failedRuns, rows, problems] = await Promise.all([
      this.prisma.rankingCheck.aggregate({ where: { NOT: { externalId: { startsWith: 'ops-run:' } } }, _max: { syncedAt: true } }),
      this.prisma.rankingCheck.count({ where: { NOT: { externalId: { startsWith: 'ops-run:' } } } }),
      this.prisma.rankingRun.count({ where: { status: 'QUEUED' } }),
      this.prisma.rankingRun.count({ where: { status: 'RUNNING' } }),
      this.prisma.rankingRun.findFirst({ where: { status: 'QUEUED' }, orderBy: { queuedAt: 'asc' }, select: { queuedAt: true } }),
      this.prisma.rankingRun.count({ where: { status: 'DONE', completedAt: { gte: week } } }),
      this.prisma.rankingRun.count({ where: { status: 'FAILED', completedAt: { gte: week } } }),
      this.prisma.rankingRunRow.groupBy({ by: ['status'], where: { status: { in: ['DONE', 'FAILED'] }, run: { completedAt: { gte: week } } }, _count: { _all: true } }),
      this.prisma.rankingRun.findMany({
        where: { status: { in: ['DONE', 'FAILED'] }, completedAt: { gte: new Date(now - 14 * DAY) }, rows: { some: { status: 'FAILED' } } },
        orderBy: { completedAt: 'desc' },
        take: 20,
        include: { client: { select: { companyName: true } }, rows: { where: { status: 'FAILED' }, select: { lastError: true }, orderBy: { rowNumber: 'asc' } } },
      }),
    ]);
    const rowCount = (status: string) => rows.find((r) => r.status === status)?._count._all ?? 0;
    return present(RankingStatusDto, {
      rankProvider: rankProviderOf(this.env),
      canRun: !this.notConnected(),
      serpConsoleMode: this.env.SERP_CONSOLE_MODE,
      serpConsoleLastSyncAt: sync._max.syncedAt?.toISOString() ?? null,
      serpConsoleRuns: serpRuns,
      queued,
      running,
      oldestQueuedAt: oldest?.queuedAt.toISOString() ?? null,
      stuck: !!oldest && running === 0 && now - oldest.queuedAt.getTime() > 30 * 60_000,
      week: { runsDone: done, runsFailed: failedRuns, keywordsChecked: rowCount('DONE'), keywordsFailed: rowCount('FAILED') },
      problems: problems.map((r) => ({
        runId: r.id,
        clientName: r.client.companyName,
        department: r.department as RankingDepartment,
        status: r.status as 'DONE' | 'FAILED',
        failed: r.rows.length,
        totalRows: r.totalRows,
        completedAt: r.completedAt?.toISOString() ?? null,
        lastError: r.rows.find((x) => x.lastError)?.lastError ?? null,
      })),
    });
  }
}
