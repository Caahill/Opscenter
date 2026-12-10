// Tasks hub "Group by" (PRD 1.5 task hub). Pure, so the page and the tests share it.
import type { TaskView } from './api-types-work';
import { DEPARTMENT_LABELS, DEPARTMENTS, PRIORITIES, PRIORITY_LABELS, STATUS_LABELS, STATUS_TYPES, type StatusType } from './enums';

export const TASK_GROUP_BYS = ['status', 'assignee', 'department', 'client', 'due', 'priority'] as const;
export type TaskGroupBy = (typeof TASK_GROUP_BYS)[number];

export const TASK_GROUP_BY_LABELS: Record<TaskGroupBy, string> = {
  status: 'Status',
  assignee: 'Owner',
  department: 'Department',
  client: 'Client',
  due: 'Due date',
  priority: 'Priority',
};

export interface TaskGroup {
  key: string;
  label: string;
  tasks: TaskView[];
  /** Set when grouping by status: the status a quick-added task should get. */
  status?: StatusType;
  /** Closed groups start collapsed. */
  collapsed?: boolean;
}

const DUE_BUCKETS = ['overdue', 'today', 'week', 'later', 'none', 'closed'] as const;
const DUE_LABELS: Record<(typeof DUE_BUCKETS)[number], string> = {
  overdue: 'Overdue',
  today: 'Today',
  week: 'Later this week',
  later: 'After this week',
  none: 'No due date',
  closed: 'Closed',
};

/** YYYY-MM-DD for a moment in a time zone. */
function ymd(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** The Sunday that ends the week of `today` (weeks run Monday to Sunday), as YYYY-MM-DD. */
function weekEnd(today: string): string {
  const d = new Date(`${today}T00:00:00.000Z`);
  const add = (7 - d.getUTCDay()) % 7;
  return new Date(d.getTime() + add * 86_400_000).toISOString().slice(0, 10);
}

function dueBucket(t: TaskView, today: string, sunday: string): (typeof DUE_BUCKETS)[number] {
  if (t.statusType === 'DONE' || t.statusType === 'STOPPED') return 'closed';
  const due = t.dueDate?.slice(0, 10);
  if (!due) return 'none';
  if (due < today) return 'overdue';
  if (due === today) return 'today';
  return due <= sunday ? 'week' : 'later';
}

/**
 * Splits an already sorted list into groups, keeping the list order inside each group.
 * Status, department, priority and due date groups come in a fixed order; status groups show even
 * when empty (so quick add has somewhere to go). Owner and client groups are A to Z with
 * "No owner" last, and only appear when they hold a task.
 */
export function groupTasks(
  tasks: TaskView[],
  by: TaskGroupBy,
  opts: { timezone: string; now?: Date; statuses?: readonly StatusType[] },
): TaskGroup[] {
  if (by === 'status') {
    return (opts.statuses ?? STATUS_TYPES).map((s) => ({
      key: s,
      label: STATUS_LABELS[s],
      status: s,
      collapsed: s === 'DONE' || s === 'STOPPED',
      tasks: tasks.filter((t) => t.statusType === s),
    }));
  }
  if (by === 'due') {
    const today = ymd(opts.now ?? new Date(), opts.timezone);
    const sunday = weekEnd(today);
    return DUE_BUCKETS.map((b) => ({ key: b, label: DUE_LABELS[b], collapsed: b === 'closed', tasks: tasks.filter((t) => dueBucket(t, today, sunday) === b) })).filter(
      (g) => g.tasks.length > 0,
    );
  }
  if (by === 'department') {
    return DEPARTMENTS.map((d) => ({ key: d, label: DEPARTMENT_LABELS[d], tasks: tasks.filter((t) => t.department === d) })).filter((g) => g.tasks.length > 0);
  }
  if (by === 'priority') {
    return PRIORITIES.map((p) => ({ key: p, label: PRIORITY_LABELS[p], tasks: tasks.filter((t) => (t.priority ?? 'NORMAL') === p) })).filter(
      (g) => g.tasks.length > 0,
    );
  }
  const keyOf = (t: TaskView) => (by === 'assignee' ? (t.assigneeId ?? '') : (t.clientId ?? ''));
  const labelOf = (t: TaskView) => (by === 'assignee' ? (t.assigneeName ?? 'Someone') : (t.clientName ?? 'Client'));
  const groups = new Map<string, TaskGroup>();
  for (const t of tasks) {
    const key = keyOf(t);
    const g = groups.get(key) ?? { key: key || 'none', label: key ? labelOf(t) : by === 'assignee' ? 'No owner' : 'No client', tasks: [] };
    g.tasks.push(t);
    groups.set(key, g);
  }
  return [...groups.entries()]
    .sort(([a, ga], [b, gb]) => (a === '' ? 1 : b === '' ? -1 : ga.label.localeCompare(gb.label)))
    .map(([, g]) => g);
}

export type DueTone = 'overdue' | 'soon' | 'later' | 'none';

/**
 * Loop due labels: "Overdue by 3 days", "Due today", "Due tomorrow", "Due in 2 days", then the date.
 * Closed tasks and tasks without a date get no label. "Soon" means today up to 2 days ahead.
 */
export function dueLabel(dueDate: string | null | undefined, statusType: StatusType | undefined, today: string): { text: string; tone: DueTone } | null {
  if (!dueDate || statusType === 'DONE' || statusType === 'STOPPED') return null;
  const days = Math.round((Date.parse(`${dueDate.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days < 0) return { text: `Overdue by ${-days} ${-days === 1 ? 'day' : 'days'}`, tone: 'overdue' };
  if (days === 0) return { text: 'Due today', tone: 'soon' };
  if (days === 1) return { text: 'Due tomorrow', tone: 'soon' };
  if (days === 2) return { text: 'Due in 2 days', tone: 'soon' };
  return { text: `Due in ${days} days`, tone: 'later' };
}
