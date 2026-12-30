'use client';
// One task in the Tasks hub. Status always edits inline; owner, priority and due date edit inline
// for people who may change them (the API checks again on every change).
import { DEPARTMENT_LABELS, dueLabel, PRIORITIES, PRIORITY_LABELS, STATUS_LABELS, STATUS_TYPES, type Priority, type StatusType, type TaskView } from '@opshub/shared';
import { Avatar, Chip, Input, NativeSelect } from '@opshub/ui';
import Link from 'next/link';
import { PriorityChip } from '@/components/chips';
import { send, useAction } from '@/lib/client';
import { formatDate, plural } from '@/lib/format';
import { HUB_GRID } from './hub-grid';

export interface Person {
  id: string;
  name: string;
}

const control = 'min-h-10 py-1 pr-8 pl-3.5 text-[14.5px]';

/** A task named after a web address reads better without https:// and the slash. */
const shortTitle = (title: string | undefined) => {
  const m = /^https?:\/\/(?:www\.)?(\S+?)\/?$/i.exec(title?.trim() ?? '');
  return m ? m[1] : title;
};

export function HubRow({ task, timezone, fullEdit, people }: { task: TaskView; timezone: string; fullEdit: boolean; people: Person[] }) {
  const { run, error, busy } = useAction();
  const update = (body: Record<string, unknown>) => run(() => send('PATCH', `/tasks/${task.id}`, body));
  const today = new Date().toISOString().slice(0, 10);
  const due = task.dueDate ? task.dueDate.slice(0, 10) : '';
  const label = dueLabel(task.dueDate, task.statusType, today);
  const overdue = label?.tone === 'overdue';
  const dueText = label?.text.replace(/^Overdue by (.*)$/, '$1 late');
  // The current owner stays in the list even when they are outside the viewer's assignable people.
  const owners = task.assigneeId && !people.some((p) => p.id === task.assigneeId) ? [{ id: task.assigneeId, name: task.assigneeName ?? 'Someone' }, ...people] : people;
  const extras = [
    task.subtaskCount ? plural(task.subtaskCount, 'subtask') : null,
    task.checklistTotal ? `checklist ${task.checklistDone ?? 0}/${task.checklistTotal}` : null,
  ].filter(Boolean);

  return (
    <li className="px-[22px] py-3" data-testid="hub-task">
      <div className={`${HUB_GRID} flex flex-wrap items-center gap-y-2.5 lg:grid`}>
        <div className="min-w-0 basis-full">
          <Link href={`/tasks/${task.id}`} className="text-[15.5px] font-semibold [overflow-wrap:anywhere] hover:underline">
            {shortTitle(task.title)}
          </Link>
          <p className="truncate text-[14px] text-muted">
            {task.clientName}
            {task.department ? ` · ${DEPARTMENT_LABELS[task.department]}` : ''}
            {extras.length ? ` · ${extras.join(' · ')}` : ''}
            {task.progressPct ? ` · ${task.progressPct}%` : ''}
          </p>
        </div>

        <span className="flex min-w-0 items-center gap-2 max-lg:basis-full">
          {task.assigneeName ? <Avatar name={task.assigneeName} size={26} /> : null}
          {fullEdit ? (
            <NativeSelect aria-label={`Owner of ${task.title}`} className={control} wrapperClassName="flex-1" value={task.assigneeId ?? ''} disabled={busy}
              onChange={(e) => update({ assigneeId: e.target.value || null })}>
              <option value="">No owner</option>
              {owners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <span className="truncate text-[15.5px]">{task.assigneeName ?? <span className="text-muted">No owner</span>}</span>
          )}
        </span>

        <span className="flex min-w-0 flex-col items-start gap-1">
          {fullEdit ? (
            <Input type="date" aria-label={`Due date of ${task.title}`} className={`${control} max-w-[170px] pr-3 ${overdue ? 'text-error' : ''}`} value={due} disabled={busy}
              onChange={(e) => update({ dueDate: e.target.value || null })} />
          ) : null}
          {label && label.tone !== 'later' ? (
            <Chip tone={overdue ? 'danger' : 'warning'}>{dueText}</Chip>
          ) : fullEdit ? null : (
            <span className="text-[15px] text-muted">
              {due ? (
                formatDate(task.dueDate!, timezone)
              ) : (
                <>
                  <span aria-hidden>-</span>
                  <span className="sr-only">No due date</span>
                </>
              )}
            </span>
          )}
        </span>

        {fullEdit ? (
          <NativeSelect aria-label={`Priority of ${task.title}`} className={control} wrapperClassName="max-lg:w-32" value={task.priority ?? 'NORMAL'} disabled={busy}
            onChange={(e) => update({ priority: e.target.value as Priority })}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <span className="text-[15px] text-muted">
            {task.priority && task.priority !== 'NORMAL' ? (
              <PriorityChip priority={task.priority} />
            ) : (
              <>
                <span aria-hidden>-</span>
                <span className="sr-only">{PRIORITY_LABELS.NORMAL} priority</span>
              </>
            )}
          </span>
        )}

        <NativeSelect aria-label={`Status of ${task.title}`} className={control} wrapperClassName="max-lg:w-40" value={task.statusType} disabled={busy}
          onChange={(e) => update({ statusType: e.target.value as StatusType })}>
          {STATUS_TYPES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
      </div>
      {error ? <p className="mt-1 text-[14px] text-error">{error}</p> : null}
    </li>
  );
}
