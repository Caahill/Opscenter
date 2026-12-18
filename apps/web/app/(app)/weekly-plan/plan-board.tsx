'use client';
// Weekly Plan board (PRD 1.5 weekly plan, Loop parity): a column per working day plus "Any day this
// week". "Add priority" at the top is the main action; "Add here" under a day plans work straight into
// it. Today has a strong border and past days are faded. Click a card to change it; drag it to move it.
import type { PlanItemView } from '@opshub/shared';
import { Button, Chip, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input, NativeSelect, SearchSelect } from '@opshub/ui';
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import { IconLabel } from '@/components/icon-label';
import { Icon } from '@/components/icons';
import { clientOptions } from '@/features/daily-log/client-options';
import { send, useAction } from '@/lib/client';
import { AssignNext, type Opt, type ProjectOpt } from './plan-controls';
import { flag } from './plan-format';

type Status = 'NOT_STARTED' | 'ACTIVE' | 'DONE';
const STATUS: Array<[Status, string]> = [
  ['NOT_STARTED', 'To do'],
  ['ACTIVE', 'In progress'],
  ['DONE', 'Done'],
];
const NONE = '__none';
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const at = (d: string) => new Date(`${d}T00:00:00.000Z`);

type Editing = { mode: 'add'; day: string | null; title?: string } | { mode: 'edit'; item: PlanItemView } | null;

