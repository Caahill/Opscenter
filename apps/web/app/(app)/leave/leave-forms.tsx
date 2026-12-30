'use client';
import { HALF_DAY_PART_LABELS, HALF_DAY_PARTS, type HalfDayPart, LEAVE_KIND_LABELS, LEAVE_KINDS, type LeaveKind, type LeaveView, type UserView } from '@opshub/shared';
import {
  Button,
  buttonVariants,
  Checkbox,
  cn,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  ConfirmButton,
  Input,
  NativeSelect,
  Textarea,
} from '@opshub/ui';
import { useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';

/** A field with its question above it. */
const LABEL = 'grid gap-2 text-[14.5px] font-semibold [&_input]:font-normal [&_textarea]:font-normal';

const empty = { userId: '', startDate: '', endDate: '', halfDay: false, halfDayPart: 'FIRST' as HalfDayPart, kind: 'PLANNED' as LeaveKind, reason: '' };

/** 1st half / 2nd half switch, shown only for half days. */
function HalfPicker({ value, onChange, compact = false }: { value: HalfDayPart; onChange: (v: HalfDayPart) => void; compact?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Which half of the day" className="inline-flex rounded-full bg-surface p-0.5">
      {HALF_DAY_PARTS.map((p) => (
        <Button
          key={p}
          type="button"
          role="radio"
          aria-checked={value === p}
          variant={value === p ? 'default' : 'ghost'}
          size="sm"
          className={`shadow-none ${compact ? 'min-h-7 px-2 text-xs' : ''}`}
          onClick={() => onChange(p)}
        >
          {HALF_DAY_PART_LABELS[p]}
        </Button>
      ))}
    </div>
  );
}

export function LeaveForm({ users }: { users: UserView[] }) {
  const { run, error, busy } = useAction();
  const [form, setForm] = useState(empty);
  const [done, setDone] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setDone(null);
    const ok = await run(() =>
      send<LeaveView>('POST', '/leave', {
        userId: form.userId,
        startDate: form.startDate,
        endDate: form.halfDay ? form.startDate : form.endDate || form.startDate,
        halfDay: form.halfDay,
        halfDayPart: form.halfDay ? form.halfDayPart : null,
        kind: form.kind,
        reason: form.reason || null,
      }),
    );
    if (ok) {
      setDone(`Recorded for ${ok.userName}. Their Team Leader and affected PMs have been alerted.`);
      setForm(empty);
    }
  }

  return (
    <form onSubmit={save} className="mt-4 grid gap-3" aria-label="Record leave">
      <NativeSelect required aria-label="Person" value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })}>
        <option value="">Who is out?</option>
        {users.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </NativeSelect>
      <div className="grid gap-3 min-[420px]:grid-cols-2">
        <label className={LABEL}>
          From
          <Input type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
        </label>
        <label className={LABEL}>
          To
          <Input type="date" disabled={form.halfDay} value={form.halfDay ? form.startDate : form.endDate} min={form.startDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
        </label>
      </div>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2.5 text-[15px]">
          <Checkbox checked={form.halfDay} onCheckedChange={(v) => setForm({ ...form, halfDay: v === true })} />
          Half day
        </label>
        {form.halfDay ? <HalfPicker value={form.halfDayPart} onChange={(p) => setForm({ ...form, halfDayPart: p })} /> : null}
      </div>
      <NativeSelect aria-label="Type of leave" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as LeaveKind })}>
        {LEAVE_KINDS.map((k) => (
          <option key={k} value={k}>
            {LEAVE_KIND_LABELS[k]}
          </option>
        ))}
      </NativeSelect>
      <Textarea
        className="min-h-16"
        placeholder="Reason (HR and Admin only, stored encrypted)"
        value={form.reason}
        onChange={(e) => setForm({ ...form, reason: e.target.value })} />
      <Button type="submit" disabled={busy}>
        Record leave
      </Button>
      {done ? <p role="status" className="text-[14px] text-success">{done}</p> : null}
      {error ? <p className="text-[14px] text-error">{error}</p> : null}
    </form>
  );
}

const REQUEST_KINDS: LeaveKind[] = ['PLANNED', 'SICK', 'OTHER'];
const emptyRequest = { startDate: '', endDate: '', halfDay: false, halfDayPart: 'FIRST' as HalfDayPart, kind: 'PLANNED' as LeaveKind, reason: '', coverUserId: '' };

