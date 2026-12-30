'use client';
// The day timeline: one row per space, 9 am to 7 pm India time. Clicking an empty quarter hour opens the
// booking form; a booking you made (or any, for Admin) opens change and cancel, others show the details.
import { formatPodTime, freeGaps, istAt, istDayOf, istTimeOf, podNow, POD_CLOSE, POD_KIND_LABELS, POD_KINDS, POD_OPEN, POD_STEP_MIN, type PodBookingView, type PodDayView, type PodKind } from '@opshub/shared';
import { Button, ConfirmButton, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NativeSelect } from '@opshub/ui';
import { useEffect, useState } from 'react';
import { ErrorLine, Labelled } from '@/features/recruit/actions';
import { send, useAction } from '@/lib/client';

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const OPEN = toMin(POD_OPEN);
const CLOSE = toMin(POD_CLOSE);
/** Every quarter hour from a to b, inclusive. */
const quarters = (a: number, b: number) => Array.from({ length: Math.floor((b - a) / POD_STEP_MIN) + 1 }, (_, i) => toHhmm(a + i * POD_STEP_MIN));
const label = (hhmm: string) => formatPodTime(istAt('2027-01-04', hhmm));
/** The timeline runs from 9 am to 7 pm, a little wider than the bookable hours. */
const FROM = 9 * 60;
const TO = 19 * 60;
const HOURS = Array.from({ length: (TO - FROM) / 60 }, (_, i) => FROM / 60 + i);
const pct = (min: number) => `${((min - FROM) / (TO - FROM)) * 100}%`;
const minOf = (iso: string) => toMin(istTimeOf(new Date(iso)));

type Form = { mode: 'new'; spaceId: string; from: number; to: number } | { mode: 'edit'; booking: PodBookingView };

export function DayGrid({ day }: { day: PodDayView }) {
  const [form, setForm] = useState<Form | null>(null);
  // Set after the page loads, so the server and browser draw the same grid first.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, []);

  if (day.spaces.length === 0) return <p className="px-[22px] text-[15px] text-muted">No spaces yet. An Admin can add them.</p>;
  const opens = new Date(day.opens);
  const closes = new Date(day.closes);
  const nowMin = now !== null && istDayOf(new Date(now)) === day.date ? toMin(istTimeOf(new Date(now))) : null;
  const showNow = nowMin !== null && nowMin >= FROM && nowMin <= TO;

  return (
    <div className="relative overflow-x-auto px-[22px] pb-2">
      <div className="min-w-[860px]" data-testid="pod-grid">
        <div aria-hidden className="ml-[144px] grid grid-cols-10 pb-2.5 text-[15px] text-muted">
          {HOURS.map((h) => (
            <span key={h}>{h === 9 ? '9 am' : h === 12 ? '12 pm' : h > 12 ? h - 12 : h}</span>
          ))}
        </div>
        <ul className="grid gap-2.5">
          {day.spaces.map((s) => {
            const bookings = day.bookings.filter((b) => b.spaceId === s.id);
            const gaps = day.open && s.active ? freeGaps(bookings.map((b) => ({ startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt) })), opens, closes) : [];
            const state = nowMin === null || !day.open || nowMin < OPEN || nowMin >= CLOSE ? null : podNow(bookings.map((b) => ({ startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt) })), new Date(now!), opens, closes, true);
            return (
              <li key={s.id} className="grid grid-cols-[134px_minmax(0,1fr)] items-center gap-2.5">
                <div className="min-w-0 leading-[1.35]">
                  <p className="truncate text-[15.5px] font-medium">{s.name}</p>
                  <p className="truncate text-[14.5px] text-muted">
                    {!s.active ? 'Switched off' : state?.until ? `${state.state === 'FREE' ? 'Free' : 'Busy'} until ${formatPodTime(state.until)}` : bookings.length ? `${bookings.length} ${bookings.length === 1 ? 'booking' : 'bookings'}` : day.open ? 'Free all day' : 'Closed'}
                  </p>
                </div>
                <div className="relative h-[54px] rounded-md bg-surface">
                  {gaps.flatMap((g) => {
                    const end = toMin(istTimeOf(g.endsAt));
                    return quarters(toMin(istTimeOf(g.startsAt)), end - POD_STEP_MIN).map((q) => {
                      const from = toMin(q);
                      const past = now !== null && istAt(day.date, toHhmm(from + POD_STEP_MIN)).getTime() <= now;
                      if (past) return null;
                      return (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setForm({ mode: 'new', spaceId: s.id, from, to: end })}
                          className="absolute inset-y-1 rounded-sm hover:bg-leaf focus-visible:bg-leaf"
                          style={{ left: pct(from), width: `${(POD_STEP_MIN / (TO - FROM)) * 100}%` }}
                          aria-label={`${s.name}: book from ${label(q)}`}
                          title={`Book from ${label(q)}. Free until ${formatPodTime(g.endsAt)}`}
                          data-testid="pod-free"
                        />
                      );
                    });
                  })}
                  {bookings.map((b) => {
                    const a = Math.max(FROM, minOf(b.startsAt));
                    const z = Math.min(TO, minOf(b.endsAt));
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setForm({ mode: 'edit', booking: b })}
                        title={`${formatPodTime(b.startsAt)} to ${formatPodTime(b.endsAt)}, ${b.bookedByName ?? 'someone'}`}
                        className="absolute inset-y-1.5 z-10 flex items-center overflow-hidden rounded-[10px] bg-primary px-2.5 text-left text-[14.5px] font-semibold text-on-primary ring-1 ring-surface hover:bg-deep-panel"
                        style={{ left: pct(a), width: `${((z - a) / (TO - FROM)) * 100}%` }}
                        data-testid="pod-booking"
                      >
                        <span aria-hidden className="truncate">
                          {/* Half an hour or less is too narrow for the word; hovering shows the times. */}
                          {z - a > 45 ? POD_KIND_LABELS[b.kind] : null}
                        </span>
                        <span className="sr-only">
                          {POD_KIND_LABELS[b.kind]} · {formatPodTime(b.startsAt)} to {formatPodTime(b.endsAt)}. Booked by {b.bookedByName ?? 'someone'}
                        </span>
                      </button>
                    );
                  })}
                  {showNow ? <span aria-hidden className="absolute -inset-y-[5px] z-[5] w-[3px] rounded-full bg-success" style={{ left: pct(nowMin) }} /> : null}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {form?.mode === 'edit' && !form.booking.canChange ? <BookingDetails b={form.booking} onClose={() => setForm(null)} /> : form ? <BookingForm day={day} form={form} onClose={() => setForm(null)} /> : null}
    </div>
  );
}