export function PlanBoard({
  weekOf,
  days,
  lastDay,
  today,
  items,
  editable,
  over,
  projects,
  teams,
  people,
  webTeam,
  canAssign,
}: {
  weekOf: string;
  days: string[];
  lastDay: string;
  today: string;
  items: PlanItemView[];
  editable: boolean;
  over: boolean;
  projects: ProjectOpt[];
  teams: Opt[];
  people: Opt[];
  webTeam: Opt | null;
  canAssign: boolean;
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [quick, setQuick] = useState('');
  const { run, error } = useAction();

  const move = (id: string, day: string | null) => {
    const it = items.find((i) => i.id === id);
    if (!it || it.day === day) return;
    void run(() => send('PATCH', `/plan-items/${id}`, { day }));
  };
  const dropProps = (key: string, day: string | null) =>
    editable
      ? {
          onDragOver: (e: React.DragEvent) => {
            e.preventDefault();
            setDragOver(key);
          },
          onDragLeave: () => setDragOver((k) => (k === key ? null : k)),
          onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            setDragOver(null);
            move(e.dataTransfer.getData('text/plain'), day);
          },
        }
      : {};

  const card = (it: PlanItemView) => (
    <PlanCard key={it.id} it={it} over={over} editable={editable} onOpen={() => setEditing({ mode: 'edit', item: it })} teams={teams} people={people} webTeam={webTeam} canAssign={canAssign} />
  );
  // Today and later days get "Add here"; a past day of this week keeps a quiet "+ Add".
  const addButton = (day: string | null) =>
    editable ? (
      day === null || day >= today ? (
        <button
          type="button"
          onClick={() => setEditing({ mode: 'add', day })}
          className="mt-1 flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-primary/50 bg-canvas py-2 text-[13px] font-semibold text-primary hover:border-primary hover:bg-surface-alt"
        >
          + Add here
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setEditing({ mode: 'add', day })}
          className="mt-1 flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-border py-2 text-[13px] font-medium text-muted hover:border-primary hover:text-body"
        >
          + Add
        </button>
      )
    ) : null;
  const anyDay = items.filter((i) => !i.day);
  // "Add priority" puts it on today when today is in this week, otherwise on any day.
  const quickDay = days.includes(today) ? today : null;
  const startQuick = (e: FormEvent) => {
    e.preventDefault();
    setEditing({ mode: 'add', day: quickDay, title: quick.trim() });
    setQuick('');
  };

  return (
    <>
      {editable ? (
        <form onSubmit={startQuick} aria-label="Quick add" className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-alt p-2">
          <Input
            aria-label="New priority"
            maxLength={300}
            placeholder="What is your next priority? e.g. 20 backlinks for the blog pages"
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
            className="min-w-56 flex-1 bg-canvas"
          />
          <Button type="submit" size="lg">
            + Add priority
          </Button>
        </form>
      ) : null}
      {error ? <p className="mb-3 text-[14px] text-error">{error}</p> : null}
      <section aria-label="Your week" className="grid gap-3 md:grid-cols-3 xl:grid-cols-[repeat(var(--cols),minmax(0,1fr))]" style={{ ['--cols' as string]: days.length }}>
        {days.map((d) => {
          const list = items.filter((i) => i.day === d);
          const isToday = d === today;
          const isPast = d < today;
          return (
            <div
              key={d}
              data-testid="plan-day"
              aria-label={`${weekday.format(at(d))} ${dayMonth.format(at(d))}`}
              aria-current={isToday ? 'date' : undefined}
              className={`flex min-h-64 flex-col gap-2 rounded-xl p-2 transition-colors ${isToday ? 'border-2 border-primary shadow-card' : 'border border-border'} ${isPast ? 'opacity-60' : ''} ${dragOver === d ? 'bg-surface-alt' : 'bg-surface'}`}
              {...dropProps(d, d)}
            >
              <div className="flex items-start justify-between border-b border-border px-1 pb-2">
                <div>
                  <p className={`font-mono text-[11px] font-medium tracking-wide uppercase ${isToday ? 'text-primary' : 'text-muted'}`}>{isToday ? 'Today' : weekday.format(at(d))}</p>
                  <p className="text-[22px] leading-tight font-semibold tabular-nums">
                    {at(d).getUTCDate()} <span className="text-[14px] font-normal text-muted">{dayMonth.format(at(d)).split(' ')[1]}</span>
                  </p>
                </div>
                {list.length ? (
                  <span className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[12px] font-semibold ${isToday ? 'bg-primary text-on-primary' : 'border border-border text-muted'}`}>{list.length}</span>
                ) : null}
              </div>
              {list.length ? <ul className="flex flex-col gap-2">{list.map(card)}</ul> : <p className="flex flex-1 items-center justify-center py-6 text-[13px] text-muted">{isPast ? 'Nothing planned' : 'Free day'}</p>}
              {addButton(d)}
            </div>
          );
        })}
      </section>

      <section
        aria-label="Any day this week"
        className={`mt-4 rounded-xl border p-3 transition-colors ${dragOver === 'any' ? 'border-dashed border-primary bg-surface-alt' : 'border-border bg-surface'}`}
        {...dropProps('any', null)}
      >
        <p className="text-[14px] font-semibold">
          Any day this week <span className="font-normal text-muted">· due {weekday.format(at(lastDay))} {dayMonth.format(at(lastDay))}</span>
        </p>
        <p className="mb-2 text-[13px] text-muted">For work with no fixed day. Do it any time before the week ends.</p>
        {anyDay.length ? (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{anyDay.map(card)}</ul>
        ) : (
          <p className="flex items-center gap-2 rounded-lg bg-surface-alt px-3 py-2 text-[13px] text-muted">
            <Icon name="calendar" size={16} />
            Nothing here yet.{editable ? ' Drag a card here, or add one below.' : ''}
          </p>
        )}
        <div className="mt-2 max-w-60">{addButton(null)}</div>
      </section>

      {editing ? <PlanItemDialog key={editing.mode === 'edit' ? editing.item.id : `add-${editing.day}`} editing={editing} weekOf={weekOf} days={days} projects={projects} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

function PlanCard({
  it,
  over,
  editable,
  onOpen,
  teams,
  people,
  webTeam,
  canAssign,
}: {
  it: PlanItemView;
  over: boolean;
  editable: boolean;
  onOpen: () => void;
  teams: Opt[];
  people: Opt[];
  webTeam: Opt | null;
  canAssign: boolean;
}) {
  const done = it.statusType === 'DONE';
  const wip = it.statusType === 'ACTIVE';
  const f = flag(it, over);
  const stripe = done ? 'border-l-success bg-success/5' : it.state === 'missed' ? 'border-l-error' : it.clientName ? 'border-l-link' : 'border-l-border';
  return (
    <li
      data-testid="plan-item"
      draggable={editable}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', it.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className={`rounded-lg border border-l-[3px] border-border bg-canvas shadow-card ${stripe} ${editable ? 'cursor-pointer hover:border-border-strong' : ''}`}
    >
      <div
        role={editable ? 'button' : undefined}
        tabIndex={editable ? 0 : undefined}
        aria-label={editable ? `Change ${it.title}` : undefined}
        onClick={editable ? onOpen : undefined}
        onKeyDown={(e) => {
          if (editable && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onOpen();
          }
        }}
        className="flex flex-col gap-1.5 p-2.5"
      >
        <p className="flex items-center gap-1.5 truncate font-mono text-[11px] font-medium tracking-wide text-muted uppercase">
          <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${done ? 'bg-success' : it.clientName ? 'bg-link' : 'bg-muted'}`} />
          {it.clientName ?? 'No client'}
        </p>
        <p className={`text-[14px] leading-snug font-medium ${done ? 'text-muted' : ''}`}>{it.title}</p>
        <div className="flex flex-wrap items-center gap-1">
          {done ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-success px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-success uppercase">✓ Done</span>
          ) : (
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${wip ? 'bg-warning/15 text-warning' : 'bg-surface-alt text-muted'}`}>
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
              {wip ? 'In progress' : 'To do'}
            </span>
          )}
          {f && !(wip && f.text === 'In progress') ? <Chip tone={f.tone}>{f.text}</Chip> : null}
        </div>
      </div>
      {it.handoff ? (
        <Link href={`/tasks/${it.handoff.taskId}`} className="block px-2.5 pb-2.5 text-[13px] text-link hover:underline">
          → {it.handoff.toName} · {it.handoff.waiting ? 'in queue' : it.handoff.statusType.replace(/_/g, ' ').toLowerCase()}
        </Link>
      ) : editable && done && it.projectId && canAssign ? (
        <div className="px-2.5 pb-2.5">
          <AssignNext item={it} teams={teams} people={people} defaultTeamId={webTeam?.id ?? ''} defaultLabel={webTeam ? `Assign to ${webTeam.name.replace(/\s*team$/i, '')}` : 'Assign next step'} />
        </div>
      ) : null}
    </li>
  );
}

function PlanItemDialog({ editing, weekOf, days, projects, onClose }: { editing: NonNullable<Editing>; weekOf: string; days: string[]; projects: ProjectOpt[]; onClose: () => void }) {
  const item = editing.mode === 'edit' ? editing.item : null;
  const { run, busy, error, setError } = useAction();
  const [title, setTitle] = useState(item?.title ?? (editing.mode === 'add' ? (editing.title ?? '') : ''));
  const [client, setClient] = useState(item ? (item.projectId ?? NONE) : '');
  const [day, setDay] = useState<string | null>(item ? item.day : editing.mode === 'add' ? editing.day : null);
  const [status, setStatus] = useState<Status>(item && STATUS.some(([s]) => s === item.statusType) ? (item.statusType as Status) : 'NOT_STARTED');
  const pickerOptions = useMemo(() => [{ value: NONE, label: 'No client (internal work)' }, ...clientOptions(projects)], [projects]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError('Write what you will work on.');
    if (!item && !client) return setError('Choose a client, or "No client (internal work)".');
    const ok = await run(async () => {
      if (item) {
        const body: Record<string, unknown> = {};
        if (title.trim() !== item.title) body.title = title.trim();
        if (day !== item.day) body.day = day;
        if (status !== item.statusType) body.statusType = status;
        if (Object.keys(body).length) await send('PATCH', `/plan-items/${item.id}`, body);
        return true;
      }
      const created = await send<PlanItemView>('POST', '/plan-items', { weekOf, day, projectId: client === NONE ? null : client, title: title.trim() });
      if (status !== 'NOT_STARTED') await send('PATCH', `/plan-items/${created.id}`, { statusType: status });
      return true;
    });
    if (ok) onClose();
  }

  async function remove() {
    if (!item) return;
    if (!window.confirm(`Remove "${item.title}" from your plan?${item.taskId ? ' Its To do goes too if you have not started it.' : ''}`)) return;
    const ok = await run(() => send('DELETE', `/plan-items/${item.id}`));
    if (ok !== undefined) onClose();
  }

  return (
    <Dialog open onOpenChange={(v) => (v ? null : onClose())}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item ? (item.clientName ?? 'No client') : `Plan your work${day ? ` · ${weekday.format(at(day))}, ${dayMonth.format(at(day))}` : ' · any day this week'}`}</DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="grid gap-4" aria-label={item ? 'Change priority' : 'Add a priority'}>
          {item ? (
            item.taskId ? (
              <Link href={`/tasks/${item.taskId}`} className="text-[14px] text-link hover:underline">
                Open the To do task
              </Link>
            ) : null
          ) : (
            <div className="grid gap-2">
              <IconLabel icon="folder" htmlFor="plan-client" required>
                Client / project
              </IconLabel>
              <SearchSelect id="plan-client" options={pickerOptions} value={client} onChange={setClient} placeholder="Choose a client..." emptyText="No active client matches" limit={200} />
              <p className="text-[13px] text-muted">A priority with a client also goes on My tasks as your To do, due on its day.</p>
            </div>
          )}
          <div className="grid gap-2">
            <IconLabel icon="list" htmlFor="plan-work" required>
              {item ? 'Work' : 'What will you work on?'}
            </IconLabel>
            <Input id="plan-work" autoFocus maxLength={300} placeholder="e.g. 20 backlinks for the blog pages" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-2">
              <IconLabel icon="calendar">Day</IconLabel>
            </legend>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="group" aria-label="Day">
              {days.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={day === d}
                  onClick={() => setDay(day === d ? null : d)}
                  className={`rounded-lg border px-2 py-2 text-center ${day === d ? 'border-primary bg-primary text-on-primary' : 'border-border hover:bg-surface-alt'}`}
                >
                  <span className="block text-[14px] font-semibold">{weekday.format(at(d))}</span>
                  <span className={`block text-[12px] ${day === d ? 'opacity-80' : 'text-muted'}`}>{dayMonth.format(at(d))}</span>
                </button>
              ))}
            </div>
            <p className="text-[13px] text-muted">Pick one day, or none for &quot;any day this week&quot;.</p>
          </fieldset>
          {item ? (
            <>
          <div className="grid gap-2">
            <IconLabel icon="check" htmlFor="plan-status">
              Status
            </IconLabel>
            <NativeSelect id="plan-status" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
              {STATUS.map(([s, l]) => (
                <option key={s} value={s}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </div>
            </>
          ) : null}
          {error ? <p className="text-[14px] text-error">{error}</p> : null}
          <DialogFooter className="flex-row items-center justify-between border-t border-border pt-4 sm:justify-between">
            {item ? (
              <Button type="button" variant="ghost" disabled={busy} onClick={() => void remove()}>
                <Icon name="trash" size={16} /> Remove
              </Button>
            ) : (
              <span />
            )}
            <span className="flex gap-2">
              {item ? null : (
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
              )}
              <Button type="submit" disabled={busy}>
                {item ? 'Save' : 'Add to plan'}
              </Button>
            </span>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