/** Your own leave request (22 Dec 2026): your Team Leader approves first, then HR. */
export function RequestLeaveForm({ people }: { people: UserView[] }) {
  const { run, error, busy } = useAction();
  const [form, setForm] = useState(emptyRequest);
  const [done, setDone] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  async function save(e: FormEvent) {
    e.preventDefault();
    setDone(null);
    const ok = await run(() =>
      send<LeaveView>('POST', '/leave/requests', {
        startDate: form.startDate,
        endDate: form.halfDay ? form.startDate : form.endDate || form.startDate,
        halfDay: form.halfDay,
        halfDayPart: form.halfDay ? form.halfDayPart : null,
        kind: form.kind,
        reason: form.reason || null,
        coverUserId: form.coverUserId || null,
      }),
    );
    if (ok) {
      setDone(ok.status === 'TL_PENDING' ? 'Sent to your Team Leader. After their yes it goes to HR.' : 'Sent to HR for approval.');
      setForm(emptyRequest);
    }
  }

  return (
    <form onSubmit={save} className="mt-1 grid gap-4" aria-label="Request leave">
      <p className="mb-1 text-[15.5px] text-muted">Until it is approved, your hours still count.</p>
      <div className="grid gap-3 min-[420px]:grid-cols-2">
        <label className={LABEL}>
          From
          <Input type="date" required min={today} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
        </label>
        <label className={LABEL}>
          To
          <Input
            type="date"
            disabled={form.halfDay}
            value={form.halfDay ? form.startDate : form.endDate}
            min={form.startDate || today}
            onChange={(e) => setForm({ ...form, endDate: e.target.value })}
          />
        </label>
      </div>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2.5 text-[15px]">
          <Checkbox checked={form.halfDay} onCheckedChange={(v) => setForm({ ...form, halfDay: v === true })} />
          Half day
        </label>
        {form.halfDay ? <HalfPicker value={form.halfDayPart} onChange={(p) => setForm({ ...form, halfDayPart: p })} /> : null}
      </div>
      <label className={LABEL}>
        Type
        <NativeSelect aria-label="Type of leave" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as LeaveKind })}>
          {REQUEST_KINDS.map((k) => (
            <option key={k} value={k}>
              {LEAVE_KIND_LABELS[k]}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className={LABEL}>
        Who covers your work? (optional)
        <NativeSelect aria-label="Who covers your work" value={form.coverUserId} onChange={(e) => setForm({ ...form, coverUserId: e.target.value })}>
          <option value="">Choose a colleague</option>
          {people.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className={LABEL}>
        Reason (optional, seen by HR and Admin only)
        <Textarea className="min-h-[82px]" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
      </label>
      <Button type="submit" disabled={busy}>
        Send request
      </Button>
      {done ? <p role="status" className="text-[14px] text-success">{done}</p> : null}
      {error ? <p className="text-[14px] text-error">{error}</p> : null}
    </form>
  );
}

/** Approve, reject (with an optional note) or cancel a leave request. */
export function RequestActions({ leave }: { leave: LeaveView }) {
  const { run, error, busy } = useAction();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const finalStep = leave.status === 'HR_PENDING';

  return (
    <>
      {leave.canDecide ? (
        <>
          <Button type="button" size="sm" disabled={busy} onClick={() => void run(() => send('POST', `/leave/${leave.id}/approve`))}>
            {finalStep ? 'Approve' : 'Approve, send to HR'}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setRejecting((v) => !v)} aria-expanded={rejecting}>
            Reject
          </Button>
        </>
      ) : null}
      {leave.canCancel ? (
        <ConfirmButton
          className={cn(buttonVariants({ variant: 'link', size: 'inline' }), 'text-error')}
          disabled={busy}
          trigger={leave.status === 'APPROVED' ? 'Cancel leave' : 'Cancel request'}
          title={leave.status === 'APPROVED' ? 'Cancel this leave?' : 'Cancel this request?'}
          description={leave.status === 'APPROVED' ? 'Your Team Leader and HR are told, and your hours count again.' : 'It is taken back before anyone decides.'}
          confirmLabel={leave.status === 'APPROVED' ? 'Cancel leave' : 'Cancel request'}
          destructive
          onConfirm={() => run(() => send('POST', `/leave/${leave.id}/cancel`))}
        />
      ) : null}
      {rejecting ? (
        <form
          className="mt-2 flex w-full flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => send('POST', `/leave/${leave.id}/reject`, { note: note || null })).then((ok) => ok && setRejecting(false));
          }}
        >
          <Input className="min-w-56 flex-1" maxLength={300} placeholder={`Note to ${leave.userName} (optional)`} value={note} onChange={(e) => setNote(e.target.value)} />
          <Button type="submit" size="sm" variant="destructive" disabled={busy}>
            Reject request
          </Button>
        </form>
      ) : null}
      {error ? <span className="w-full text-[13px] text-error">{error}</span> : null}
    </>
  );
}

