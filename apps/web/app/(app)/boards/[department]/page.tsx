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
import { Button, Card, NativeSelect } from '@opshub/ui';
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
/** Selects are as wide as the chosen option, where the browser can do that. */
const compact = 'pr-10 [field-sizing:content]';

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

  const count = `${projects.length} ${projects.length === 1 ? 'project' : 'projects'}`;
  const pill = 'inline-flex min-h-10 items-center rounded-full px-3.5 text-[15px]';
  const views = (
    <div className="inline-flex gap-1" role="group" aria-label="View">
      {(['board', 'list', 'calendar'] as const).map((v) => (
        <Link key={v} href={link({ view: v })} aria-current={v === view ? 'page' : undefined}
          className={`${pill} font-semibold ${v === view ? 'bg-primary text-on-primary' : 'hover:bg-canvas'}`}>
          {v[0]!.toUpperCase() + v.slice(1)}
        </Link>
      ))}
    </div>
  );

  return (
    <>
      {/* Same look as PageHeader; the heading is announced as "Web Development board". */}
      <header className="mt-1 mb-[22px] flex flex-wrap items-end justify-between gap-4 px-1">
        <div className="min-w-0">
          <h1 className="font-display text-[34px] leading-[1.15] font-medium tracking-[-0.055em] text-body sm:text-[46px]">
            <span aria-hidden>
              Boards <span className="text-subtle">{count}</span>
            </span>
            <span className="sr-only">{DEPARTMENT_LABELS[dept]} board</span>
          </h1>
          <p className="mt-1.5 max-w-[640px] text-[15.5px] leading-[1.4] text-muted">Every project by stage. Pick a department, then a service.</p>
        </div>
        {views}
      </header>

      <nav aria-label="Teams" className="mb-2 flex flex-wrap gap-2 lg:grid lg:grid-cols-5">
        {BOARD_GROUPS.map((g) => {
          const on = g === group;
          return (
            <Link
              key={g.title}
              href={`/boards/${g.departments[0]}?view=${view}`}
              aria-current={on ? 'true' : undefined}
              className={`flex min-h-11 items-center rounded-full px-[18px] text-[15.5px] font-semibold lg:min-h-[52px] ${on ? 'bg-primary text-on-primary' : 'bg-canvas hover:bg-surface'}`}
            >
              {g.title}
            </Link>
          );
        })}
      </nav>

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-[18px]">
          <div>
            <p className="font-display text-[18px] leading-tight font-semibold tracking-[-0.02em]">{DEPARTMENT_LABELS[dept]}</p>
            <p className="mt-0.5 text-[14.5px] text-muted">
              {count} · stages version {board.pipelineVersion}
            </p>
          </div>
          <nav aria-label={`${group.title} boards`} className="flex flex-wrap gap-2">
            {group.departments.map((d) => (
              <Link key={d} href={`/boards/${d}?view=${view}`} aria-current={d === dept ? 'page' : undefined}
                className={`${pill} border ${d === dept ? 'border-primary bg-primary font-semibold text-on-primary' : 'border-border-strong bg-canvas hover:bg-surface'}`}>
                {DEPARTMENT_LABELS[d]}
              </Link>
            ))}
          </nav>
        </div>

        <AutoFilterForm key={`${view}|${filterQs}`} className="mb-4 flex flex-wrap items-center gap-2" action={`/boards/${dept}`} aria-label="Filter projects">
          <input type="hidden" name="view" value={view} />
          {view === 'calendar' ? <input type="hidden" name="month" value={month} /> : null}
          <NativeSelect name="pmId" defaultValue={search.pmId ?? ''} className={compact} wrapperClassName="w-auto max-w-full" aria-label="PM">
            <option value="">Any PM</option>
            {pms.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect name="assigneeId" defaultValue={search.assigneeId ?? ''} className={compact} wrapperClassName="w-auto max-w-full" aria-label="Assignee">
            <option value="">Any assignee</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect name="market" defaultValue={search.market ?? ''} className={compact} wrapperClassName="w-auto max-w-full" aria-label="Market">
            <option value="">Any market</option>
            {MARKETS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </NativeSelect>
          <NativeSelect name="health" defaultValue={search.health ?? ''} className={compact} wrapperClassName="w-auto max-w-full" aria-label="Health">
            <option value="">Any health</option>
            {Object.entries(HEALTH_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect name="priority" defaultValue={search.priority ?? ''} className={compact} wrapperClassName="w-auto max-w-full" aria-label="Priority">
            <option value="">Any priority</option>
            {Object.entries(PRIORITY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect name="packageId" defaultValue={search.packageId ?? ''} className={compact} wrapperClassName="w-auto max-w-full" aria-label="Package">
            <option value="">Any package</option>
            {packages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 px-2 text-[15px] text-muted">
            <input type="checkbox" name="includeClosed" value="true" defaultChecked={search.includeClosed === 'true'} className="size-[18px] cursor-pointer" />
            Show closed
          </label>
          {activeFilters ? (
            <Link href={link(Object.fromEntries(FILTERS.map((f) => [f, null])))} className="px-1 text-[14px] font-semibold underline underline-offset-4">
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
      </Card>
    </>
  );
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}
