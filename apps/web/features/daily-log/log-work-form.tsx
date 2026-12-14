'use client';
// "Log your work" (PRD 1.5 daily log, Loop parity): one line per piece of work with the time it took.
// Used on the Daily Log page and in the "Add this to your MIS?" pop-up on My tasks.
import type { MisOptionsView } from '@opshub/shared';
import { Button, FieldLabel, Input, NativeSelect } from '@opshub/ui';
import { useMemo, useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';
import { hrs } from '@/features/daily-log/hrs';

export type LogStatus = 'NOT_STARTED' | 'ACTIVE' | 'DONE';
export interface LogDefaults {
  date: string;
  title?: string;
  projectId?: string | null;
  taskId?: string | null;
  statusType?: LogStatus;
}
interface SaveResult {
  entry: unknown;
  taskId: string | null;
  taskStatus: string | null;
  note: string | null;
}

const HOURS = Array.from({ length: 9 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const STATUS: Array<{ id: LogStatus; label: string; hint: string }> = [
  { id: 'NOT_STARTED', label: 'To do', hint: 'Not started: goes on My tasks, log the time later' },
  { id: 'ACTIVE', label: 'In progress', hint: 'Worked on it, not finished' },
  { id: 'DONE', label: 'Done', hint: 'Finished' },
];


export function LogWorkForm({
  options,
  defaults,
  today,
  onSaved,
  submitLabel = 'Add to log',
  lockTask = false,
}: {
  options: MisOptionsView;
  defaults: LogDefaults;
  today: string;
  onSaved?: (r: SaveResult) => void;
  submitLabel?: string;
  /** In the pop-up the task is fixed; no client picker or To do. */
  lockTask?: boolean;
}) {
  const { run, error, busy, setError } = useAction();
  const blank = {
    date: defaults.date,
    find: '',
    projectId: defaults.projectId ?? '',
    title: defaults.title ?? '',
    activityId: '',
    productId: options.defaultProductId ?? '',
    h: '',
    m: '',
    qty: '1',
    statusType: defaults.statusType ?? ('DONE' as LogStatus),
    notes: '',
  };
  const [form, setForm] = useState(blank);
  const [saved, setSaved] = useState<string | null>(null);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const minutes = (Number(form.h) || 0) * 60 + (Number(form.m) || 0);
  const todo = form.statusType === 'NOT_STARTED';

  const shown = useMemo(() => {
    const q = form.find.trim().toLowerCase();
    const list = q ? options.projects.filter((p) => p.label.toLowerCase().includes(q)) : options.projects;
    const top = list.slice(0, 200);
    // Keep the chosen one in the list while typing.
    const chosen = options.projects.find((p) => p.id === form.projectId);
    return chosen && !top.includes(chosen) ? [chosen, ...top] : top;
  }, [options.projects, form.find, form.projectId]);

  const missing = [
    !form.title.trim() && 'what you worked on',
    !form.activityId && 'activity',
    !form.productId && 'product',
    !todo && !minutes && 'time spent',
    todo && !form.projectId && 'client',
  ].filter(Boolean) as string[];

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaved(null);
    if (missing.length) {
      setError(`Please fill: ${missing.join(', ')}.`);
      return;
    }
    const out = await run(() =>
      send<SaveResult>('POST', '/worklog', {
        date: form.date,
        projectId: form.projectId || null,
        taskId: defaults.taskId ?? null,
        title: form.title.trim(),
        notes: form.notes.trim() || null,
        activityId: form.activityId,
        productId: form.productId,
        minutes: todo ? 0 : minutes,
        qty: Math.max(1, Number(form.qty) || 1),
        statusType: form.statusType,
      }),
    );
    if (!out) return;
    setSaved(out.note ?? (out.entry ? (form.date === today ? "Added to today's MIS" : 'Added to your log') : 'Added to My tasks. Log the time when you start or finish it.'));
    // Keep date, client, activity and product for the next line, like Loop.
    setForm((f) => ({ ...f, title: lockTask ? f.title : '', notes: '', h: '', m: '', qty: '1' }));
    onSaved?.(out);
  }

  const id = (s: string) => `log-${defaults.taskId ?? 'new'}-${s}`;
  return (
    <form onSubmit={save} className="grid gap-4" aria-label="Log your work" noValidate>
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <div className="grid gap-2">
          <FieldLabel htmlFor={id('date')}>Date</FieldLabel>
          <Input id={id('date')} type="date" max={today} required value={form.date} onChange={(e) => set({ date: e.target.value })} />
        </div>
        {lockTask ? null : (
          <div className="grid gap-2">
            <FieldLabel htmlFor={id('project')}>Client / project</FieldLabel>
            <div className="grid gap-2 sm:grid-cols-[12rem_1fr]">
              <Input aria-label="Find a client" placeholder="Type to find a client" value={form.find} onChange={(e) => set({ find: e.target.value })} />
              <NativeSelect id={id('project')} value={form.projectId} onChange={(e) => set({ projectId: e.target.value })}>
                <option value="">No client (internal work)</option>
                {shown.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-2">
        <FieldLabel htmlFor={id('title')}>What did you work on?</FieldLabel>
        <Input id={id('title')} required maxLength={300} placeholder="e.g. On-page fixes for 5 pages" value={form.title} onChange={(e) => set({ title: e.target.value })} readOnly={lockTask} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-2">
          <FieldLabel htmlFor={id('activity')}>Activity</FieldLabel>
          <NativeSelect id={id('activity')} required value={form.activityId} onChange={(e) => set({ activityId: e.target.value })}>
            <option value="">Choose…</option>
            {options.activities.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <FieldLabel htmlFor={id('product')}>Product</FieldLabel>
          <NativeSelect id={id('product')} required value={form.productId} onChange={(e) => set({ productId: e.target.value })}>
            <option value="">Choose…</option>
            {options.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <FieldLabel htmlFor={id('hours')}>Time spent</FieldLabel>
          <div className="grid grid-cols-2 gap-2">
            <NativeSelect id={id('hours')} aria-label="Hours" value={form.h} disabled={todo} onChange={(e) => set({ h: e.target.value })}>
              <option value="">Hours</option>
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {h} h
                </option>
              ))}
            </NativeSelect>
            <NativeSelect aria-label="Minutes" value={form.m} disabled={todo} onChange={(e) => set({ m: e.target.value })}>
              <option value="">Min</option>
              {MINUTES.map((m) => (
                <option key={m} value={m}>
                  {m} m
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
        <div className="grid gap-2">
          <FieldLabel htmlFor={id('qty')}>No. of activities</FieldLabel>
          <Input id={id('qty')} type="number" min={1} max={999} value={form.qty} onChange={(e) => set({ qty: e.target.value })} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-end">
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-[14px] font-medium">Status</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Status">
            {STATUS.filter((s) => !(lockTask && s.id === 'NOT_STARTED')).map((s) => (
              <label
                key={s.id}
                title={s.hint}
                className={`cursor-pointer rounded-full border px-3 py-1.5 text-[14px] ${form.statusType === s.id ? 'border-primary bg-primary text-on-primary' : 'border-border hover:bg-surface-alt'}`}
              >
                <input type="radio" name={id('status')} value={s.id} className="sr-only" checked={form.statusType === s.id} onChange={() => set({ statusType: s.id })} />
                {s.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-2">
          <FieldLabel htmlFor={id('notes')}>Notes (optional)</FieldLabel>
          <Input id={id('notes')} maxLength={2000} placeholder="Links, numbers, blockers…" value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        </div>
      </div>

      {error ? <p className="text-[14px] text-error">{error}</p> : null}
      {saved ? (
        <p className="text-[14px] text-success" role="status">
          {saved}
        </p>
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-muted">{todo ? 'To do goes on My tasks. Log the time when you start or finish it.' : minutes ? `${hrs(minutes)} on this line` : 'One line per piece of work.'}</span>
        <Button type="submit" disabled={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