export function LeaveRowActions({ leave }: { leave: LeaveView }) {
  const { run, error, busy } = useAction();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ startDate: leave.startDate.slice(0, 10), endDate: leave.endDate.slice(0, 10), halfDay: leave.halfDay, halfDayPart: (leave.halfDayPart ?? 'FIRST') as HalfDayPart });

  async function save(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => send('PATCH', `/leave/${leave.id}`, { ...form, endDate: form.halfDay ? form.startDate : form.endDate, halfDayPart: form.halfDay ? form.halfDayPart : null }));
    if (ok) setEditing(false);
  }

  return (
    <>
      <Button type="button" variant="link" size="inline" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
        Change dates
      </Button>
      <ConfirmButton
        className={cn(buttonVariants({ variant: 'link', size: 'inline' }), 'text-error')}
        disabled={busy}
        trigger="Delete"
        title={`Delete ${leave.userName}'s leave?`}
        description="Plans, capacity and alerts update straight away."
        confirmLabel="Delete leave"
        destructive
        onConfirm={() => run(() => send('DELETE', `/leave/${leave.id}`))}
      />
      {editing ? (
        <form onSubmit={save} className="mt-2 flex w-full flex-wrap items-center gap-2">
          <Input type="date" aria-label="From" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          <Input type="date" aria-label="To" disabled={form.halfDay} value={form.halfDay ? form.startDate : form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          <label className="flex items-center gap-1 text-[13px]">
            <Checkbox checked={form.halfDay} onCheckedChange={(v) => setForm({ ...form, halfDay: v === true })} />
            Half
          </label>
          {form.halfDay ? <HalfPicker compact value={form.halfDayPart} onChange={(p) => setForm({ ...form, halfDayPart: p })} /> : null}
          <Button type="submit" variant="tertiary" disabled={busy}>
            Save
          </Button>
        </form>
      ) : null}
      {error ? <span className="w-full text-[13px] text-error">{error}</span> : null}
    </>
  );
}

export function HolidayForm() {
  const { run, error, busy } = useAction();
  const [form, setForm] = useState({ date: '', name: '', location: 'IN' });
  async function save(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => send('POST', '/holidays', form));
    if (ok) setForm({ date: '', name: '', location: form.location });
  }
  return (
    <form onSubmit={save} className="mt-4 grid gap-2" aria-label="Add a holiday">
      <p className="text-sm font-medium">Add a holiday</p>
      <Input required placeholder="Holiday name, e.g. Diwali" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <div className="grid grid-cols-[minmax(0,1fr)_64px_auto] gap-2">
        <Input type="date" required aria-label="Holiday date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        <Input required aria-label="Location" title="Country code, e.g. IN" maxLength={2} className="text-center uppercase" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value.toUpperCase() })} />
        <Button type="submit" disabled={busy}>
          Add
        </Button>
      </div>
      {error ? <p className="text-[14px] text-error">{error}</p> : null}
    </form>
  );
}

