'use client';
// "Log your work" (PRD 1.5 daily log, Loop parity): one line per piece of work with the time it took.
// Used on the Daily Log page and in the "Add this to your MIS?" pop-up on My tasks.
import type { MisOptionsView } from '@opshub/shared';
import { Button, Input, NativeSelect, SearchSelect } from '@opshub/ui';
import { useMemo, useState, type FormEvent } from 'react';
import { IconLabel as Label } from '@/components/icon-label';
import { Icon, type IconName } from '@/components/icons';
import { send, useAction } from '@/lib/client';
import { clientOptions } from '@/features/daily-log/client-options';
import { hrs } from '@/features/daily-log/hrs';

export type LogStatus = 'NOT_STARTED' | 'ACTIVE' | 'DONE';
export interface LogDefaults {
  date: string;
  title?: string;
  projectId?: string | null;
  taskId?: string | null;
  statusType?: LogStatus;
  /** Time to start with, e.g. "Log the last 6h 30m" from My tasks. */
  minutes?: number;
}
interface SaveResult {
  entry: unknown;
  taskId: string | null;
  taskStatus: string | null;
  note: string | null;
}

const HOURS = Array.from({ length: 9 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const STATUS: Array<{ id: LogStatus; label: string; hint: string; icon?: IconName }> = [
  { id: 'ACTIVE', label: 'In progress', hint: 'Worked on it, not finished', icon: 'progress' },
  { id: 'DONE', label: 'Done', hint: 'Finished', icon: 'check' },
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
    projectId: defaults.projectId ?? '',
    title: defaults.title ?? '',
    activityId: '',
    productId: options.defaultProductId ?? '',
    h: defaults.minutes ? String(Math.min(8, Math.floor(defaults.minutes / 60))) : '',
    m: defaults.minutes ? String(Math.floor((defaults.minutes % 60) / 5) * 5) : '',
    qty: '1',
    statusType: defaults.statusType ?? ('DONE' as LogStatus),
    notes: '',
  };
  const [form, setForm] = useState(blank);
  const [saved, setSaved] = useState<string | null>(null);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const minutes = (Number(form.h) || 0) * 60 + (Number(form.m) || 0);
  const todo = form.statusType === 'NOT_STARTED';

  const pickerOptions = useMemo(
    () => [{ value: '', label: 'No client (internal work)' }, ...clientOptions(options.projects)],
    [options.projects],
  );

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
    <form onSubmit={save} className="grid gap-5" aria-label="Log your work" noValidate>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]">
        <div className="grid content-start gap-2">
          <Label icon="calendar" htmlFor={id('date')} required>
            Date
          </Label>
          <Input id={id('date')} type="date" max={today} required value={form.date} onChange={(e) => set({ date: e.target.value })} />
        </div>
        {lockTask ? null : (
          <div className="grid content-start gap-2">
            <Label icon="folder" htmlFor={id('project')} required={todo}>
              Client / project
            </Label>
            <SearchSelect
              id={id('project')}
              options={pickerOptions}
              value={form.projectId}
              onChange={(projectId) => set({ projectId })}
              placeholder="Choose a client..."
              emptyText="No active client matches"
              limit={200}
            />
          </div>
        )}
        <div className={`grid content-start gap-2 ${lockTask ? 'md:col-span-2' : ''}`}>
          <Label icon="list" htmlFor={id('title')} required>
            What did you work on?
          </Label>
          <Input id={id('title')} required maxLength={300} placeholder="e.g. On-page fixes for 5 pages" value={form.title} onChange={(e) => set({ title: e.target.value })} readOnly={lockTask} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid content-start gap-2">
          <Label icon="tag" htmlFor={id('activity')} required>
            Activity
          </Label>
          <NativeSelect id={id('activity')} required value={form.activityId} onChange={(e) => set({ activityId: e.target.value })}>
            <option value="">Choose...</option>
            {options.activities.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid content-start gap-2">
          <Label icon="box" htmlFor={id('product')} required>
            Product
          </Label>
          <NativeSelect id={id('product')} required value={form.productId} onChange={(e) => set({ productId: e.target.value })}>
            <option value="">Choose...</option>
            {options.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid content-start gap-2">
          <Label icon="clock" htmlFor={id('hours')} required={!todo}>
            Time spent
          </Label>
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
        <div className="grid content-start gap-2">
          <Label icon="hash" htmlFor={id('qty')}>
            No. of activities
          </Label>
          <Input id={id('qty')} type="number" min={1} max={999} value={form.qty} onChange={(e) => set({ qty: e.target.value })} />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <fieldset className="grid content-start gap-2">
          <legend className="mb-2">
            <Label icon="check">Status</Label>
          </legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Status">
            {STATUS.map((s) => {
              const on = form.statusType === s.id;
              return (
                <label
                  key={s.id}
                  title={s.hint}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 text-[14px] font-medium transition-colors ${
                    on ? (s.id === 'DONE' ? 'border-success bg-success text-white' : 'border-primary bg-primary text-on-primary') : 'border-border hover:bg-surface-alt'
                  }`}
                >
                  <input type="radio" name={id('status')} value={s.id} className="sr-only" checked={on} onChange={() => set({ statusType: s.id })} />
                  {s.icon ? <Icon name={s.icon} size={16} /> : null}
                  {s.label}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="grid content-start gap-2">
          <Label icon="note" htmlFor={id('notes')} optional>
            Notes
          </Label>
          <Input id={id('notes')} maxLength={2000} placeholder="Links, numbers, blockers..." value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        </div>
      </div>

      {error ? <p className="text-[14px] text-error">{error}</p> : null}
      {saved ? (
        <p className="text-[14px] text-success" role="status">
          {saved}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <span className="text-[13px] text-muted">
          <span className="text-error">*</span> Required
          {todo ? ' · To do goes on My tasks. Log the time when you start or finish it.' : minutes ? ` · ${hrs(minutes)} on this line` : ''}
        </span>
        <Button type="submit" disabled={busy}>
          + {submitLabel}
        </Button>
      </div>
    </form>
  );
}
