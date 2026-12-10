'use client';
// "Add task" at the bottom of a status group: title and project, then the task lands in that group.
import { STATUS_LABELS, type StatusType } from '@opshub/shared';
import { Button, Input, NativeSelect } from '@opshub/ui';
import { useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';

export function QuickAdd({ status, projects }: { status: StatusType; projects: Array<{ id: string; label: string }> }) {
  const { run, error, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !projectId) return;
    const done = await run(async () => {
      const created = await send<{ id: string }>('POST', '/tasks', { projectId, title: title.trim() });
      if (status !== 'NOT_STARTED') await send('PATCH', `/tasks/${created.id}`, { statusType: status });
      return true;
    });
    if (done) setTitle('');
  }

  if (!open) {
    return (
      <li className="px-4 py-2">
        <button type="button" className="text-[14px] text-muted hover:text-link" onClick={() => setOpen(true)}>
          + Add task
        </button>
      </li>
    );
  }
  return (
    <li className="px-4 py-2">
      <form className="flex flex-wrap items-center gap-2" onSubmit={save}>
        <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`New ${STATUS_LABELS[status].toLowerCase()} task`} aria-label="Task title" maxLength={200} className="min-h-9 min-w-56 flex-1" />
        <NativeSelect value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project" wrapperClassName="w-72">
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </NativeSelect>
        <Button size="sm" disabled={busy || !title.trim()}>
          Add
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </form>
      {error ? <p className="mt-1 text-[14px] text-error">{error}</p> : null}
    </li>
  );
}
