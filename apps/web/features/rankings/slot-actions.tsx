'use client';
// Book a run slot and remove one (PRD 6.4), like SERP Console's "Book a run slot" dialog.
import type { RankingDepartment, RankingSlotClashView, RankingSlotCreatedView } from '@opshub/shared';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  NativeSelect,
  useConfirm,
} from '@opshub/ui';
import { useEffect, useState } from 'react';
import { getJson, send, useAction } from '@/lib/client';
import { teamLabel } from './parts';

type Team = { department: RankingDepartment; clients: Array<{ id: string; name: string }> };

const LENGTHS = [1, 2, 3, 4, 6];
const pad = (n: number) => String(n).padStart(2, '0');

function tomorrow() {
  const d = new Date(Date.now() + 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });

export function BookSlotButton({ teams }: { teams: Team[] }) {
  const [open, setOpen] = useState(false);
  const [department, setDepartment] = useState<RankingDepartment>(teams[0]!.department);
  const [date, setDate] = useState(tomorrow());
  const [start, setStart] = useState('10:00');
  const [hours, setHours] = useState(3);
  const [repeat, setRepeat] = useState<'' | '7' | '15'>('');
  const [all, setAll] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [clashes, setClashes] = useState<RankingSlotClashView[]>([]);
  const { run, busy, error, setError } = useAction();
  const team = teams.find((t) => t.department === department) ?? teams[0]!;
  const startsAt = date && start ? new Date(`${date}T${start}`) : null;
  const iso = startsAt && !Number.isNaN(startsAt.getTime()) ? startsAt.toISOString() : null;

  // Clash check as the time changes.
  useEffect(() => {
    if (!open || !iso) return setClashes([]);
    let live = true;
    getJson<RankingSlotClashView[]>(`/rankings/slots/clashes?department=${department}&startsAt=${encodeURIComponent(iso)}&durationMinutes=${hours * 60}`)
      .then((c) => live && setClashes(c))
      .catch(() => live && setClashes([]));
    return () => {
      live = false;
    };
  }, [open, iso, department, hours]);

  const book = async () => {
    if (!iso) return setError('Pick a date and a start time');
    if (!all && picked.length === 0) return setError('Pick at least one client, or choose all active clients');
    const r = await run(() =>
      send<RankingSlotCreatedView>('POST', '/rankings/slots', {
        department,
        startsAt: iso,
        durationMinutes: hours * 60,
        repeatDays: repeat ? Number(repeat) : null,
        clientIds: all ? [] : picked,
        note: note.trim() || undefined,
      }),
    );
    if (r) {
      setOpen(false);
      setNote('');
      setPicked([]);
    }
  };

  return (
    <>
      <Button onClick={() => setOpen(true)}>Book a run slot</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Book a run slot</DialogTitle>
            <DialogDescription>Your team gets a reminder when it starts.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            {teams.length > 1 ? (
              <Field label="Team">
                <NativeSelect aria-label="Team" value={department} onChange={(e) => { setDepartment(e.target.value as RankingDepartment); setPicked([]); }}>
                  {teams.map((t) => (
                    <option key={t.department} value={t.department}>
                      {teamLabel(t.department)}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            ) : null}
            <div className="grid gap-3">
              <Field label="Date">
                <Input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Start time">
                <Input type="time" aria-label="Start time" value={start} onChange={(e) => setStart(e.target.value)} />
              </Field>
              <Field label="Length">
                <NativeSelect aria-label="Length" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                  {LENGTHS.map((h) => (
                    <option key={h} value={h}>
                      {h} {h === 1 ? 'hour' : 'hours'}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Repeat">
                <NativeSelect aria-label="Repeat" value={repeat} onChange={(e) => setRepeat(e.target.value as '' | '7' | '15')}>
                  <option value="">Once</option>
                  <option value="7">Every week</option>
                  <option value="15">Every 15 days</option>
                </NativeSelect>
              </Field>
            </div>
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-[13px] font-medium">Clients</legend>
              <label className="flex items-center gap-2 text-[14px]">
                <Checkbox checked={all} onCheckedChange={(v) => setAll(v === true)} aria-label="All active clients" />
                All active clients ({team.clients.length})
              </label>
              {!all ? (
                <div className="grid max-h-44 gap-1.5 overflow-auto rounded-md border border-border p-2">
                  {team.clients.length === 0 ? <p className="text-[13px] text-muted">This team has no active clients.</p> : null}
                  {team.clients.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-[14px]">
                      <Checkbox
                        checked={picked.includes(c.id)}
                        onCheckedChange={() => setPicked(picked.includes(c.id) ? picked.filter((x) => x !== c.id) : [...picked, c.id])}
                        aria-label={c.name}
                      />
                      {c.name}
                    </label>
                  ))}
                </div>
              ) : null}
            </fieldset>
            <Field label="Note (optional)">
              <Input aria-label="Note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="For example: monthly runs" />
            </Field>
            {clashes.length ? (
              <p role="status" className="rounded-md bg-warning-soft p-2 text-[13px] text-warning">
                {clashes.map((c) => `${teamLabel(c.department)} has ${clock(c.startsAt)} for ${c.durationMinutes / 60}h`).join('; ')} on this day. Pick another time if you can.
              </p>
            ) : null}
            {error ? <p className="text-[13px] text-error">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={book} disabled={busy}>
              {busy ? 'Booking…' : 'Book slot'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function RemoveSlotButton({ id }: { id: string }) {
  const { run, busy } = useAction();
  const [confirm, dialog] = useConfirm();
  return (
    <>
      <Button
        size="inline"
        variant="link"
        disabled={busy}
        onClick={async () => {
          if (await confirm({ title: 'Remove this run slot?', description: 'A repeating slot stops repeating too.', confirmLabel: 'Remove', destructive: true })) {
            await run(() => send('DELETE', `/rankings/slots/${id}`));
          }
        }}
      >
        Remove
      </Button>
      {dialog}
    </>
  );
}
