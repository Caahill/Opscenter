'use client';
// One room right now: green and bookable in one click when free, or until when it is busy with
// "Tell me when it is free".
import { formatPodTime, istMinutes, POD_KIND_LABELS, POD_KINDS, POD_STEP_MIN, type PodBookingView, type PodKind, type PodNowView } from '@opshub/shared';
import { Button, Card, Chip, cn } from '@opshub/ui';
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { send, useAction } from '@/lib/client';

const LENGTHS = [
  [30, '30 min'],
  [60, '1 hour'],
  [90, '1.5 hours'],
] as const;
const STEP = POD_STEP_MIN * 60_000;
/** "4:00": the big time leaves out AM and PM. */
const big = (iso: string) => formatPodTime(iso).replace(/ [AP]M$/, '');
const span = (ms: number) => {
  const m = Math.round(ms / 60_000);
  const h = Math.floor(m / 60);
  const words = [h ? `${h} ${h === 1 ? 'hour' : 'hours'}` : '', m % 60 ? `${m % 60} min` : ''].filter(Boolean).join(' ');
  return words || 'few minutes';
};

/** The day as one bar, 9 am to 7 pm: dark is booked, the green mark is now. */
function DayBar({ bookings, now }: { bookings: PodBookingView[]; now: number }) {
  const at = (ms: number) => Math.min(100, Math.max(0, ((istMinutes(new Date(ms)) - 9 * 60) / 600) * 100));
  const here = at(now);
  return (
    <div aria-hidden>
      <div className="relative h-4">
        <div className="relative h-full overflow-hidden rounded-full bg-track">
          {bookings.map((b) => {
            const left = at(Date.parse(b.startsAt));
            return <span key={b.id} className="absolute inset-y-0 bg-primary" style={{ left: `${left}%`, width: `${at(Date.parse(b.endsAt)) - left}%` }} />;
          })}
        </div>
        {here > 0 && here < 100 ? <span className="absolute -inset-y-1 w-1.5 -translate-x-1/2 rounded-full bg-success ring-2 ring-card" style={{ left: `${here}%` }} /> : null}
      </div>
      <p className="mt-2 flex justify-between text-[14px] text-muted">
        <span>9 am</span>
        <span>7 pm</span>
      </p>
    </div>
  );
}

export function RoomCard({ room, bookings, now }: { room: PodNowView; bookings: PodBookingView[]; now: number }) {
  const { run, busy, error } = useAction();
  const [minutes, setMinutes] = useState(30);
  const [kind, setKind] = useState<PodKind>('MEETING');
  const [done, setDone] = useState<string | null>(null);
  const free = room.state === 'FREE' && room.until;
  const current = bookings.find((b) => Date.parse(b.startsAt) <= now && now < Date.parse(b.endsAt));

  if (free) {
    const until = Date.parse(room.until!);
    const start = Math.floor(now / STEP) * STEP;
    const fits = (m: number) => start + m * 60_000 <= until;
    // The free stretch may be shorter than half an hour: then it books what is left.
    const end = fits(minutes) ? start + minutes * 60_000 : until;
    return (
      <section aria-label={room.spaceName} data-testid="pod-now" className="flex min-h-[360px] flex-col rounded-section border border-white/70 bg-leafy p-[22px] text-leaf-ink">
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate font-display text-[18px] font-semibold tracking-[-0.02em]">{room.spaceName}</h2>
          <Chip tone="success" className="bg-canvas text-body">
            Free now
          </Chip>
        </div>
        <p className="mt-5 font-display text-[45px] leading-none font-medium tracking-[-0.055em]">Until {big(room.until!)}</p>
        <p className="mt-3.5 text-[15.5px] font-medium">Free for the next {span(until - now)}</p>
        <div className="mt-auto pt-4">
          <div role="radiogroup" aria-label="Book it for" className="mb-3 flex gap-4 text-[14.5px] font-medium">
            {POD_KINDS.map((k) => (
              <label key={k} className="flex cursor-pointer items-center gap-2">
                <input type="radio" name={`kind-${room.spaceId}`} checked={kind === k} onChange={() => setKind(k)} />
                {POD_KIND_LABELS[k]}
              </label>
            ))}
          </div>
          <div role="group" aria-label="How long" className="grid grid-cols-3 gap-1.5">
            {LENGTHS.map(([m, label]) => (
              <button
                key={m}
                type="button"
                aria-pressed={minutes === m}
                disabled={!fits(m)}
                onClick={() => setMinutes(m)}
                className={cn('min-h-[45px] rounded-full border border-leaf-ink text-[15.5px] font-medium disabled:cursor-not-allowed disabled:opacity-40', minutes === m ? 'bg-primary font-semibold text-on-primary' : 'hover:bg-white/40')}
              >
                {label}
              </button>
            ))}
          </div>
          <Button
            className="mt-3.5 min-h-[50px] w-full"
            disabled={busy}
            onClick={() =>
              void run(() => send('POST', '/pods/bookings', { spaceId: room.spaceId, kind, startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() })).then((ok) => ok && setDone(big(new Date(end).toISOString())))
            }
          >
            {busy ? 'Booking...' : `Book until ${big(new Date(end).toISOString())}`}
          </Button>
          {error ? (
            <p role="alert" className="mt-2 text-[14px] font-medium text-error-ink">
              {error}
            </p>
          ) : null}
        </div>
      </section>
    );
  }

  const closed = room.state === 'CLOSED';
  const mine = current && done;
  return (
    <Card role="region" aria-label={room.spaceName} data-testid="pod-now" className="flex min-h-[360px] flex-col">
      <div className="flex items-center justify-between gap-2">
        <h2 className="truncate font-display text-[18px] font-semibold tracking-[-0.02em]">{room.spaceName}</h2>
        {closed ? <Chip tone="muted">Closed</Chip> : <Chip tone="danger">Busy</Chip>}
      </div>
      <p className="mt-5 font-display text-[45px] leading-none font-medium tracking-[-0.055em]">{closed ? 'Closed now' : `Until ${big(room.nextFreeAt ?? room.until!)}`}</p>
      <p className="mt-3.5 text-[15.5px] text-muted">
        {closed ? 'Open 9:30 am to 6:30 pm, Monday to Friday' : current ? `${POD_KIND_LABELS[current.kind]}, started ${big(current.startsAt)}${mine ? '. Booked for you' : ''}` : 'Booked'}
        {!closed && !room.nextFreeAt ? '. Not free again today' : ''}
      </p>
      <div className="mt-auto pt-6">
        <DayBar bookings={bookings} now={now} />
        {closed ? null : (
          <Button
            variant="outline"
            className="mt-3.5 w-full"
            disabled={busy}
            aria-pressed={room.watching}
            onClick={() => void run(() => send(room.watching ? 'DELETE' : 'POST', `/pods/spaces/${room.spaceId}/watch`))}
          >
            <Icon name={room.watching ? 'tick' : 'bell'} size={17} />
            {room.watching ? 'We will tell you. Stop' : 'Tell me when it is free'}
          </Button>
        )}
        {error ? (
          <p role="alert" className="mt-2 text-[14px] text-error">
            {error}
          </p>
        ) : null}
      </div>
    </Card>
  );
}
