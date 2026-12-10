'use client';
// Weekly Plan controls (PRD 1.5 weekly plan, Loop parity): add a priority, change its status or day,
// remove it, carry last week's over, and "Assign to Web" once your part is done.
import type { PlanItemView } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FieldLabel, Input, NativeSelect, Textarea } from '@opshub/ui';
import { useMemo, useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';
import { fmtDay } from './plan-format';

export interface Opt {
  id: string;
  name: string;
}
export interface ProjectOpt {
  id: string;
  label: string;
}


export function AddPriority({ weekOf, days, projects }: { weekOf: string; days: string[]; projects: ProjectOpt[] }) {
  const { run, error, busy, setError } = useAction();
  const blank = { title: '', find: '', projectId: '', day: '' };
  const [f, setF] = useState(blank);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const shown = useMemo(() => {
    const q = f.find.trim().toLowerCase();
    const list = (q ? projects.filter((p) => p.label.toLowerCase().includes(q)) : projects).slice(0, 200);
    const chosen = projects.find((p) => p.id === f.projectId);
    return chosen && !list.includes(chosen) ? [chosen, ...list] : list;
  }, [projects, f.find, f.projectId]);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!f.title.trim()) return setError('Write the priority first.');
    const ok = await run(() => send('POST', '/plan-items', { weekOf, day: f.day || null, projectId: f.projectId || null, title: f.title.trim() }));
    if (ok) setF((x) => ({ ...blank, projectId: x.projectId, day: x.day }));
  }

  return (
    <form onSubmit={add} className="grid gap-3" aria-label="Add a priority">
      <div className="grid gap-3 lg:grid-cols-[1fr_1fr_12rem_auto] lg:items-end">
        <div className="grid gap-2">
          <FieldLabel htmlFor="plan-title">Priority</FieldLabel>
          <Input id="plan-title" maxLength={300} placeholder="e.g. 20 backlinks for the blog pages" value={f.title} onChange={(e) => set({ title: e.target.value })} />
        </div>
        <div className="grid gap-2">
          <FieldLabel htmlFor="plan-project">Client / project</FieldLabel>
          <div className="grid gap-2 sm:grid-cols-[9rem_1fr]">
            <Input aria-label="Find a client" placeholder="Find a client" value={f.find} onChange={(e) => set({ find: e.target.value })} />
            <NativeSelect id="plan-project" value={f.projectId} onChange={(e) => set({ projectId: e.target.value })}>
              <option value="">No client</option>
              {shown.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
        <div className="grid gap-2">
          <FieldLabel htmlFor="plan-day">Day</FieldLabel>
          <NativeSelect id="plan-day" value={f.day} onChange={(e) => set({ day: e.target.value })}>
            <option value="">Any day this week</option>
            {days.map((d) => (
              <option key={d} value={d}>
                {fmtDay(d)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" disabled={busy}>
          Add priority
        </Button>
      </div>
      <p className="text-[13px] text-muted">A priority with a client also goes on My tasks as your To do, due on its day (or the last working day).</p>
      {error ? <p className="text-[14px] text-error">{error}</p> : null}
    </form>
  );
}

export function CarryOver({ weekOf, count }: { weekOf: string; count: number }) {
  const { run, busy, error } = useAction();
  return (
    <span className="inline-flex items-center gap-2">
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => run(() => send('POST', '/me/plan/carry-over', { weekOf }))}>
        Carry over {count} from last week
      </Button>
      {error ? <span className="text-[13px] text-error">{error}</span> : null}
    </span>
  );
}

const STATUS = [
  ['NOT_STARTED', 'To do'],
  ['ACTIVE', 'In progress'],
  ['DONE', 'Done'],
] as const;

/** Status, day and remove for one of your own priorities. */
export function ItemControls({ item, days, editable }: { item: PlanItemView; days: string[]; editable: boolean }) {
  const { run, busy, error } = useAction();
  const patch = (body: object) => run(() => send('PATCH', `/plan-items/${item.id}`, body));
  const known = STATUS.some(([s]) => s === item.statusType);
  if (!editable) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <NativeSelect aria-label={`Status of ${item.title}`} wrapperClassName="w-36" className="min-h-8 text-[13px]" value={item.statusType} disabled={busy} onChange={(e) => void patch({ statusType: e.target.value })}>
        {!known ? <option value={item.statusType}>{item.statusType.replace(/_/g, ' ').toLowerCase()}</option> : null}
        {STATUS.map(([s, l]) => (
          <option key={s} value={s}>
            {l}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect aria-label={`Day for ${item.title}`} wrapperClassName="w-36" className="min-h-8 text-[13px]" value={item.day ?? ''} disabled={busy} onChange={(e) => void patch({ day: e.target.value || null })}>
        <option value="">Any day</option>
        {days.map((d) => (
          <option key={d} value={d}>
            {fmtDay(d)}
          </option>
        ))}
      </NativeSelect>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={busy}
        aria-label={`Remove ${item.title}`}
        onClick={() => {
          if (window.confirm(`Remove "${item.title}" from your plan?${item.taskId ? ' Its To do goes too if you have not started it.' : ''}`)) void run(() => send('DELETE', `/plan-items/${item.id}`));
        }}
      >
        Remove
      </Button>
      {error ? <span className="w-full text-[13px] text-error">{error}</span> : null}
    </div>
  );
}

/** Loop "Assign to Web": the next step of a finished priority, to a team queue (Web first) or a person. */
export function AssignNext({ item, teams, people, defaultTeamId, defaultLabel }: { item: PlanItemView; teams: Opt[]; people: Opt[]; defaultTeamId: string; defaultLabel: string }) {
  const { run, busy, error, setError } = useAction();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(defaultTeamId ? `team:${defaultTeamId}` : '');
  const [title, setTitle] = useState(item.title);
  const [details, setDetails] = useState('');

  async function save(e: FormEvent) {
    e.preventDefault();
    const [kind, id] = to.split(':');
    if (!id) return setError('Pick a team or a person.');
    const ok = await run(() => send('POST', `/plan-items/${item.id}/handoff`, { ...(kind === 'team' ? { teamId: id } : { assigneeId: id }), title: title.trim(), description: details.trim() || null }));
    if (ok) setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setError(null); }}>
      <Button type="button" size="sm" onClick={() => setOpen(true)}>
        {defaultLabel}
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Hand on the next step</DialogTitle>
          <DialogDescription>{item.clientName ?? 'No client'} · your part is done. Send the next step to a team queue, where the first free person takes it, or to one person.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="grid gap-4" aria-label="Hand on the next step">
          <div className="grid gap-2">
            <FieldLabel htmlFor={`to-${item.id}`}>Send to</FieldLabel>
            <NativeSelect id={`to-${item.id}`} value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Pick…</option>
              <optgroup label="Team queue">
                {teams.map((t) => (
                  <option key={t.id} value={`team:${t.id}`}>
                    {t.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Person">
                {people.map((p) => (
                  <option key={p.id} value={`user:${p.id}`}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            </NativeSelect>
          </div>
          <div className="grid gap-2">
            <FieldLabel htmlFor={`title-${item.id}`}>Task</FieldLabel>
            <Input id={`title-${item.id}`} maxLength={200} required value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <FieldLabel htmlFor={`details-${item.id}`}>Details or link</FieldLabel>
            <Textarea id={`details-${item.id}`} rows={3} value={details} onChange={(e) => setDetails(e.target.value)} />
          </div>
          {error ? <p className="text-[14px] text-error">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy || !title.trim()}>
              Send
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
