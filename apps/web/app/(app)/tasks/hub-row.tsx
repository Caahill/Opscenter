'use client';
// One task in the Tasks hub. Status always edits inline; owner, priority and due date edit inline
// for people who may change them (the API checks again on every change).
import { DEPARTMENT_LABELS, dueLabel, PRIORITIES, PRIORITY_LABELS, STATUS_LABELS, STATUS_TYPES, type Priority, type StatusType, type TaskView } from '@opshub/shared';
import { Input, NativeSelect } from '@opshub/ui';
import Link from 'next/link';
import { PriorityChip } from '@/components/chips';
import { send, useAction } from '@/lib/client';
import { formatDate, plural } from '@/lib/format';

export interface Person {
  id: string;
  name: string;
}

const control = 'min-h-9 rounded-md border border-border bg-canvas px-2 text-[14px]';

export function HubRow({ task, timezone, fullEdit, people }: { task: TaskView; timezone: string; fullEdit: boolean; people: Person[] }) {
  const { run, error, busy } = useAction();
  const update = (body: Record<string, unknown>) => run(() => send('PATCH', `/tasks/${task.id}`, body));
  const today = new Date().toISOString().slice(0, 10);
  const due = task.dueDate ? task.dueDate.slice(0, 10) : '';
  const closed = task.statusType === 'DONE' || task.statusType === 'STOPPED';
  const overdue = due !== '' && due < today && !closed;
  // Left edge, as in the colour key on the page: red late, orange due soon, blue team queue, green done.
  const soon = !overdue && dueLabel(task.dueDate, task.statusType, today)?.tone === 'soon';
  const queued = !closed && !task.assigneeId && Boolean(task.teamId);
  const edge = task.statusType === 'DONE' ? 'border-l-success' : overdue ? 'border-l-error' : soon ? 'border-l-warning' : queued ? 'border-l-link' : 'border-l-transparent';
  // The current owner stays in the list even when they are outside the viewer's assignable people.
  const owners = task.assigneeId && !people.some((p) => p.id === task.assigneeId) ? [{ id: task.assigneeId, name: task.assigneeName ?? 'Someone' }, ...people] : people;
  const extras = [
    task.subtaskCount ? plural(task.subtaskCount, 'subtask') : null,
    task.checklistTotal ? `checklist ${task.checklistDone ?? 0}/${task.checklistTotal}` : null,
  ].filter(Boolean);

  return (
    <li className={`border-l-4 px-4 py-2.5 ${edge}`} data-testid="hub-task">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <Link href={`/tasks/${task.id}`} className="font-semibold hover:text-link">
            {task.title}
          </Link>
          <p className="truncate font-mono text-[12px] text-muted">
            {task.clientName}
            {task.department ? ` · ${DEPARTMENT_LABELS[task.department]}` : ''}
            {extras.length ? ` · ${extras.join(' · ')}` : ''}
            {task.progressPct ? ` · ${task.progressPct}%` : ''}
          </p>
        </div>

        {fullEdit ? (
          <NativeSelect aria-label={`Owner of ${task.title}`} className={control} wrapperClassName="w-40" value={task.assigneeId ?? ''} disabled={busy}
            onChange={(e) => update({ assigneeId: e.target.value || null })}>
            <option value="">No owner</option>
            {owners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <span className="w-40 truncate text-[14px] text-muted">{task.assigneeName ?? 'No owner'}</span>
        )}

        {fullEdit ? (
          <Input type="date" aria-label={`Due date of ${task.title}`} className={`${control} w-40 ${overdue ? 'text-error' : ''}`} value={due} disabled={busy}
            onChange={(e) => update({ dueDate: e.target.value || null })} />
        ) : (
          <span className={`w-40 text-[14px] ${overdue ? 'text-error' : 'text-muted'}`}>{due ? formatDate(task.dueDate!, timezone) : 'No due date'}</span>
        )}

        {fullEdit ? (
          <NativeSelect aria-label={`Priority of ${task.title}`} className={control} wrapperClassName="w-28" value={task.priority ?? 'NORMAL'} disabled={busy}
            onChange={(e) => update({ priority: e.target.value as Priority })}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <span className="w-28">
            <PriorityChip priority={task.priority} />
          </span>
        )}

        <NativeSelect aria-label={`Status of ${task.title}`} className={control} wrapperClassName="w-44" value={task.statusType} disabled={busy}
          onChange={(e) => update({ statusType: e.target.value as StatusType })}>
          {STATUS_TYPES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
      </div>
      {overdue ? <p className="mt-1 text-[12px] text-error">Overdue</p> : null}
      {error ? <p className="mt-1 text-[14px] text-error">{error}</p> : null}
    </li>
  );
}
