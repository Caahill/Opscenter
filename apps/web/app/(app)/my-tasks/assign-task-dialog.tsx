'use client';
// "Assign task" (PRD 1.5 team queue, Loop parity): give a task to a person, or to a whole team's
// queue where the first free person takes it. Two columns like Loop: what to do on the left, who,
// which client and when on the right. The API checks task.assign on every request.
import { PRIORITIES, PRIORITY_LABELS, type Priority } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, Input, NativeSelect, SearchSelect, Textarea } from '@opshub/ui';
import { useMemo, useState, type FormEvent } from 'react';
import { IconLabel } from '@/components/icon-label';
import { Icon } from '@/components/icons';
import { clientOptions } from '@/features/daily-log/client-options';
import { send, upload, useAction } from '@/lib/client';
import type { Option } from './task-card';

export interface ProjectOption {
  id: string;
  label: string;
}

const MAX_FILE = 25 * 1024 * 1024;
const todayLabel = () => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date());
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function AssignTaskDialog({ people, teams, projects, meId, meName = 'Me' }: { people: Option[]; teams: Option[]; projects: ProjectOption[]; meId: string; meName?: string }) {
  const { run, error, busy, setError } = useAction();
  const [open, setOpen] = useState(false);
  const blank = { to: '', projectId: '', title: '', description: '', remarks: '', status: 'NOT_STARTED', priority: 'NORMAL' as Priority, dueDate: '' };
  const [form, setForm] = useState(blank);
  const [files, setFiles] = useState<File[]>([]);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const projectOptions = useMemo(() => clientOptions(projects), [projects]);
  const toTeam = form.to.startsWith('team:');

  async function save(e: FormEvent) {
    e.preventDefault();
    const missing = [!form.title.trim() && 'task', !form.to && 'assign to', !form.projectId && 'client'].filter(Boolean);
    if (missing.length) return setError(`Please fill: ${missing.join(', ')}.`);
    const big = files.find((f) => f.size > MAX_FILE);
    if (big) return setError(`${big.name} is over 25 MB.`);
    const [kind, id] = form.to.split(':');
    const ok = await run(async () => {
      const task = await send<{ id: string }>('POST', '/tasks', {
        projectId: form.projectId,
        title: form.title.trim(),
        description: form.description.trim() || null,
        priority: form.priority,
        dueDate: form.dueDate || null,
        ...(kind === 'team' ? { teamId: id, queue: true } : { assigneeId: id }),
      });
      if (!toTeam && form.status !== 'NOT_STARTED') await send('PATCH', `/tasks/${task.id}`, { statusType: form.status });
      if (form.remarks.trim()) await send('POST', `/tasks/${task.id}/comments`, { body: form.remarks.trim() });
      for (const f of files) await upload(`/tasks/${task.id}/attachments`, f);
      return true;
    });
    if (ok) {
      setOpen(false);
      setForm(blank);
      setFiles([]);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          Assign task
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Assign a task</DialogTitle>
        </DialogHeader>
        <form onSubmit={save} aria-label="Assign a task" noValidate>
          <div className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
            <div className="grid content-start gap-4">
              <div className="grid gap-2">
                <IconLabel icon="list" htmlFor="assign-title" required>
                  Task
                </IconLabel>
                <Input id="assign-title" autoFocus maxLength={200} placeholder="What needs to be done?" value={form.title} onChange={(e) => set({ title: e.target.value })} />
              </div>
              <div className="grid gap-2">
                <IconLabel icon="note" htmlFor="assign-details" optional>
                  Details or link
                </IconLabel>
                <Textarea id="assign-details" rows={5} maxLength={10_000} placeholder="Brief, page URL, Drive link..." value={form.description} onChange={(e) => set({ description: e.target.value })} />
              </div>
              <div className="grid gap-2">
                <IconLabel icon="box" htmlFor="assign-files" optional>
                  Attachments
                </IconLabel>
                <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-[14px] font-medium hover:bg-surface-alt">
                  <Icon name="box" size={15} /> Attach files
                  <input
                    id="assign-files"
                    type="file"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      setFiles((f) => [...f, ...Array.from(e.target.files ?? [])]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {files.length ? (
                  <ul className="grid gap-1 text-[13px]">
                    {files.map((f, i) => (
                      <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-md bg-surface-alt px-2 py-1">
                        <span className="truncate">{f.name}</span>
                        <button type="button" className="text-muted hover:text-error" aria-label={`Remove ${f.name}`} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}>
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[12px] text-muted">Up to 25 MB each.</p>
                )}
              </div>
              <div className="grid gap-2">
                <IconLabel icon="note" htmlFor="assign-remarks" optional>
                  Remarks
                </IconLabel>
                <Input id="assign-remarks" maxLength={2000} placeholder="Any update or note" value={form.remarks} onChange={(e) => set({ remarks: e.target.value })} />
              </div>
            </div>

            <div className="grid content-start gap-4 rounded-xl bg-surface-alt/60 p-4">
              <div className="grid gap-2">
                <IconLabel icon="tag" htmlFor="assign-to" required>
                  Assign to
                </IconLabel>
                <NativeSelect id="assign-to" value={form.to} onChange={(e) => set({ to: e.target.value })}>
                  <option value="">Choose a person or team...</option>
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
                <IconLabel icon="folder" htmlFor="assign-project" required>
                  Client / project
                </IconLabel>
                <SearchSelect
                  id="assign-project"
                  options={projectOptions}
                  value={form.projectId}
                  onChange={(v) => set({ projectId: v })}
                  placeholder="Choose a client..."
                  emptyText="No active client matches"
                  limit={200}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <IconLabel icon="check" htmlFor="assign-status">
                    Status
                  </IconLabel>
                  <NativeSelect id="assign-status" value={toTeam ? 'NOT_STARTED' : form.status} disabled={toTeam} onChange={(e) => set({ status: e.target.value })}>
                    <option value="NOT_STARTED">To do</option>
                    <option value="ACTIVE">In progress</option>
                  </NativeSelect>
                </div>
                <div className="grid gap-2">
                  <IconLabel icon="hash" htmlFor="assign-priority">
                    Priority
                  </IconLabel>
                  <NativeSelect id="assign-priority" value={form.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {PRIORITY_LABELS[p]}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>
              <div className="grid gap-2">
                <IconLabel icon="tag">Assigned by</IconLabel>
                <p className="rounded-md border border-border bg-canvas px-3 py-2 text-[14px]">{meName}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <IconLabel icon="calendar">Assigned on</IconLabel>
                  <p className="rounded-md border border-border bg-canvas px-3 py-2 text-[14px]">{todayLabel()}</p>
                </div>
                <div className="grid gap-2">
                  <IconLabel icon="calendar" htmlFor="assign-due">
                    Due date
                  </IconLabel>
                  <Input id="assign-due" type="date" min={localToday()} value={form.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
                </div>
              </div>
            </div>
          </div>
          {error ? <p className="mt-4 text-[14px] text-error">{error}</p> : null}
          <DialogFooter className="mt-5 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Assign task
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
