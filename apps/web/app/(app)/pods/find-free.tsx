'use client';
// "Find a free pod": a date, start time and length; lists the spaces free for the whole time, each with
// a Book button. Also the date box for jumping to another day.
import { formatPodTime, POD_CLOSE, POD_KIND_LABELS, POD_KINDS, POD_LENGTHS, POD_OPEN, POD_STEP_MIN, type PodFreeView, type PodKind } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, Input, NativeSelect } from '@opshub/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { ErrorLine, Labelled } from '@/features/recruit/actions';
import { getJson, send, useAction } from '@/lib/client';

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const STARTS = Array.from({ length: (toMin(POD_CLOSE) - toMin(POD_OPEN)) / POD_STEP_MIN }, (_, i) => toHhmm(toMin(POD_OPEN) + i * POD_STEP_MIN));
const lengthLabel = (m: number) => (m < 60 ? `${m} minutes` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m === 60 ? '1 hour' : `${m / 60} hours`);
const timeLabel = (hhmm: string) => formatPodTime(new Date(`2027-01-04T${hhmm}:00+05:30`));

export function DayPicker({ date }: { date: string }) {
  const router = useRouter();
  return (
    <Input type="date" aria-label="Go to day" className="w-auto" value={date} onChange={(e) => e.target.value && router.push(`/pods?date=${e.target.value}`)} />
  );
}

export function FindFreePod({ date: initial }: { date: string }) {
  const [date, setDate] = useState(initial);
  const [start, setStart] = useState('10:00');
  const [minutes, setMinutes] = useState(60);
  const [kind, setKind] = useState<PodKind>('MEETING');
  const [found, setFound] = useState<PodFreeView | null>(null);
  const [looking, setLooking] = useState(false);
  const [lookError, setLookError] = useState<string | null>(null);
  const { run, busy, error } = useAction();
  const [booked, setBooked] = useState<string | null>(null);

  async function look() {
    setLooking(true);
    setLookError(null);
    setBooked(null);
    try {
      setFound(await getJson<PodFreeView>(`/pods/free?${new URLSearchParams({ date, start, minutes: String(minutes) })}`));
    } catch (e) {
      setLookError(e instanceof Error ? e.message : 'Could not search');
    } finally {
      setLooking(false);
    }
  }

  async function book(spaceId: string, name: string) {
    if (!found) return;
    const ok = await run(() => send('POST', '/pods/bookings', { spaceId, kind, startsAt: found.startsAt, endsAt: found.endsAt }));
    if (ok) {
      setBooked(`${name} is booked for you.`);
      setFound({ ...found, spaces: found.spaces.filter((s) => s.id !== spaceId) });
    }
  }

  return (
    <div data-testid="find-free-pod">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void look();
        }}
      >
        <Labelled label="Date">{(id) => <Input id={id} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />}</Labelled>
        <div className="grid grid-cols-2 gap-3">
          <Labelled label="Start">
            {(id) => (
              <NativeSelect id={id} value={start} onChange={(e) => setStart(e.target.value)}>
                {STARTS.map((s) => (
                  <option key={s} value={s}>
                    {timeLabel(s)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Labelled>
          <Labelled label="Length">
            {(id) => (
              <NativeSelect id={id} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
                {POD_LENGTHS.map((m) => (
                  <option key={m} value={m}>
                    {lengthLabel(m)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Labelled>
        </div>
        <Button type="submit" disabled={looking}>
          {looking ? 'Looking...' : 'Find free pods'}
        </Button>
      </form>
      <ErrorLine>{lookError}</ErrorLine>
      {found ? (
        <div className="mt-4 border-t border-border pt-3" aria-live="polite">
          <p className="mb-2 text-sm text-muted">
            {formatPodTime(found.startsAt)} to {formatPodTime(found.endsAt)}
          </p>
          {found.closedReason ? (
            <p className="text-sm">{found.closedReason}.</p>
          ) : found.spaces.length === 0 ? (
            <p className="text-sm">No pod is free for the whole time. Try another time or a shorter length.</p>
          ) : (
            <>
              <Labelled label="For" className="mb-2">
                {(id) => (
                  <NativeSelect id={id} value={kind} onChange={(e) => setKind(e.target.value as PodKind)}>
                    {POD_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {POD_KIND_LABELS[k]}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </Labelled>
              <ul className="flex flex-col gap-2" data-testid="free-pods">
                {found.spaces.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 rounded-md bg-leaf-soft px-3 py-2 text-sm text-success-ink">
                    <span className="font-medium">{s.name}</span>
                    <Button size="sm" disabled={busy} onClick={() => void book(s.id, s.name)}>
                      Book
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <ErrorLine>{error}</ErrorLine>
          {booked ? <p className="mt-2 text-sm text-success">{booked}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/** "Book for later": find a room for a day, time and length, and book it. */
export function BookForLater({ date }: { date: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Icon name="plus" size={17} />
          Book for later
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Find a free pod</DialogTitle>
          <DialogDescription>Pick a day, a start time and a length. Times are India time.</DialogDescription>
        </DialogHeader>
        <FindFreePod date={date} />
      </DialogContent>
    </Dialog>
  );
}
