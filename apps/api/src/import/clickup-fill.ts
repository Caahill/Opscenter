// What a second ClickUp import changes on tasks and projects that are already in Ops Hub (TechSpec 7.4).
// One read-only plan, used by the preview (nothing saved) and by the write, so both always agree.
// Ops Hub wins: a value is filled only while it is still blank and nobody has changed it here.
import type { Department, Prisma, PrismaClient, Priority } from '@opshub/db';
import type { ImportSource, SourceTask } from './clickup-writer';

/** Older ClickUp dates on open tasks were never kept up to date (decided by Vedika, 23 Dec 2026). */
const OLDEST_OPEN_DUE = new Date('2026-01-01T00:00:00.000Z');
export const isStaleDue = (due: Date | null | undefined, open: boolean): boolean => open && !!due && due < OLDEST_OPEN_DUE;

export interface TaskFill {
  id: string;
  department: Department;
  open: boolean;
  dueDate?: Date;
  priority?: Priority;
  assigneeId?: string;
}

/** Advanced SEO work the first import put on the SEO board. */
export interface BoardMove {
  projectId: string;
  client: string;
  stage: string;
  pipelineId: string;
  stageId: string;
  teamId: string | null;
  open: boolean;
}

export interface FillPlan {
  tasks: TaskFill[];
  moves: BoardMove[];
  /** Advanced SEO work left on the SEO board, and why. */
  stays: Array<{ client: string; reason: string }>;
  /** Tasks where ClickUp has another value but someone set or cleared it in Ops Hub. */
  kept: number;
  /** Open tasks whose ClickUp due date is too old to be useful: the date stays blank. */
  oldDueDates: number;
}

const FROM: Department = 'SEO';
const TO: Department = 'ADVANCED_SEO';
const CHUNK = 5000;

const chunks = <T>(list: T[]) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));
const keysOf = (json: Prisma.JsonValue | null): string[] => (json && typeof json === 'object' && !Array.isArray(json) ? Object.keys(json) : []);

/** ClickUp task -> Ops Hub task id, for everything imported before this run. */
function importedTasks(source: ImportSource, links: ReadonlyMap<string, string>): Map<string, SourceTask> {
  const out = new Map<string, SourceTask>();
  for (const t of source.tasks) {
    const id = links.get(t.parentId ? `task:${t.id}` : `main:${t.id}`);
    if (id) out.set(id, t);
  }
  return out;
}

export async function planFill(prisma: PrismaClient, source: ImportSource, links: ReadonlyMap<string, string>, assigneeFor: (names: string[]) => string | null): Promise<FillPlan> {
  const imported = importedTasks(source, links);
  const plan: FillPlan = { tasks: [], moves: [], stays: [], kept: 0, oldDueDates: 0 };

  for (const ids of chunks([...imported.keys()])) {
    const [rows, logs] = await Promise.all([
      prisma.task.findMany({ where: { id: { in: ids } }, select: { id: true, dueDate: true, priority: true, assigneeId: true, queuedAt: true, statusType: true, project: { select: { department: true } } } }),
      prisma.activityLog.findMany({ where: { taskId: { in: ids } }, select: { taskId: true, from: true, to: true } }),
    ]);
    const edited = new Map<string, Set<string>>();
    for (const l of logs) {
      const set = edited.get(l.taskId!) ?? new Set<string>();
      for (const k of [...keysOf(l.from), ...keysOf(l.to)]) set.add(k);
      edited.set(l.taskId!, set);
    }
    for (const row of rows) {
      const src = imported.get(row.id)!;
      const touched = edited.get(row.id) ?? new Set<string>();
      const fill: TaskFill = { id: row.id, department: row.project.department, open: row.statusType !== 'DONE' && row.statusType !== 'STOPPED' };
      let kept = false;
      if (src.dueDate) {
        if (row.dueDate === null && !touched.has('dueDate')) {
          if (isStaleDue(src.dueDate, fill.open)) plan.oldDueDates++;
          else fill.dueDate = src.dueDate;
        }
        else if (row.dueDate?.getTime() !== src.dueDate.getTime()) kept = true;
      }
      if (src.priority && src.priority !== row.priority) {
        // NORMAL is what the first import gave every task.
        if (row.priority === 'NORMAL' && !touched.has('priority')) fill.priority = src.priority;
        else kept = true;
      }
      // A task someone unassigned, or put in a team queue, stays that way.
      if (row.assigneeId === null && row.queuedAt === null && !touched.has('assigneeId')) {
        const assigneeId = assigneeFor(src.assignees);
        if (assigneeId) fill.assigneeId = assigneeId;
      }
      if (kept) plan.kept++;
      if (fill.dueDate || fill.priority || fill.assigneeId) plan.tasks.push(fill);
    }
  }

  await planMoves(prisma, source, links, plan);
  return plan;
}

