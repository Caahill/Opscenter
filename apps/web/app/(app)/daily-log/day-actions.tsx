'use client';
// Small actions on the Daily Log: change or remove an entry, mark a day as leave or half day, undo it.
import type { WorkLogView } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input, NativeSelect } from '@opshub/ui';
import { useState, type FormEvent } from 'react';
import { IconLabel } from '@/components/icon-label';
import { Icon } from '@/components/icons';
import { send, useAction } from '@/lib/client';

/** Pencil on a logged line: change what it was, the time, the status or the notes; or remove it. */
export function EditEntry({ entry }: { entry: WorkLogView }) {
  const [open, setOpen] = useState(false);
  const { run, busy, error, setError } = useAction();
  const [title, setTitle] = useState(entry.title);
  const [h, setH] = useState(String(Math.floor(entry.minutes / 60)));
  const [m, setM] = useState(String(entry.minutes % 60));
  const [status, setStatus] = useState(entry.statusType === 'ACTIVE' ? 'ACTIVE' : 'DONE');
  const [notes, setNotes] = useState(entry.notes ?? '');

  async function save(e: FormEvent) {
    e.preventDefault();
    const minutes = Number(h) * 60 + Number(m);
    if (!title.trim()) return setError('Write what you worked on.');
    if (!minutes) return setError('Add the time spent.');
    const body: Record<string, unknown> = {};
    if (title.trim() !== entry.title) body.title = title.trim();
    if (minutes !== entry.minutes) body.minutes = minutes;
    if (status !== entry.statusType) body.statusType = status;
    if ((notes.trim() || null) !== (entry.notes ?? null)) body.notes = notes.trim() || null;
    const ok = await run(async () => {
      if (Object.keys(body).length) await send('PATCH', `/worklog/${entry.id}`, body);
      return true;
    });
    if (ok) setOpen(false);
  }
  async function remove() {
    if (!window.confirm(`Remove "${entry.title}" from your log?`)) return;
    const ok = await run(async () => {
      await send('DELETE', `/worklog/${entry.id}`);
      return true;
    });
    if (ok) setOpen(false);
  }

  return (
    <>
      <Button type="button" size="sm" variant="ghost" aria-label={`Change "${entry.title}"`} onClick={() => setOpen(true)}>
        <Icon name="pencil" size={16} />
      </Button>
      {open ? (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{entry.clientName ?? 'No client'}</DialogTitle>
            </DialogHeader>
            <form onSubmit={save} className="grid gap-4" aria-label="Change log entry">
              <div className="grid gap-2">
                <IconLabel icon="list" htmlFor="edit-title" required>
                  What did you work on?
                </IconLabel>
                <Input id="edit-title" maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <IconLabel icon="clock" htmlFor="edit-h" required>
                    Time spent
                  </IconLabel>
                  <div className="flex gap-2">
                    <NativeSelect id="edit-h" aria-label="Hours" value={h} onChange={(e) => setH(e.target.value)}>
                      {Array.from({ length: 9 }, (_, i) => (
                        <option key={i} value={i}>
                          {i} h
                        </option>
                      ))}
                    </NativeSelect>
                    <NativeSelect aria-label="Minutes" value={m} onChange={(e) => setM(e.target.value)}>
                      {Array.from({ length: 12 }, (_, i) => i * 5).map((x) => (
                        <option key={x} value={x}>
                          {x} min
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </div>
                <div className="grid gap-2">
                  <IconLabel icon="check" htmlFor="edit-status">
                    Status
                  </IconLabel>
                  <NativeSelect id="edit-status" value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="ACTIVE">In progress</option>
                    <option value="DONE">Done</option>
                  </NativeSelect>
                </div>
              </div>
              <div className="grid gap-2">
                <IconLabel icon="note" htmlFor="edit-notes" optional>
                  Notes
                </IconLabel>
                <Input id="edit-notes" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              {error ? <p className="text-[14px] text-error">{error}</p> : null}
              <DialogFooter className="flex-row items-center justify-between border-t border-border pt-4 sm:justify-between">
                <Button type="button" variant="ghost" disabled={busy} onClick={() => void remove()}>
                  <Icon name="trash" size={16} /> Remove
                </Button>
                <Button type="submit" disabled={busy}>
                  Save
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

/**
 * Mark a day as leave or half day, or undo it. With `today` the buttons read "I'm on leave today" and
 * "Half day today", for the top of the Daily Log.
 */
export function LeaveButtons({
  date,
  label,
  state,
  canMark,
  canUndo,
  today = false,
}: {
  date: string;
  label: string;
  state: string;
  canMark: boolean;
  canUndo: boolean;
  today?: boolean;
}) {
  const { run, busy, error } = useAction();
  const leaveText = today ? "I'm on leave today" : `Mark ${label} as leave`;
  const halfText = today ? 'Half day today' : `Mark ${label} as my half day`;
  const half = () => run(() => send('POST', '/me/mis/leave', { date, half: true }));
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canMark && state === 'missing' ? (
        <>
          <Button type="button" size="sm" variant="outline" className="min-h-10 px-3.5" disabled={busy} onClick={() => run(() => send('POST', '/me/mis/leave', { date }))}>
            {today ? <Icon name="calendar" size={16} /> : null}
            {leaveText}
          </Button>
          <Button type="button" size="sm" variant={today ? 'outline' : 'ghost'} className="min-h-10 px-3.5" disabled={busy} onClick={half}>
            {today ? <Icon name="clock" size={16} /> : null}
            {halfText}
          </Button>
        </>
      ) : null}
      {canMark && state === 'short' ? (
        <Button type="button" size="sm" variant={today ? 'outline' : 'ghost'} className="min-h-10 px-3.5" disabled={busy} onClick={half}>
          {today ? <Icon name="clock" size={16} /> : null}
          {halfText}
        </Button>
      ) : null}
      {canUndo ? (
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => run(() => send('DELETE', `/me/mis/leave/${date}`))}>
          Undo leave
        </Button>
      ) : null}
      {error ? <span className="text-[13px] text-error">{error}</span> : null}
    </div>
  );
}
