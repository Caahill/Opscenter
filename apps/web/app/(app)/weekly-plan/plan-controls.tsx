'use client';
// Weekly Plan controls (PRD 1.5 weekly plan, Loop parity): carry last week's priorities over, and
// "Assign to Web" once your part is done. Adding and changing priorities is in plan-board.tsx.
import type { PlanItemView } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FieldLabel, Input, NativeSelect, Textarea } from '@opshub/ui';
import { useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';

export interface Opt {
  id: string;
  name: string;
}
export interface ProjectOpt {
  id: string;
  label: string;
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
