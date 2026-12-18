// Tasks hub (PRD 1.5 task hub): every task the viewer may see, across departments, grouped by
// status (or owner, department, client, due date, priority), with inline edits. The API scopes the list; this page only arranges it.
import {
  DEPARTMENT_LABELS,
  DEPARTMENTS,
  PRIORITIES,
  PRIORITY_LABELS,
  groupTasks,
  STATUS_TYPES,
  TASK_GROUP_BY_LABELS,
  TASK_GROUP_BYS,
  type TaskGroupBy,
  type MeView,
  type ProjectView,
  type StatusType,
  type TaskView,
  type UserView,
} from '@opshub/shared';
import { Button, Card, EmptyState, Input, NativeSelect, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { api } from '@/lib/api';
import { plural } from '@/lib/format';
import { HubRow, type Person } from './hub-row';
import { QuickAdd } from './quick-add';

const LIMIT = 500;
const OPEN: StatusType[] = ['NOT_STARTED', 'ACTIVE', 'WAITING_ON_CLIENT', 'ON_HOLD'];

type Params = { search?: string; department?: string; assignee?: string; priority?: string; show?: string; sort?: string; group?: string };

export default async function TasksPage({ searchParams }: { searchParams: Promise<Params> }) {
  const q = await searchParams;
  const me = await api<MeView>('/me');
  const show = q.show === 'all' ? 'all' : 'open';
  const sort = q.sort === 'due' || q.sort === 'recent' ? q.sort : 'priority';
  const groupBy: TaskGroupBy = (TASK_GROUP_BYS as readonly string[]).includes(q.group ?? '') ? (q.group as TaskGroupBy) : 'status';

  const qs = new URLSearchParams({ topLevel: 'true', sort, limit: String(LIMIT) });
  if (show === 'open') qs.set('open', 'true');
  if (q.search) qs.set('search', q.search);
  if (q.department && (DEPARTMENTS as readonly string[]).includes(q.department)) qs.set('department', q.department);
  if (q.priority && (PRIORITIES as readonly string[]).includes(q.priority)) qs.set('priority', q.priority);
  if (q.assignee) qs.set('assigneeId', q.assignee === 'me' ? me.id : q.assignee);

  // Team Members change status and progress only (MEMBER_TASK_FIELDS); everyone above them edits the row.
  const fullEdit = me.permissions.includes('task.update') && !me.roles.every((r) => r === 'TEAM_MEMBER');
  const canCreate = fullEdit && me.permissions.includes('task.create') && me.permissions.includes('project.read');
  const [tasks, users, projects] = await Promise.all([
    api<TaskView[]>(`/tasks?${qs}`),
    fullEdit ? api<UserView[]>('/users').catch(() => [] as UserView[]) : Promise.resolve([] as UserView[]),
    canCreate ? api<ProjectView[]>('/projects').catch(() => [] as ProjectView[]) : Promise.resolve([] as ProjectView[]),
  ]);

  // Team Leaders assign within their own team, as on My tasks and the planner.
  const leadOnly = me.roles.includes('TEAM_LEADER') && !me.roles.some((r) => r === 'ADMIN' || r === 'PM');
  const people: Person[] = users
    .filter((u) => u.active && (!leadOnly || u.teamId === me.teamId || u.id === me.id))
    .map((u) => ({ id: u.id, name: u.id === me.id ? `${u.name} (me)` : u.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const projectOptions = projects
    .filter((p) => p.statusType !== 'DONE' && p.statusType !== 'STOPPED')
    .map((p) => ({ id: p.id, label: `${p.clientName ?? 'Client'} · ${p.department ? DEPARTMENT_LABELS[p.department] : ''} · ${p.packageName ?? p.stageName ?? 'Project'}` }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const groups = groupTasks(tasks, groupBy, { timezone: me.timezone, statuses: show === 'all' ? STATUS_TYPES : OPEN });
  const filtered = Boolean(q.search || q.department || q.priority || q.assignee);

  return (
    <>
      <PageHeader title="Tasks" description="Every task you can see, across departments. Change status, owner, priority or due date right in the list." />
      <form className="mb-4 flex flex-wrap gap-2" action="/tasks">
        <Input name="search" defaultValue={q.search ?? ''} placeholder="Search tasks or clients" className="min-h-10 min-w-56 flex-1" />
        <NativeSelect name="department" defaultValue={q.department ?? ''} wrapperClassName="w-auto" aria-label="Department">
          <option value="">All departments</option>
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {DEPARTMENT_LABELS[d]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="assignee" defaultValue={q.assignee ?? ''} wrapperClassName="w-auto" aria-label="Assignee">
          <option value="">Anyone</option>
          <option value="me">Me</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="priority" defaultValue={q.priority ?? ''} wrapperClassName="w-auto" aria-label="Priority">
          <option value="">Any priority</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABELS[p]}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="show" defaultValue={show} wrapperClassName="w-auto" aria-label="Show">
          <option value="open">Open tasks</option>
          <option value="all">Open and closed</option>
        </NativeSelect>
        <NativeSelect name="group" defaultValue={groupBy} wrapperClassName="w-auto" aria-label="Group by">
          {TASK_GROUP_BYS.map((g) => (
            <option key={g} value={g}>
              Group by {TASK_GROUP_BY_LABELS[g].toLowerCase()}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="sort" defaultValue={sort} wrapperClassName="w-auto" aria-label="Sort">
          <option value="priority">Priority, then due date</option>
          <option value="due">Due date</option>
          <option value="recent">Newest first</option>
        </NativeSelect>
        <Button variant="outline">Apply</Button>
        {filtered ? (
          <Link href="/tasks" className="self-center text-[14px] text-link hover:underline">
            Clear filters
          </Link>
        ) : null}
      </form>
      <p className="mb-3 text-[14px] text-muted">
        {tasks.length >= LIMIT ? `Showing the first ${LIMIT} tasks. Search or filter to narrow the list.` : plural(tasks.length, 'task')}
      </p>

      {tasks.length === 0 && !canCreate ? (
        <Card>
          <EmptyState
            title="No tasks found"
            hint={filtered ? 'Your filters hide every task. Clear them to see the full list.' : 'Tasks assigned to you or your team show up here.'}
            action={
              filtered ? (
                <Button asChild variant="outline">
                  <Link href="/tasks">Clear filters</Link>
                </Button>
              ) : null
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((g) => (
            <details key={g.key} open={!g.collapsed} className="group" data-testid={`task-group-${g.key}`}>
              <summary className="mb-2 flex cursor-pointer list-none items-center gap-2 text-[14px] font-semibold">
                <span aria-hidden className="inline-block transition-transform group-open:rotate-90">
                  ›
                </span>
                {g.label}
                <span className="font-normal text-muted">{g.tasks.length}</span>
              </summary>
              <Card className="p-0">
                <ul className="divide-y divide-surface-alt">
                  {g.tasks.map((t) => (
                    <HubRow key={t.id} task={t} timezone={me.timezone} fullEdit={fullEdit} people={people} />
                  ))}
                  {g.tasks.length === 0 && !canCreate ? <li className="px-4 py-3 text-[14px] text-muted">No tasks</li> : null}
                  {canCreate && g.status && !g.collapsed && projectOptions.length ? (
                    <QuickAdd status={g.status} projects={projectOptions} />
                  ) : null}
                </ul>
              </Card>
            </details>
          ))}
        </div>
      )}
    </>
  );
}
