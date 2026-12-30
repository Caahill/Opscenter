import type { ProjectView, TaskView } from '@opshub/shared';
import Link from 'next/link';

interface Entry {
  href: string;
  text: string;
  kind: 'task' | 'renewal' | 'end';
}

/** Month view: open tasks by due date, plus project end and renewal dates. Weeks start Monday. */
export function BoardCalendar({
  month,
  projects,
  tasks,
  prevHref,
  nextHref,
}: {
  month: string;
  projects: ProjectView[];
  tasks: TaskView[];
  prevHref: string;
  nextHref: string;
}) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const byDay = new Map<string, Entry[]>();
  const add = (date: string | null | undefined, e: Entry) => {
    if (!date || date.slice(0, 7) !== month) return;
    const key = date.slice(0, 10);
    byDay.set(key, [...(byDay.get(key) ?? []), e]);
  };
  for (const t of tasks) add(t.dueDate, { href: `/tasks/${t.id}`, text: `${t.title} · ${t.clientName}`, kind: 'task' });
  for (const p of projects) {
    add(p.renewalDate, { href: `/projects/${p.id}`, text: `Renewal: ${p.clientName}`, kind: 'renewal' });
    if (p.endDate !== p.renewalDate) add(p.endDate, { href: `/projects/${p.id}`, text: `Ends: ${p.clientName}`, kind: 'end' });
  }
  const title = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)] as Array<number | null>;

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-canvas">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <Link href={prevHref} className="inline-flex min-h-9 items-center rounded-full border border-border-strong px-3.5 text-[14px] font-semibold hover:bg-surface">
          Previous
        </Link>
        <h2 className="text-[17px] font-semibold tracking-[-0.02em]">{title}</h2>
        <Link href={nextHref} className="inline-flex min-h-9 items-center rounded-full border border-border-strong px-3.5 text-[14px] font-semibold hover:bg-surface">
          Next
        </Link>
      </header>
      <div className="grid grid-cols-7 border-b border-border bg-surface text-[13px] font-medium text-muted">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="px-2 py-1">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((day, i) => {
          const key = day ? `${month}-${String(day).padStart(2, '0')}` : `blank-${i}`;
          const entries = day ? (byDay.get(key) ?? []) : [];
          return (
            <div key={key} className="min-h-24 border-b border-r border-border p-1 text-[13px]">
              {day ? <p className="px-1 text-muted">{day}</p> : null}
              {entries.slice(0, 4).map((e, j) => (
                <Link
                  key={j}
                  href={e.href}
                  className={`mt-1 block truncate rounded-md px-1.5 py-0.5 ${e.kind === 'task' ? 'bg-surface' : e.kind === 'renewal' ? 'bg-warning-soft text-warning-ink' : 'bg-track'}`}
                  title={e.text}
                >
                  {e.text}
                </Link>
              ))}
              {entries.length > 4 ? <p className="mt-1 text-muted">+{entries.length - 4} more</p> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
