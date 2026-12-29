'use client';
// The day view: one column per space, 09:30 to 18:30 India time in quarter hours. Free time is green and
// opens the booking form; a booking you made (or any, for Admin) opens change and cancel.
import { formatPodTime, freeGaps, istAt, istTimeOf, POD_CLOSE, POD_KIND_LABELS, POD_KINDS, POD_OPEN, POD_STEP_MIN, type PodBookingView, type PodDayView, type PodKind } from '@opshub/shared';
import { Button, ConfirmButton, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NativeSelect } from '@opshub/ui';
import { useEffect, useState } from 'react';
import { ErrorLine, Labelled } from '@/features/recruit/actions';
import { send, useAction } from '@/lib/client';

const ROW_PX = 24;
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const OPEN = toMin(POD_OPEN);
const CLOSE = toMin(POD_CLOSE);
const ROWS = (CLOSE - OPEN) / POD_STEP_MIN;
/** Every quarter hour from a to b, inclusive. */
const quarters = (a: number, b: number) => Array.from({ length: Math.floor((b - a) / POD_STEP_MIN) + 1 }, (_, i) => toHhmm(a + i * POD_STEP_MIN));
const label = (hhmm: string) => formatPodTime(istAt('2027-01-04', hhmm));
const rowOf = (iso: string) => (toMin(istTimeOf(new Date(iso))) - OPEN) / POD_STEP_MIN;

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

  if (day.spaces.length === 0) return <p className="text-sm text-muted">No spaces yet. An Admin can add them.</p>;
  const opens = new Date(day.opens);
  const closes = new Date(day.closes);

  return (
    <div className="overflow-x-auto">
      <div
        className="grid min-w-[480px] gap-x-2"
        style={{ gridTemplateColumns: `72px repeat(${day.spaces.length}, minmax(140px, 1fr))`, gridTemplateRows: `auto repeat(${ROWS}, ${ROW_PX}px)` }}
        data-testid="pod-grid"
      >
        <div />
        {day.spaces.map((s, c) => (
          <div key={s.id} className="pb-2 text-sm font-semibold" style={{ gridColumn: c + 2, gridRow: 1 }}>
            {s.name}
            {s.active ? null : <span className="ml-1 text-xs font-normal text-muted">(switched off)</span>}
          </div>
        ))}
        {Array.from({ length: ROWS }, (_, r) =>
          r % 2 === 0 ? (
            <div key={`t${r}`} className="-mt-1.5 whitespace-nowrap pr-2 text-right text-[11px] tabular-nums text-muted" style={{ gridColumn: 1, gridRow: r + 2 }}>
              {label(toHhmm(OPEN + r * POD_STEP_MIN))}
            </div>
          ) : null,
        )}
        {day.spaces.map((s, c) => {
          const bookings = day.bookings.filter((b) => b.spaceId === s.id);
          const gaps = day.open && s.active ? freeGaps(bookings.map((b) => ({ startsAt: new Date(b.startsAt), endsAt: new Date(b.endsAt) })), opens, closes) : [];
          const col = c + 2;
          return [
            // The column background: grey when nothing can be booked.
            <div key={`bg${s.id}`} className={`rounded-md border border-border ${day.open && s.active ? 'bg-canvas' : 'bg-surface-alt'}`} style={{ gridColumn: col, gridRow: `2 / ${ROWS + 2}` }} />,
            ...gaps.flatMap((g) => {
              const first = rowOf(g.startsAt.toISOString());
              const last = rowOf(g.endsAt.toISOString());
              return Array.from({ length: last - first }, (_, k) => {
                const r = first + k;
                const from = OPEN + r * POD_STEP_MIN;
                const past = now !== null && istAt(day.date, toHhmm(from + POD_STEP_MIN)).getTime() <= now;
                return (
                  <button
                    key={`f${s.id}${r}`}
                    type="button"
                    disabled={past}
                    onClick={() => setForm({ mode: 'new', spaceId: s.id, from, to: OPEN + last * POD_STEP_MIN })}
                    className={`relative z-10 mx-0.5 border-t text-left text-[11px] ${past ? 'cursor-default border-transparent' : 'border-[#dcfce7] bg-[#f0fdf4] text-[#15803d] hover:bg-[#dcfce7]'} ${k === 0 ? 'rounded-t-md' : ''} ${k === last - first - 1 ? 'rounded-b-md' : ''}`}
                    style={{ gridColumn: col, gridRow: r + 2 }}
                    aria-label={`${s.name}: book from ${label(toHhmm(from))}`}
                    data-testid="pod-free"
                  >
                    {k === 0 && !past ? <span className="px-1.5 font-medium">Free until {formatPodTime(g.endsAt)}</span> : null}
                  </button>
                );
              });
            }),
            ...bookings.map((b) => {
              const a = Math.max(0, rowOf(b.startsAt));
              const z = Math.min(ROWS, rowOf(b.endsAt));
              const body = (
                <>
                  <span className="block font-semibold">
                    {POD_KIND_LABELS[b.kind]} · {formatPodTime(b.startsAt)} to {formatPodTime(b.endsAt)}
                  </span>
                  {z - a > 1 ? <span className="block truncate text-muted">Booked by {b.bookedByName ?? 'someone'}</span> : null}
                  {b.candidateName && z - a > 2 ? <span className="block truncate text-muted">Candidate: {b.candidateName}</span> : null}
                </>
              );
              const cls = `relative z-20 mx-0.5 overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[11px] leading-tight ${b.kind === 'INTERVIEW' ? 'border-[#fdba74] bg-pale-orange' : 'border-border-strong bg-surface-alt'}`;
              const style = { gridColumn: col, gridRow: `${a + 2} / ${z + 2}` };
              return b.canChange ? (
                <button key={b.id} type="button" className={`${cls} hover:border-ink`} style={style} onClick={() => setForm({ mode: 'edit', booking: b })} data-testid="pod-booking">
                  {body}
                </button>
              ) : (
                <div key={b.id} className={cls} style={style} data-testid="pod-booking" title={`${POD_KIND_LABELS[b.kind]}, booked by ${b.bookedByName ?? 'someone'}`}>
                  {body}
                </div>
              );
            }),
          ];
        })}
      </div>
      {form ? <BookingForm day={day} form={form} onClose={() => setForm(null)} /> : null}
    </div>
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
                : `Booked by ${editing.bookedByName ?? 'someone'}.`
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
