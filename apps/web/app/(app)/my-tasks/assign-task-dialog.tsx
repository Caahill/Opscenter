'use client';
// "Assign task" (PRD 1.5 team queue, Loop parity): give a task to a person, or to a whole team's
// queue where the first free person takes it. The API checks task.assign on every request.
import { PRIORITIES, PRIORITY_LABELS, type Priority } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, FieldLabel, Input, NativeSelect, Textarea } from '@opshub/ui';
import { useMemo, useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';
import type { Option } from './task-card';

export interface ProjectOption {
  id: string;
  label: string;
}

export function AssignTaskDialog({ people, teams, projects, meId }: { people: Option[]; teams: Option[]; projects: ProjectOption[]; meId: string }) {
  const { run, error, busy, setError } = useAction();
  const [open, setOpen] = useState(false);
  const blank = { to: `user:${meId}`, projectId: '', find: '', title: '', description: '', priority: 'NORMAL' as Priority, dueDate: '' };
  const [form, setForm] = useState(blank);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  // Thousands of projects after the ClickUp import: filter by typing, then pick.
  const shown = useMemo(() => {
    const q = form.find.trim().toLowerCase();
    const list = q ? projects.filter((p) => p.label.toLowerCase().includes(q)) : projects;
    return list.slice(0, 200);
  }, [projects, form.find]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const [kind, id] = form.to.split(':');
    const ok = await run(() =>
      send('POST', '/tasks', {
        projectId: form.projectId,
        title: form.title.trim(),
        description: form.description.trim() || null,
        priority: form.priority,
        dueDate: form.dueDate || null,
        ...(kind === 'team' ? { teamId: id, queue: true } : { assigneeId: id }),
      }),
    );
    if (ok) {
      setOpen(false);
      setForm(blank);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setError(null); }}>
      <DialogTrigger asChild>
        <Button>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          Assign task
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Assign a task</DialogTitle>
          <DialogDescription>Give it to a person, or to a team: everyone in the team sees it and the first free person takes it.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="grid gap-4" aria-label="Assign a task">
          <div className="grid gap-2">
            <FieldLabel htmlFor="assign-to">Assign to</FieldLabel>
            <NativeSelect id="assign-to" required value={form.to} onChange={(e) => set({ to: e.target.value })}>
              <optgroup label="Team queue (first free person takes it)">
                {teams.map((t) => (
                  <option key={t.id} value={`team:${t.id}`}>
                    {t.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Person">
                {people.map((p) => (
                  <option key={p.id} value={`user:${p.id}`}>
                    {p.id === meId ? `${p.name} (me)` : p.name}
                  </option>
                ))}
              </optgroup>
            </NativeSelect>
          </div>
          <div className="grid gap-2">
            <FieldLabel htmlFor="assign-project">Client / project</FieldLabel>
            <Input aria-label="Find a client or project" placeholder="Type to find a client" value={form.find} onChange={(e) => set({ find: e.target.value })} />
            <NativeSelect id="assign-project" required value={form.projectId} onChange={(e) => set({ projectId: e.target.value })}>
              <option value="">{shown.length ? 'Pick a project' : 'No match'}</option>
              {shown.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-2">
            <FieldLabel htmlFor="assign-title">Task</FieldLabel>
            <Input id="assign-title" required maxLength={200} placeholder="e.g. Fix the issues on the contact form" value={form.title} onChange={(e) => set({ title: e.target.value })} />
          </div>
          <div className="grid gap-2">
            <FieldLabel htmlFor="assign-details">Details or link</FieldLabel>
            <Textarea id="assign-details" rows={3} maxLength={10_000} value={form.description} onChange={(e) => set({ description: e.target.value })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <FieldLabel htmlFor="assign-priority">Priority</FieldLabel>
              <NativeSelect id="assign-priority" value={form.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-2">
              <FieldLabel htmlFor="assign-due">Due date</FieldLabel>
              <Input id="assign-due" type="date" min={new Date().toISOString().slice(0, 10)} value={form.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
            </div>
          </div>
          {error ? <p className="text-[14px] text-error">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy || !form.projectId || !form.title.trim()}>
              Assign task
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
