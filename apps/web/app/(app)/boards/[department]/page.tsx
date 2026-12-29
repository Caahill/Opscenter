import {
  DEPARTMENT_LABELS,
  DEPARTMENTS,
  HEALTH_LABELS,
  MARKETS,
  PRIORITY_LABELS,
  type BoardView,
  type Department,
  type PackageView,
  type TaskView,
  type UserView,
} from '@opshub/shared';
import { Button, Chip, NativeSelect, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api, getMe } from '@/lib/api';
import { NoAccess } from '@/components/no-access';
import { AutoFilterForm } from '@/features/filters/auto-filter-form';
import { BoardColumns } from './board-columns';
import { BoardCalendar } from './board-calendar';
import { BoardList } from './board-list';
import { BOARD_GROUPS, groupOf } from '@/features/boards/board-groups';

type Params = { department: string };
type Search = Record<string, string | undefined>;

const FILTERS = ['pmId', 'assigneeId', 'market', 'health', 'priority', 'packageId', 'includeClosed'] as const;
const compact = 'min-h-9 py-1 text-[13px]';

function monthRange(month: string | undefined) {
  const base = month && /^\d{4}-\d{2}$/.test(month) ? month : new Date().toISOString().slice(0, 7);
  const [y, m] = base.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { month: base, from: `${base}-01`, to: `${base}-${String(last).padStart(2, '0')}` };
}