async function planMoves(prisma: PrismaClient, source: ImportSource, links: ReadonlyMap<string, string>, plan: FillPlan) {
  const ids = source.projects.filter((p) => p.department === TO).flatMap((p) => links.get(`task:${p.taskId}`) ?? []);
  if (!ids.length) return;
  const [projects, pipeline, teams] = await Promise.all([
    prisma.project.findMany({
      where: { id: { in: ids }, department: FROM },
      select: { id: true, packageId: true, statusType: true, client: { select: { companyName: true } }, stage: { select: { name: true } }, team: { select: { id: true, department: true } } },
      orderBy: { client: { companyName: 'asc' } },
    }),
    prisma.pipeline.findFirst({ where: { department: TO, active: true }, orderBy: { version: 'desc' }, include: { stages: true } }),
    prisma.team.findMany({ where: { department: TO }, orderBy: { name: 'asc' }, take: 1 }),
  ]);
  for (const p of projects) {
    const client = p.client.companyName;
    const stage = pipeline?.stages.find((s) => s.name === p.stage.name);
    if (p.packageId) plan.stays.push({ client, reason: 'has an SEO package set' });
    else if (!pipeline || !stage) plan.stays.push({ client, reason: `the Advanced SEO board has no "${p.stage.name}" stage` });
    else {
      plan.moves.push({
        projectId: p.id,
        client,
        stage: stage.name,
        pipelineId: pipeline.id,
        stageId: stage.id,
        // Only the SEO team is swapped; a team someone picked stays.
        teamId: p.team && p.team.department !== FROM ? p.team.id : (teams[0]?.id ?? null),
        open: p.statusType !== 'DONE' && p.statusType !== 'STOPPED',
      });
    }
  }
}

/** Saves the plan. Each value is written only if it is still blank at that moment. */
export async function applyFill(prisma: PrismaClient, plan: FillPlan, actorId: string) {
  const done = { dueDates: 0, priorities: 0, assignees: 0, moved: 0 };
  for (const t of plan.tasks) {
    if (t.dueDate) done.dueDates += (await prisma.task.updateMany({ where: { id: t.id, dueDate: null }, data: { dueDate: t.dueDate } })).count;
    if (t.priority) done.priorities += (await prisma.task.updateMany({ where: { id: t.id, priority: 'NORMAL' }, data: { priority: t.priority } })).count;
    if (t.assigneeId) done.assignees += (await prisma.task.updateMany({ where: { id: t.id, assigneeId: null, queuedAt: null }, data: { assigneeId: t.assigneeId } })).count;
  }
  for (const m of plan.moves) if (await moveBoard(prisma, m, actorId)) done.moved++;
  return done;
}

/**
 * Corrects the board of work the import filed under the wrong department. Not a hand-off: the project, its
 * tasks, files and history stay the same records, and only the board, its stages and the team change.
 */
async function moveBoard(prisma: PrismaClient, m: BoardMove, actorId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const before = await tx.project.findUniqueOrThrow({ where: { id: m.projectId }, include: { stage: { include: { pipeline: { include: { stages: true } } } } } });
    if (before.department !== FROM || before.stage.name !== m.stage || before.packageId) return false;
    const target = await tx.stage.findMany({ where: { pipelineId: m.pipelineId } });
    const byName = new Map(target.map((s) => [s.name, s.id]));
    const used = await tx.stage.findMany({
      where: { OR: [{ pipelineId: before.pipelineId }, { tasks: { some: { projectId: m.projectId } } }, { attachments: { some: { projectId: m.projectId } } }] },
      select: { id: true, name: true },
    });
    const stageMap = new Map(used.map((s) => [s.id, byName.get(s.name) ?? null]));
    const timeline = Array.isArray(before.timelinePlan)
      ? before.timelinePlan.flatMap((e) => {
          const row = e as { stageId?: string } | null;
          const stageId = row?.stageId ? stageMap.get(row.stageId) : null;
          return stageId ? [{ ...row, stageId }] : [];
        })
      : null;
    await tx.project.update({
      where: { id: m.projectId },
      data: { department: TO, pipelineId: m.pipelineId, stageId: m.stageId, teamId: m.teamId, ...(timeline ? { timelinePlan: timeline as Prisma.InputJsonValue } : {}) },
    });
    for (const [from, to] of stageMap) {
      await tx.task.updateMany({ where: { projectId: m.projectId, stageId: from }, data: { stageId: to } });
      await tx.attachment.updateMany({ where: { projectId: m.projectId, stageId: from }, data: { stageId: to } });
      if (to) await tx.checklistItem.updateMany({ where: { projectId: m.projectId, stageId: from }, data: { stageId: to } });
    }
    await tx.task.updateMany({ where: { projectId: m.projectId, teamId: before.teamId }, data: { teamId: m.teamId } });
    await tx.activityLog.create({ data: { kind: 'BOARD_CORRECTED', actorId, projectId: m.projectId, from: { department: FROM }, to: { department: TO } } });
    return true;
  });
}