/** Someone else's booking: what everyone may know, nothing to change. */
function BookingDetails({ b, onClose }: { b: PodBookingView; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {b.spaceName}: {POD_KIND_LABELS[b.kind]}
          </DialogTitle>
          <DialogDescription>
            {formatPodTime(b.startsAt)} to {formatPodTime(b.endsAt)}. Booked by {b.bookedByName ?? 'someone'}.{b.candidateName ? ` Candidate: ${b.candidateName}.` : ''}
          </DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  );
}

function BookingForm({ day, form, onClose }: { day: PodDayView; form: Form; onClose: () => void }) {
  const { run, busy, error } = useAction();
  const editing = form.mode === 'edit' ? form.booking : null;
  const [spaceId, setSpaceId] = useState(editing ? editing.spaceId : form.mode === 'new' ? form.spaceId : '');
  const [kind, setKind] = useState<PodKind>(editing ? editing.kind : 'MEETING');
  const [from, setFrom] = useState(editing ? istTimeOf(new Date(editing.startsAt)) : form.mode === 'new' ? toHhmm(form.from) : POD_OPEN);
  const [to, setTo] = useState(editing ? istTimeOf(new Date(editing.endsAt)) : form.mode === 'new' ? toHhmm(Math.min(form.from + 30, form.to)) : POD_CLOSE);
  // A new booking stays inside the free stretch it was opened from; a change can go anywhere (the API checks).
  const limit = form.mode === 'new' ? form.to : CLOSE;
  const starts = form.mode === 'new' ? quarters(OPEN, form.to - POD_STEP_MIN).filter((q) => toMin(q) >= form.from) : quarters(OPEN, CLOSE - POD_STEP_MIN);
  const ends = quarters(toMin(from) + POD_STEP_MIN, limit);
  const space = day.spaces.find((s) => s.id === spaceId);
  const fixed = Boolean(editing?.fromInterview);

  async function save() {
    const body = { spaceId, kind, startsAt: `${day.date}T${from}:00+05:30`, endsAt: `${day.date}T${to}:00+05:30` };
    const ok = editing ? await run(() => send('PATCH', `/pods/bookings/${editing.id}`, fixed ? { spaceId } : body)) : await run(() => send('POST', '/pods/bookings', body));
    if (ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? 'Change booking' : `Book ${space?.name ?? 'a space'}`}</DialogTitle>
          <DialogDescription>
            {editing
              ? fixed
                ? 'Booked for an interview. To change the time, move the interview in HR Recruitment and the pod moves with it.'
                : `Booked by ${editing.bookedByName ?? 'someone'}.${editing.candidateName ? ` Candidate: ${editing.candidateName}.` : ''}`
              : 'Everyone can see the space, the time, Interview or Meeting, and your name.'}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {editing ? (
              <Labelled label="Space">
                {(id) => (
                  <NativeSelect id={id} value={spaceId} onChange={(e) => setSpaceId(e.target.value)}>
                    {day.spaces
                      .filter((s) => s.active || s.id === editing.spaceId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </NativeSelect>
                )}
              </Labelled>
            ) : null}
            <Labelled label="For">
              {(id) => (
                <NativeSelect id={id} value={kind} disabled={fixed} onChange={(e) => setKind(e.target.value as PodKind)}>
                  {POD_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {POD_KIND_LABELS[k]}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Labelled>
            <Labelled label="Start">
              {(id) => (
                <NativeSelect
                  id={id}
                  value={from}
                  disabled={fixed}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    if (toMin(to) <= toMin(e.target.value)) setTo(toHhmm(Math.min(toMin(e.target.value) + 30, limit)));
                  }}
                >
                  {starts.map((q) => (
                    <option key={q} value={q}>
                      {label(q)}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Labelled>
            <Labelled label="End">
              {(id) => (
                <NativeSelect id={id} value={to} disabled={fixed} onChange={(e) => setTo(e.target.value)}>
                  {ends.map((q) => (
                    <option key={q} value={q}>
                      {label(q)}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Labelled>
          </div>
          <ErrorLine>{error}</ErrorLine>
          <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
            {editing ? (
              <ConfirmButton
                trigger="Cancel booking"
                title="Cancel this booking?"
                description={fixed ? 'The interview keeps its time but has no pod.' : 'The time becomes free for everyone.'}
                confirmLabel="Cancel booking"
                destructive
                className="text-sm text-error hover:underline"
                onConfirm={async () => {
                  if (await run(() => send('DELETE', `/pods/bookings/${editing.id}`))) onClose();
                }}
              />
            ) : (
              <span />
            )}
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving...' : editing ? 'Save' : 'Book'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
