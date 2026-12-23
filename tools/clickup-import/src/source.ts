// Plan + ClickUp tasks -> the flat records the write step creates (apps/api/src/import/clickup-writer.ts).
// Pure: no network, no DB.
import type { Department, Priority, StatusType, TaskType } from '@opshub/db';
import type { ClickUpTask } from './clickup';
import { resolveStatus, type Mapping } from './mapping';
import type { ImportPlan } from './plan';

export interface ImportRecords {
  clients: Array<{ key: string; kind: 'domain' | 'name'; name: string }>;
  projects: Array<{ taskId: string; department: Department; stage: string | null; statusType: StatusType | null; clientKey: string; taskType: TaskType }>;
  tasks: Array<{ id: string; name: string; text: string; createdAt: Date | null; assignees: string[]; parentId: string | null; statusType: StatusType; dueDate: Date | null; priority: Priority | null }>;
}

const TASK_TYPES: readonly TaskType[] = ['DELIVERABLE', 'CHANGE_REQUEST', 'REPORT', 'FIX', 'INTERNAL', 'PRESALES_REQUEST'];

const PRIORITIES: Record<string, Priority> = { '1': 'URGENT', '2': 'HIGH', '3': 'NORMAL', '4': 'LOW', urgent: 'URGENT', high: 'HIGH', normal: 'NORMAL', low: 'LOW' };

function priorityOf(t: ClickUpTask): Priority | null {
  const p = t.priority;
  return PRIORITIES[(p?.id ?? '').toLowerCase()] ?? PRIORITIES[(p?.priority ?? '').toLowerCase()] ?? null;
}

const DAY = 86_400_000;
/** ClickUp gives a moment (4 am India time for "no time"); Ops Hub keeps the day in India, as midnight UTC. */
function dueDay(ms: string | null | undefined): Date | null {
  const n = Number(ms);
  return ms && Number.isFinite(n) ? new Date(Math.floor((n + 5.5 * 3_600_000) / DAY) * DAY) : null;
}

export function importRecords(mapping: Mapping, tasksByList: Map<string, ClickUpTask[]>, plan: ImportPlan): ImportRecords {
  const departmentOf = new Map<string, Department>();
  const typeOf = new Map<string, TaskType>();
  for (const list of mapping.lists) {
    for (const t of tasksByList.get(list.id) ?? []) departmentOf.set(t.id, list.department);
    const type = list.taskType as TaskType | undefined;
    if (type && !TASK_TYPES.includes(type)) throw new Error(`mapping.yaml: "${type}" is not a task type`);
    typeOf.set(list.id, type ?? 'DELIVERABLE');
  }
  const all = [...tasksByList.values()].flat();
  const projectIds = new Set(plan.projects.map((p) => p.taskId));

  const tasks: ImportRecords['tasks'] = [];
  for (const t of all) {
    // A subtask whose parent is not imported (archived or unmapped) has no project to sit on.
    if (t.parent && !projectIds.has(t.parent)) continue;
    const department = departmentOf.get(t.id);
    const status = department ? resolveStatus(mapping, department, t.status.status) : null;
    tasks.push({
      id: t.id,
      name: t.name,
      text: t.text_content ?? t.description ?? '',
      createdAt: t.date_created ? new Date(Number(t.date_created)) : null,
      assignees: (t.assignees ?? []).map((a) => a.username ?? a.email ?? '').filter(Boolean),
      parentId: t.parent ?? null,
      statusType: status?.statusType ?? 'NOT_STARTED',
      dueDate: dueDay(t.due_date),
      priority: priorityOf(t),
    });
  }

  return {
    clients: plan.clients.map((c) => ({ key: c.key, kind: c.kind, name: c.names[0] ?? c.key })),
    projects: plan.projects.map((p) => ({
      taskId: p.taskId,
      department: p.department,
      stage: p.stage,
      statusType: p.statusType,
      clientKey: p.clientKey,
      taskType: typeOf.get(p.listId) ?? 'DELIVERABLE',
    })),
    tasks,
  };
}