export function RemoveHoliday({ id, name }: { id: string; name: string }) {
  const { run, busy } = useAction();
  return (
    <ConfirmButton
      className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'size-8 text-muted opacity-60 hover:bg-error-soft hover:text-error group-hover:opacity-100 focus-visible:opacity-100')}
      disabled={busy}
      aria-label={`Remove ${name}`}
      trigger={
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
        </svg>
      }
      title={`Remove ${name}?`}
      description="Capacity for that day goes back to normal working hours."
      confirmLabel="Remove holiday"
      destructive
      onConfirm={() => run(() => send('DELETE', `/holidays/${id}`))}
    />
  );
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Reads "2026-11-08 Diwali", "08/11/2026, Diwali" or "8 Nov 2026 - Diwali" into a date and a name. */
export function parseHolidayLine(line: string): { date: string; name: string } | null {
  const text = line.trim();
  if (!text) return null;
  let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[\s,;:\t-]+(.+)$/);
  let y: number, mo: number, d: number, name: string;
  if (m) [y, mo, d, name] = [Number(m[1]), Number(m[2]), Number(m[3]), m[4]!];
  else if ((m = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})[\s,;:\t-]+(.+)$/))) [d, mo, y, name] = [Number(m[1]), Number(m[2]), Number(m[3]), m[4]!];
  else if ((m = text.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\.?,?\s+(\d{4})[\s,;:\t-]+(.+)$/))) {
    const month = MONTHS.indexOf(m[2]!.toLowerCase());
    if (month < 0) return null;
    [d, mo, y, name] = [Number(m[1]), month + 1, Number(m[3]), m[4]!];
  } else return null;
  const date = `${y}-${pad(mo)}-${pad(d)}`;
  const check = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(check.getTime()) || check.getUTCMonth() + 1 !== mo || check.getUTCDate() !== d) return null;
  name = name.trim().replace(/^[-,;:]\s*/, '');
  return name ? { date, name: name.slice(0, 80) } : null;
}

/** Paste a year's list from the HR calendar in one go; lines already on the list are skipped. */
export function BulkHolidayForm({ existing }: { existing: Array<{ date: string; name: string }> }) {
  const { run, error, busy } = useAction();
  const [text, setText] = useState('');
  const [location, setLocation] = useState('IN');
  const [done, setDone] = useState<string | null>(null);

  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const parsed = lines.map((l) => ({ line: l, h: parseHolidayLine(l) }));
  const bad = parsed.filter((p) => !p.h);
  const known = new Set(existing.map((h) => h.date.slice(0, 10)));
  const toAdd = parsed.flatMap((p) => (p.h && !known.has(p.h.date) ? [p.h] : []));
  const skipped = parsed.length - bad.length - toAdd.length;

  async function save(e: FormEvent) {
    e.preventDefault();
    setDone(null);
    const ok = await run(async () => {
      for (const h of toAdd) await send('POST', '/holidays', { ...h, location });
      return true;
    });
    if (ok) {
      setDone(`Added ${toAdd.length} holiday${toAdd.length === 1 ? '' : 's'}${skipped ? `, skipped ${skipped} already on the list` : ''}.`);
      setText('');
    }
  }

  return (
    <Collapsible className="mt-3">
      <CollapsibleTrigger className={cn(buttonVariants({ variant: 'outline' }), 'w-full')}>Paste a full holiday list</CollapsibleTrigger>
      <CollapsibleContent>
      <form onSubmit={save} className="mt-3 grid gap-2">
        <p className="text-[13px] text-muted">One holiday per line, for example “2026-11-08 Diwali” or “25/12/2026, Christmas”.</p>
        <Textarea
          className="min-h-32 font-mono text-[13px]"
          aria-label="Holiday list"
          placeholder={'2026-11-08 Diwali\n2026-12-25 Christmas'}
          value={text}
          onChange={(e) => setText(e.target.value)} />
        <div className="grid grid-cols-[1fr_72px] items-center gap-2">
          <p className="text-[13px] text-muted">
            {lines.length === 0
              ? 'Nothing pasted yet.'
              : `${toAdd.length} to add${skipped ? `, ${skipped} already listed` : ''}${bad.length ? `, ${bad.length} not understood` : ''}.`}
          </p>
          <Input aria-label="Location for pasted holidays" maxLength={2} value={location} onChange={(e) => setLocation(e.target.value.toUpperCase())} />
        </div>
        {bad.length ? (
          <ul className="text-[13px] text-error">
            {bad.slice(0, 5).map((b) => (
              <li key={b.line}>Couldn’t read: “{b.line.trim()}”</li>
            ))}
          </ul>
        ) : null}
        <Button type="submit" variant="secondary" disabled={busy || toAdd.length === 0 || bad.length > 0}>
          {toAdd.length ? `Add ${toAdd.length} holiday${toAdd.length === 1 ? '' : 's'}` : 'Add holidays'}
        </Button>
        {done ? <p className="text-[14px] text-success">{done}</p> : null}
        {error ? <p className="text-[14px] text-error">{error}</p> : null}
      </form>
      </CollapsibleContent>
    </Collapsible>
  );
}
