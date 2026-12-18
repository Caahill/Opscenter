'use client';
// One task on My tasks (PRD 1.5 team queue, Loop parity). What the card offers depends on the tab:
// To do: status and progress, and "Give back" for a task taken from a team queue.
// Team queue: "Take it". I assigned: who has it, and "Hand to" another person or a team.
import { dueLabel, STATUS_LABELS, STATUS_TYPES, type StatusType, type TaskView } from '@opshub/shared';
import { Button, Chip, NativeSelect } from '@opshub/ui';
import Link from 'next/link';
import { PriorityChip } from '@/components/chips';
import { Icon } from '@/components/icons';
import { send, useAction } from '@/lib/client';
import { useMisPrompt } from '@/features/daily-log/mis-prompt';

export type MyTab = 'todo' | 'queue' | 'assigned' | 'done';
export interface Option {
  id: string;
  name: string;
}

const STEPS = [0, 25, 50, 75, 100];
const TONE = { overdue: 'danger', soon: 'warning', later: 'muted', none: 'muted' } as const;
/** Title dot by priority, like Loop. */
const DOT: Record<string, string> = { URGENT: 'bg-error', HIGH: 'bg-warning', NORMAL: 'bg-warning', LOW: 'bg-muted' };
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

export function TaskCard({ task, tab, today, meId, meName = 'You', people = [], teams = [] }: { task: TaskView; tab: MyTab; today: string; meId: string; meName?: string; people?: Option[]; teams?: Option[] }) {
  const { run, error, busy } = useAction();
  const update = (body: Record<string, unknown>) => run(() => send('PATCH', `/tasks/${task.id}`, body));
  const askMis = useMisPrompt();
  // Moving your own task to In progress or Done offers to log the time (Loop "Add this to your MIS?").
  const setStatus = async (statusType: StatusType) => {
    const ok = await update({ statusType });
    if (ok !== undefined && task.projectId && (statusType === 'ACTIVE' || statusType === 'DONE')) {
      askMis({ taskId: task.id, title: task.title ?? 'Task', clientName: task.clientName ?? null, projectId: task.projectId, status: statusType });
    }
  };
  const due = dueLabel(task.dueDate, task.statusType, today);
  const fromSomeoneElse = task.createdById && task.createdById !== meId;
  // Left edge by state, matching the filter dots: red overdue, orange due within 2 days, blue team queue.
  const queued = tab === 'queue' || (!task.assigneeId && Boolean(task.teamId) && task.statusType !== 'DONE' && task.statusType !== 'STOPPED');
  const edge = due?.tone === 'overdue' ? 'border-l-4 border-l-error' : due?.tone === 'soon' ? 'border-l-4 border-l-warning' : queued ? 'border-l-4 border-l-link' : '';

  let who: string;
  if (tab === 'assigned') who = task.assigneeId ? `→ ${task.assigneeName ?? 'Someone'}` : `${task.teamName ?? 'Team'} · waiting`;
  else if (tab === 'queue') who = `From ${task.createdByName ?? 'a colleague'} · ${task.teamName ?? 'your team'}`;
  else who = fromSomeoneElse ? `From ${task.createdByName ?? 'a colleague'}` : `${meName} (own task)`;

  return (
    <li className={`flex flex-col gap-3 rounded-xl border border-border bg-canvas p-4 shadow-card ${edge}`} data-testid="my-task">
      <div className="flex items-start justify-between gap-2">
        <p className="truncate font-mono text-[12px] font-medium tracking-wide text-muted uppercase">{task.clientName ?? 'No client'}</p>
        {due ? <Chip tone={TONE[due.tone]}>{due.text}</Chip> : null}
      </div>
      <div className="min-w-0">
        <p className="flex items-start gap-2">
          <i aria-hidden className={`mt-2 h-2 w-2 shrink-0 rounded-full ${DOT[task.priority ?? 'NORMAL'] ?? 'bg-warning'}`} />
          <Link href={`/tasks/${task.id}`} className="text-[16px] leading-snug font-semibold hover:text-link">
            {task.title}
          </Link>
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-muted">
          <PriorityChip priority={task.priority} />
          {tab !== 'todo' && tab !== 'queue' ? <Chip tone="muted">{task.statusType ? STATUS_LABELS[task.statusType] : ''}</Chip> : null}
        </div>
      </div>

      {tab === 'todo' ? (
        <div className="flex overflow-hidden self-start rounded-md border border-border" role="group" aria-label="Progress">
          {STEPS.map((p) => (
            <Button key={p} type="button" size="sm" variant={task.progressPct === p ? 'default' : 'ghost'} disabled={busy} aria-pressed={task.progressPct === p}
              onClick={() => update({ progressPct: p })} className="h-7 rounded-none border-r border-border px-2 text-[12px] tabular-nums shadow-none last:border-r-0">
              {p}%
            </Button>
          ))}
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-surface-alt pt-3">
        <span className="flex min-w-0 flex-1 items-center gap-2 text-[14px]">
          <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-on-primary">
            {initials((tab === 'assigned' ? task.assigneeName : null) ?? (tab === 'todo' && !fromSomeoneElse ? meName : task.createdByName) ?? '?')}
          </span>
          <span className="truncate text-muted">{who}</span>
        </span>
        {tab === 'todo' ? (
          <>
            <NativeSelect aria-label="Status" wrapperClassName="w-36" className="min-h-9 text-[14px]" value={task.statusType} disabled={busy}
              onChange={(e) => void setStatus(e.target.value as StatusType)}>
              {STATUS_TYPES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </NativeSelect>
            {task.queuedAt ? (
              <Button type="button" size="sm" variant="ghost" disabled={busy} title="Give it back to the team queue" onClick={() => run(() => send('POST', `/tasks/${task.id}/give-back`))}>
                Give back
              </Button>
            ) : null}
          </>
        ) : null}
        <Link href={`/tasks/${task.id}`} aria-label={`Open ${task.title}`} className="flex h-9 w-9 items-center justify-center rounded-md border border-border text-muted hover:bg-surface-alt hover:text-body">
          <Icon name="pencil" size={15} />
        </Link>
      </div>

      {tab === 'queue' ? (
        <div className="border-t border-surface-alt pt-3">
          <Button type="button" disabled={busy} onClick={() => run(() => send('POST', `/tasks/${task.id}/take`))}>
            Take it
          </Button>
        </div>
      ) : null}

      {tab === 'assigned' && task.statusType !== 'DONE' && task.statusType !== 'STOPPED' ? (
        <div className="flex items-center gap-2 border-t border-surface-alt pt-3">
          <NativeSelect aria-label={`Hand ${task.title} to`} wrapperClassName="w-60" className="min-h-9 text-[14px]" value="" disabled={busy}
            onChange={(e) => {
              const [kind, id] = e.target.value.split(':');
              if (id) void run(() => send('POST', `/tasks/${task.id}/reassign`, kind === 'team' ? { teamId: id } : { assigneeId: id }));
            }}>
            <option value="">Hand to someone else…</option>
            <optgroup label="Team queue">
              {teams.map((t) => (
                <option key={t.id} value={`team:${t.id}`}>
                  {t.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Person">
              {people.filter((p) => p.id !== task.assigneeId).map((p) => (
                <option key={p.id} value={`user:${p.id}`}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          </NativeSelect>
        </div>
      ) : null}
      {error ? <p className="text-[14px] text-error">{error}</p> : null}
    </li>
  );
}
