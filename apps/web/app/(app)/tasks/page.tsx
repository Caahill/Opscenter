// Tasks hub (PRD 1.5 task hub): every task the viewer may see, across departments, grouped by
// urgency (or status, owner, department, client, priority), with inline edits. The API scopes the list; this page only arranges it.
import {
  DEPARTMENT_LABELS,
  DEPARTMENTS,
  PRIORITIES,
  PRIORITY_LABELS,
  dueLabel,
  groupTasks,
  todayIn,
  STATUS_TYPES,
  TASK_GROUP_BY_LABELS,
  TASK_GROUP_BYS,
  type TaskGroupBy,
  type Department,
  type MeView,
  type Priority,
  type ProjectView,
  type StatusType,
  type TaskView,
  type TeamView,
  type UserView,
} from '@opshub/shared';
import { Button, Card, DotNumber, EmptyState, Input, NativeSelect, PageHeader, Ticks } from '@opshub/ui';
import { Icon } from '@/components/icons';
import Link from 'next/link';
import { api } from '@/lib/api';
import { plural } from '@/lib/format';
import { AutoFilterForm } from '@/features/filters/auto-filter-form';
import { AssignTaskDialog, type ProjectOption } from '../my-tasks/assign-task-dialog';
import { HUB_GRID } from './hub-grid';
import { HubRow, type Person } from './hub-row';
import { QuickAdd } from './quick-add';
import { ShowMore } from './show-more';

const LIMIT = 500;
const OPEN: StatusType[] = ['NOT_STARTED', 'ACTIVE', 'WAITING_ON_CLIENT', 'ON_HOLD'];
/** Selects are as wide as the chosen option, where the browser can do that. */
const compact = 'pr-10 [field-sizing:content]';
const pill = 'flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-[15px]';
/** Quick filters over the loaded list; Done asks the API for finished tasks instead. */
const FOCUS = [
  { id: 'late', label: 'Late', dot: 'bg-error' },
  { id: 'soon', label: 'Due soon', dot: 'bg-warning' },
  { id: 'queue', label: 'Team queue', dot: 'bg-primary' },
  { id: 'done', label: 'Done', dot: 'bg-success' },
] as const;
type Focus = (typeof FOCUS)[number]['id'];

function inFocus(t: TaskView, f: Focus, today: string): boolean {
  if (f === 'done') return t.statusType === 'DONE';
  if (f === 'queue') return t.statusType !== 'DONE' && t.statusType !== 'STOPPED' && !t.assigneeId && Boolean(t.teamId);
  return dueLabel(t.dueDate, t.statusType, today)?.tone === (f === 'late' ? 'overdue' : 'soon');
}

/** "Due date" groups read as urgency on this page. */
const GROUP_BY_LABEL = (g: TaskGroupBy) => (g === 'due' ? 'Urgency' : TASK_GROUP_BY_LABELS[g]);
const TICK: Record<string, string> = { overdue: 'bg-error-solid', today: 'bg-warning', week: 'bg-warning', closed: 'bg-success', DONE: 'bg-success', STOPPED: 'bg-error-solid', URGENT: 'bg-error-solid', HIGH: 'bg-warning' };

type Params = { search?: string; department?: string; assignee?: string; priority?: string; show?: string; sort?: string; group?: string; focus?: string };