export default async function BoardPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Search> }) {
  const { department } = await params;
  if (!(DEPARTMENTS as readonly string[]).includes(department)) notFound();
  const dept = department as Department;
  const group = groupOf(dept);
  const me = await getMe();
  if (!me.permissions.includes('board.read')) return <NoAccess title="Boards" />;
  const search = await searchParams;
  const view = search.view === 'list' || search.view === 'calendar' ? search.view : 'board';

  const filterQs = new URLSearchParams();
  for (const f of FILTERS) if (search[f]) filterQs.set(f, search[f]!);
  const { month, from, to } = monthRange(search.month);

  const [board, users, packages, calendarTasks] = await Promise.all([
    api<BoardView>(`/boards/${dept}?${filterQs}`),
    api<UserView[]>('/users'),
    api<PackageView[]>(`/packages?department=${dept}`),
    view === 'calendar'
      ? api<TaskView[]>(`/tasks?department=${dept}&open=true&dueFrom=${from}&dueTo=${to}`).catch(() => [] as TaskView[])
      : Promise.resolve([] as TaskView[]),
  ]);
  const canMove = me.permissions.includes('project.manage');
  const pms = users.filter((u) => u.roles.includes('PM'));
  const link = (patch: Record<string, string | null>) => {
    const qs = new URLSearchParams(filterQs);
    qs.set('view', view);
    if (view === 'calendar') qs.set('month', month);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) qs.delete(k);
      else qs.set(k, v);
    }
    return `/boards/${dept}?${qs}`;
  };
  const projects = board.columns.flatMap((c) => c.projects);
  const activeFilters = FILTERS.some((f) => Boolean(search[f]));

  const views = (
    <div className="inline-flex rounded-lg border border-border bg-surface-alt p-0.5" role="group" aria-label="View">
      {(['board', 'list', 'calendar'] as const).map((v) => (
        <Link key={v} href={link({ view: v })} aria-current={v === view ? 'page' : undefined}
          className={`rounded-md px-4 py-1.5 text-[14px] ${v === view ? 'bg-canvas font-semibold text-body shadow-card' : 'text-muted hover:text-body'}`}>
          {v[0]!.toUpperCase() + v.slice(1)}
        </Link>
      ))}
    </div>
  );

  return (
    <>
      <PageHeader title={`${DEPARTMENT_LABELS[dept]} board`} description={`${projects.length} ${projects.length === 1 ? 'project' : 'projects'} · stages version ${board.pipelineVersion}`} actions={views} />

      <div className="mb-4">
        <nav aria-label="Teams" className="flex flex-wrap gap-1 border-b border-border">
          {BOARD_GROUPS.map((g) => {
            const on = g === group;
            return (
              <Link
                key={g.title}
                href={`/boards/${g.departments[0]}?view=${view}`}
                aria-current={on ? 'true' : undefined}
                className={`-mb-px border-b-2 px-3 py-2 text-[14px] ${on ? 'border-accent font-semibold text-body' : 'border-transparent text-muted hover:text-body'}`}
              >
                {g.title}
              </Link>
            );
          })}
        </nav>
        <nav aria-label={`${group.title} boards`} className="mt-3 flex flex-wrap gap-2">
          {group.departments.map((d) => (
            <Link key={d} href={`/boards/${d}?view=${view}`} aria-current={d === dept ? 'page' : undefined}>
              <Chip tone={d === dept ? 'accent' : 'neutral'}>{DEPARTMENT_LABELS[d]}</Chip>
            </Link>
          ))}
        </nav>
      </div>

      <AutoFilterForm key={`${view}|${filterQs}`} className="mb-4 flex flex-wrap items-center gap-2 text-[13px]" action={`/boards/${dept}`} aria-label="Filter projects">
        <input type="hidden" name="view" value={view} />
        {view === 'calendar' ? <input type="hidden" name="month" value={month} /> : null}
        <NativeSelect name="pmId" defaultValue={search.pmId ?? ''} className={compact} wrapperClassName="w-auto" aria-label="PM">
          <option value="">Any PM</option>
          {pms.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="assigneeId" defaultValue={search.assigneeId ?? ''} className={compact} wrapperClassName="w-auto" aria-label="Assignee">
          <option value="">Any assignee</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="market" defaultValue={search.market ?? ''} className={compact} wrapperClassName="w-auto" aria-label="Market">
          <option value="">Any market</option>
          {MARKETS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </NativeSelect>
        <NativeSelect name="health" defaultValue={search.health ?? ''} className={compact} wrapperClassName="w-auto" aria-label="Health">
          <option value="">Any health</option>
          {Object.entries(HEALTH_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="priority" defaultValue={search.priority ?? ''} className={compact} wrapperClassName="w-auto" aria-label="Priority">
          <option value="">Any priority</option>
          {Object.entries(PRIORITY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="packageId" defaultValue={search.packageId ?? ''} className={compact} wrapperClassName="w-auto" aria-label="Package">
          <option value="">Any package</option>
          {packages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
        <label className="flex cursor-pointer items-center gap-2 pl-1 text-[14px] text-muted">
          <span className="relative inline-flex">
            <input type="checkbox" role="switch" name="includeClosed" value="true" defaultChecked={search.includeClosed === 'true'}
              className="peer h-5 w-9 cursor-pointer appearance-none rounded-full bg-border-strong transition-colors checked:bg-primary focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none" />
            <span aria-hidden className="pointer-events-none absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-canvas shadow-card transition-transform peer-checked:translate-x-4" />
          </span>
          Show closed
        </label>
        {activeFilters ? (
          <Link href={link(Object.fromEntries(FILTERS.map((f) => [f, null])))} className="pl-1 text-[13px] text-link hover:underline">
            Clear filters
          </Link>
        ) : null}
        <noscript>
          <Button variant="outline" size="sm" type="submit">
            Filter
          </Button>
        </noscript>
      </AutoFilterForm>

      {view === 'board' ? <BoardColumns board={board} canMove={canMove} /> : null}
      {view === 'list' ? <BoardList board={board} /> : null}
      {view === 'calendar' ? (
        <BoardCalendar
          month={month}
          projects={projects}
          tasks={calendarTasks}
          prevHref={link({ month: shiftMonth(month, -1) })}
          nextHref={link({ month: shiftMonth(month, 1) })}
        />
      ) : null}
    </>
  );
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}
