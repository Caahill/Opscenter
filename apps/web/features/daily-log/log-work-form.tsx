'use client';
// "Log your work" (PRD 1.5 daily log, Loop parity): one line per piece of work with the time it took.
// Used on the Daily Log page and in the "Add this to your MIS?" pop-up on My tasks. Each question is
// numbered so people know what to fill next; client, work and time stand out. Quick time buttons set
// the time in one click.
import type { MisOptionsView } from '@opshub/shared';
import { Button, Input, NativeSelect, SearchSelect } from '@opshub/ui';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { IconLabel as Label } from '@/components/icon-label';
import { Icon, type IconName } from '@/components/icons';
import { send, useAction } from '@/lib/client';
import { clientOptions } from '@/features/daily-log/client-options';
import { hrs } from '@/features/daily-log/hrs';
import { LOG_DRAFT_KEY, type LogDraft } from '@/features/daily-log/log-draft';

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
/** Each question sits on its own soft tile. */
const TILE = 'grid content-start gap-3 rounded-section bg-surface p-3.5';
/** One click time: 15m, 30m, 1h, 2h, 4h. */
const QUICK = [15, 30, 60, 120, 240];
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
  // What was typed into Ask Ops Hub on Home ("Log 2h on ..."), once. The person still picks the rest.
  useEffect(() => {
    if (lockTask) return;
    const text = window.sessionStorage.getItem(LOG_DRAFT_KEY);
    if (!text) return;
    window.sessionStorage.removeItem(LOG_DRAFT_KEY);
    const d = JSON.parse(text) as LogDraft;
    const total = Math.min(d.minutes, 8 * 60 + 55);
    setForm((f) => ({ ...f, title: d.title || f.title, ...(total ? { h: String(Math.floor(total / 60)), m: String(Math.floor((total % 60) / 5) * 5) } : {}) }));
  }, [lockTask]);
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
  // Question numbers follow the fields shown (no client question in the pop-up).
  const n = (() => {
    const order = ['date', ...(lockTask ? [] : ['project']), 'title', 'activity', 'product', 'time', 'qty', 'status', 'notes'];
    return (k: string) => order.indexOf(k) + 1;
  })();
  return (
    <form onSubmit={save} className="grid gap-4" aria-label="Log your work" noValidate>
      <div className="grid gap-4 md:grid-cols-[minmax(0,285fr)_minmax(0,285fr)_minmax(0,510fr)]">
        <div className={TILE}>
          <Step n={n('date')}>
            <Label icon="calendar" htmlFor={id('date')} required>
              Date
            </Label>
          </Step>
          <Input id={id('date')} type="date" max={today} required value={form.date} onChange={(e) => set({ date: e.target.value })} />
        </div>
        {lockTask ? null : (
          <div className={TILE}>
            <Step n={n('project')} main>
              <Label icon="file" htmlFor={id('project')} required={todo}>
                Client / project
              </Label>
            </Step>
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
        <div className={`${TILE} ${lockTask ? 'md:col-span-2' : ''}`}>
          <Step n={n('title')} main>
            <Label icon="list" htmlFor={id('title')} required>
              What did you work on?
            </Label>
          </Step>
          <Input id={id('title')} required maxLength={300} placeholder="e.g. On-page fixes for 5 pages" value={form.title} onChange={(e) => set({ title: e.target.value })} readOnly={lockTask} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,0.95fr)]">
        <div className={TILE}>
          <Step n={n('activity')}>
            <Label icon="tag" htmlFor={id('activity')} required>
              Activity
            </Label>
          </Step>
          <NativeSelect id={id('activity')} required value={form.activityId} onChange={(e) => set({ activityId: e.target.value })}>
            <option value="">Choose...</option>
            {options.activities.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className={TILE}>
          <Step n={n('product')}>
            <Label icon="box" htmlFor={id('product')} required>
              Product
            </Label>
          </Step>
          <NativeSelect id={id('product')} required value={form.productId} onChange={(e) => set({ productId: e.target.value })}>
            <option value="">Choose...</option>
            {options.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className={TILE}>
          <Step n={n('time')} main>
            <Label icon="clock" htmlFor={id('hours')} required={!todo}>
              Time spent
            </Label>
          </Step>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick time">
            {QUICK.map((q) => {
              const on = minutes === q;
              return (
                <button
                  key={q}
                  type="button"
                  disabled={todo}
                  aria-pressed={on}
                  onClick={() => set({ h: String(Math.floor(q / 60)), m: String(q % 60) })}
                  className={`rounded-full border px-3 py-1 text-[13px] font-semibold tabular-nums transition-colors disabled:opacity-50 ${
                    on ? 'border-primary bg-primary text-on-primary' : 'border-border-strong bg-canvas hover:border-primary hover:bg-surface-alt'
                  }`}
                >
                  {hrs(q)}
                </button>
              );
            })}
          </div>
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
        <div className={TILE}>
          <Step n={n('qty')}>
            <Label icon="hash" htmlFor={id('qty')}>
              No. of activities
            </Label>
          </Step>
          <Input id={id('qty')} type="number" min={1} max={999} value={form.qty} onChange={(e) => set({ qty: e.target.value })} />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <fieldset className={`${TILE} min-w-0`}>
          <legend className="float-left w-full">
            <Step n={n('status')}>
              <Label icon="check">Status</Label>
            </Step>
          </legend>
          <div className="clear-both flex flex-wrap gap-2" role="radiogroup" aria-label="Status">
            {STATUS.map((s) => {
              const on = form.statusType === s.id;
              return (
                <label
                  key={s.id}
                  title={s.hint}
                  className={`flex cursor-pointer items-center min-h-11 gap-1.5 rounded-full border px-4 text-[15px] font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring ${
                    on ? (s.id === 'DONE' ? 'border-success bg-success text-white' : 'border-primary bg-primary text-on-primary') : 'border-border-strong bg-canvas hover:bg-surface-alt'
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
        <div className={TILE}>
          <Step n={n('notes')}>
            <Label icon="note" htmlFor={id('notes')} optional>
              Notes
            </Label>
          </Step>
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


/** Question number before a label. The number is decoration; the label stays the field's name. */
function Step({ n, main = false, children }: { n: number; main?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span
        aria-hidden
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold tabular-nums ${
          main ? 'bg-primary text-on-primary' : 'bg-track text-muted'
        }`}
      >
        {n}
      </span>
      {children}
    </div>
  );
}