export default async function TasksPage({ searchParams }: { searchParams: Promise<Params> }) {
  const q = await searchParams;
  const me = await api<MeView>('/me');
  const show = q.show === 'all' ? 'all' : 'open';
  const sort = q.sort === 'due' || q.sort === 'recent' ? q.sort : 'priority';
  const groupBy: TaskGroupBy = (TASK_GROUP_BYS as readonly string[]).includes(q.group ?? '') ? (q.group as TaskGroupBy) : 'due';
  const focus = FOCUS.find((f) => f.id === q.focus)?.id;
  const today = todayIn(me.timezone);

  const qs = new URLSearchParams({ topLevel: 'true', sort, limit: String(LIMIT) });
  if (focus === 'done') qs.set('statusType', 'DONE');
  else if (show === 'open') qs.set('open', 'true');
  if (q.search) qs.set('search', q.search);
  if (q.department && (DEPARTMENTS as readonly string[]).includes(q.department)) qs.set('department', q.department);
  if (q.priority && (PRIORITIES as readonly string[]).includes(q.priority)) qs.set('priority', q.priority);
  if (q.assignee) qs.set('assigneeId', q.assignee === 'me' ? me.id : q.assignee);

  // Team Members change status and progress only (MEMBER_TASK_FIELDS); everyone above them edits the row.
  const fullEdit = me.permissions.includes('task.update') && !me.roles.every((r) => r === 'TEAM_MEMBER');
  const canCreate = fullEdit && me.permissions.includes('task.create') && me.permissions.includes('project.read');
  const canAssign = me.permissions.includes('task.assign');
  const [loaded, users, projects, teams, assignProjects] = await Promise.all([
    api<TaskView[]>(`/tasks?${qs}`),
    fullEdit || canAssign ? api<UserView[]>('/users').catch(() => [] as UserView[]) : Promise.resolve([] as UserView[]),
    canCreate ? api<ProjectView[]>('/projects').catch(() => [] as ProjectView[]) : Promise.resolve([] as ProjectView[]),
    canAssign ? api<TeamView[]>('/teams').catch(() => [] as TeamView[]) : Promise.resolve([] as TeamView[]),
    canAssign ? api<ProjectOption[]>('/task-projects').catch(() => [] as ProjectOption[]) : Promise.resolve([] as ProjectOption[]),
  ]);

  // Team Leaders assign within their own team, as on My tasks and the planner.
  const leadOnly = me.roles.includes('TEAM_LEADER') && !me.roles.some((r) => r === 'ADMIN' || r === 'PM');
  const myTeams = [...(me.teamId ? [me.teamId] : []), ...me.extraTeamIds];
  const shares = (u: UserView) => [...(u.teamId ? [u.teamId] : []), ...u.extraTeamIds].some((t) => myTeams.includes(t));
  const people: Person[] = users
    .filter((u) => u.active && (!leadOnly || shares(u) || u.id === me.id))
    .map((u) => ({ id: u.id, name: u.id === me.id ? `${u.name} (me)` : u.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const projectOptions = projects
    .filter((p) => p.statusType !== 'DONE' && p.statusType !== 'STOPPED')
    .map((p) => ({ id: p.id, label: `${p.clientName ?? 'Client'} · ${p.department ? DEPARTMENT_LABELS[p.department] : ''} · ${p.packageName ?? p.stageName ?? 'Project'}` }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const tasks = focus ? loaded.filter((t) => inFocus(t, focus, today)) : loaded;
  const capped = loaded.length >= LIMIT;
  const groups = groupTasks(tasks, groupBy, { timezone: me.timezone, statuses: focus === 'done' ? ['DONE'] : show === 'all' ? STATUS_TYPES : OPEN });
  // A new task has no due date yet, so on the urgency view it is added under "No due date".
  if (canCreate && groupBy === 'due' && !focus && !groups.some((g) => g.key === 'none')) groups.push({ key: 'none', label: 'No due date', tasks: [] });
  const filtered = Boolean(q.search || q.department || q.priority || q.assignee || focus || show === 'all');

  // Chosen filters as chips; each x link drops just that one filter and keeps the rest of the URL.
  const without = (key: keyof Params) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (k !== key && typeof v === 'string' && v !== '') next.set(k, v);
    const s = next.toString();
    return s ? `/tasks?${s}` : '/tasks';
  };
  const assigneeName = q.assignee === 'me' ? 'Me' : (people.find((p) => p.id === q.assignee)?.name ?? 'Someone');
  // The selects are uncontrolled, so remount the form when a chip or Clear filters link changes the URL.
  // Typing in search keeps the same key (only "has search" counts), so the box keeps focus.
  const formKey = [focus, q.department, q.assignee, q.priority, show, groupBy, sort, q.search ? 's' : ''].join('|');
  const focusHref = (id: Focus) => {
    if (focus === id) return without('focus');
    const base = without('focus');
    return `${base}${base.includes('?') ? '&' : '?'}focus=${id}`;
  };
  type FilterChip = { key: keyof Params; label: string };
  const chips: FilterChip[] = [];
  if (q.search) chips.push({ key: 'search', label: `"${q.search}"` });
  if (q.department && (DEPARTMENTS as readonly string[]).includes(q.department)) chips.push({ key: 'department', label: DEPARTMENT_LABELS[q.department as Department] });
  if (q.assignee) chips.push({ key: 'assignee', label: `Owner: ${assigneeName}` });
  if (q.priority && (PRIORITIES as readonly string[]).includes(q.priority)) chips.push({ key: 'priority', label: `${PRIORITY_LABELS[q.priority as Priority]} priority` });
  if (focus) chips.push({ key: 'focus', label: FOCUS.find((f) => f.id === focus)!.label });
  if (show === 'all') chips.push({ key: 'show', label: 'Open and closed' });

  return (
    <>
      <PageHeader
        title="Tasks"
        count={focus === 'done' ? `${tasks.length} done` : show === 'all' ? `${tasks.length} in all` : `${tasks.length}${capped && !focus ? '+' : ''} open`}
        description="Every task you can see, across departments. Change status, owner, priority or due date right in the list."
        actions={
          canAssign ? (
            <AssignTaskDialog
              people={users.filter((u) => u.active).map((u) => ({ id: u.id, name: u.name })).sort((a, b) => a.name.localeCompare(b.name))}
              teams={teams.map((t) => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name))}
              projects={assignProjects}
              meId={me.id}
              meName={me.name}
            />
          ) : null
        }
      />
      <AutoFilterForm key={formKey} className="mb-2 rounded-section bg-card p-4" action="/tasks" aria-label="Filter tasks">
        {focus ? <input type="hidden" name="focus" value={focus} /> : null}
        <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3.5">
          <Input name="search" type="search" defaultValue={q.search ?? ''} placeholder="Search tasks or clients" aria-label="Search tasks or clients" className="min-w-52 flex-1 basis-64" />
          <NativeSelect name="department" defaultValue={q.department ?? ''} className={compact} wrapperClassName="w-auto max-w-full" aria-label="Department">
            <option value="">All departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {DEPARTMENT_LABELS[d]}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect name="assignee" defaultValue={q.assignee ?? ''} className={compact} wrapperClassName="w-auto max-w-full" aria-label="Assignee">
            <option value="">Anyone</option>
            <option value="me">Me</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect name="priority" defaultValue={q.priority ?? ''} className={compact} wrapperClassName="w-auto" aria-label="Priority">
            <option value="">Any priority</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect name="show" defaultValue={show} className={compact} wrapperClassName="w-auto" aria-label="Show">
            <option value="open">Open tasks</option>
            <option value="all">Open and closed</option>
          </NativeSelect>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-3.5">
          <p className="mr-2 text-[15.5px] font-bold" data-testid="task-count">
            {capped ? `Showing the first ${LIMIT} tasks. Search or filter to narrow the list.` : plural(tasks.length, 'task')}
          </p>
          <div role="group" aria-label="Quick filters" className="flex flex-wrap items-center gap-2">
            {FOCUS.map((f) => (
              <Link key={f.id} href={focusHref(f.id)} aria-current={focus === f.id ? 'true' : undefined} className={`${pill} ${focus === f.id ? 'border-primary bg-primary text-on-primary' : 'border-border-strong bg-canvas hover:bg-surface'}`}>
                <i aria-hidden className={`size-2 rounded-full ${focus === f.id && f.id === 'queue' ? 'bg-canvas' : f.dot}`} />
                {f.label}
                {f.id !== 'done' && focus !== 'done' ? <span className="font-semibold tabular-nums">{loaded.filter((t) => inFocus(t, f.id, today)).length}</span> : null}
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[15px] text-muted sm:ml-auto">
            <span className="flex items-center gap-2">
              <span aria-hidden>Group by</span>
              <NativeSelect name="group" defaultValue={groupBy} className={`${compact} min-h-10 py-1`} wrapperClassName="w-auto" aria-label="Group by">
                {(['due', ...TASK_GROUP_BYS.filter((g) => g !== 'due')] as TaskGroupBy[]).map((g) => (
                  <option key={g} value={g}>
                    {GROUP_BY_LABEL(g)}
                  </option>
                ))}
              </NativeSelect>
            </span>
            <span className="flex items-center gap-2">
              <span aria-hidden>Sort by</span>
              <NativeSelect name="sort" defaultValue={sort} className={`${compact} min-h-10 py-1`} wrapperClassName="w-auto" aria-label="Sort">
                <option value="priority">Priority</option>
                <option value="due">Due date</option>
                <option value="recent">Newest</option>
              </NativeSelect>
            </span>
          </div>
          <noscript>
            <Button variant="outline" size="sm">
              Apply
            </Button>
          </noscript>
        </div>
      </AutoFilterForm>

      {chips.length ? (
        <div className="mb-2 flex flex-wrap items-center gap-2 px-1" aria-label="Chosen filters">
          {chips.map((c) => (
            <span key={c.key} className="inline-flex items-center min-h-9 gap-1 rounded-full bg-canvas pr-1.5 pl-3.5 text-[14px]">
              {c.label}
              <Link href={without(c.key)} aria-label={`Remove filter ${c.label}`} className="flex size-6 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-body">
                ×
              </Link>
            </span>
          ))}
          <Link href="/tasks" className="px-1 text-[14px] font-semibold underline underline-offset-4">
            Clear filters
          </Link>
        </div>
      ) : null}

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
        <div className="flex flex-col gap-2">
          {groups.map((g) => {
            const quickStatus = g.status ?? (groupBy === 'due' && g.key === 'none' ? 'NOT_STARTED' : undefined);
            return (
              <details key={g.key} open={!g.collapsed} className="group rounded-section bg-card" data-testid={`task-group-${g.key}`}>
                <summary className="flex min-h-[70px] cursor-pointer list-none items-center gap-3.5 rounded-section px-[22px] py-3 [&::-webkit-details-marker]:hidden">
                  <DotNumber value={g.tasks.length} height={27} />
                  <span className="font-display text-[18px] font-semibold tracking-[-0.02em]">{g.key === 'overdue' ? 'Late' : g.label}</span>
                  <Icon name="chevron" size={16} className="text-muted transition-transform group-open:hidden" />
                  <Ticks groups={[{ count: g.tasks.length, className: TICK[g.key] ?? 'bg-subtle' }]} height={26} width={3.5} gap={3.5} max={60} className="ml-auto max-sm:hidden" />
                </summary>
                {g.tasks.length ? (
                  <div className={`${HUB_GRID} hidden h-[37px] items-center border-b border-border bg-canvas px-[22px] text-[13px] font-medium text-muted lg:grid`} aria-hidden>
                    <span>Task</span>
                    <span>Owner</span>
                    <span>Due</span>
                    <span>Priority</span>
                    <span>Status</span>
                  </div>
                ) : null}
                <ShowMore>
                  {g.tasks.map((t) => (
                    <HubRow key={t.id} task={t} timezone={me.timezone} fullEdit={fullEdit} people={people} />
                  ))}
                </ShowMore>
                {g.tasks.length === 0 && !canCreate ? <p className="border-t border-border px-[22px] py-4 text-[15px] text-muted">No tasks</p> : null}
                {canCreate && quickStatus && !g.collapsed && projectOptions.length ? <QuickAdd status={quickStatus} projects={projectOptions} /> : null}
              </details>
            );
          })}
        </div>
      )}
    </>
  );
}
