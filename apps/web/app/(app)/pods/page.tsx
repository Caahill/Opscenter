// Pods (PRD 9): which office room is free right now, and the day as a timeline, for interviews and
// meetings. 09:30 to 18:30 India time, Monday to Friday.
import { DEFAULT_TIMEZONE, formatPodTime, shiftPodDay, todayIn, type PodDayView, type PodNowView, type PodSpaceView } from '@opshub/shared';
import { buttonVariants, Card, cn, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { Icon } from '@/components/icons';
import { api, getMe } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { LiveRefresh } from '@/lib/realtime';
import { DayGrid } from './day-grid';
import { BookForLater, DayPicker } from './find-free';
import { RoomCard } from './room-card';
import { SpacesAdmin } from './spaces-admin';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export default async function PodsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date: asked } = await searchParams;
  const today = todayIn(DEFAULT_TIMEZONE);
  // Weekends have no pod hours: show the next working day.
  const date = shiftPodDay(asked && DAY.test(asked) ? asked : today, 0);
  const [me, day, now, todayView] = await Promise.all([getMe(), api<PodDayView>(`/pods/day?date=${date}`), api<PodNowView[]>('/pods/now'), date === today ? null : api<PodDayView>(`/pods/day?date=${today}`)]);
  const canManage = me.permissions.includes('pods.manage');
  const spaces = canManage ? await api<PodSpaceView[]>('/pods/spaces') : [];
  const link = (d: string) => `/pods?date=${d}`;
  const round = cn(buttonVariants({ variant: 'outline', size: 'icon' }));
  const free = now.filter((n) => n.state === 'FREE').length;
  const open = now.some((n) => n.state !== 'CLOSED');
  const at = Date.now();
  const bookings = (todayView ?? day).bookings;
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));

  return (
    <div>
      <LiveRefresh events={['pods.changed', 'notification.new']} />
      {/* "Free until" moves on as the clock does. */}
      <AutoRefresh seconds={60} />
      <PageHeader title="Pods" count={open ? `${free} of ${now.length} free` : 'closed now'} description="See which room is free right now, and book it for an interview or meeting." actions={<BookForLater date={date} />} />

      <section aria-label="Each space now" className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {now.map((n) => (
          <RoomCard key={n.spaceId} room={n} bookings={bookings.filter((b) => b.spaceId === n.spaceId)} now={at} />
        ))}
      </section>

      <Card className="mt-2 px-0">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 px-[22px]">
          <div>
            <h2 className="font-display text-[18px] font-semibold tracking-[-0.02em]">{date === today ? 'Today' : weekday}</h2>
            <p className="mt-0.5 text-[15.5px] text-muted">
              {formatDay(date)}.{date === today && open ? ` The green line is now, ${formatPodTime(new Date(at))}.` : ''} Click an empty time to book it.
            </p>
          </div>
          <nav aria-label="Change day" className="flex flex-wrap items-center gap-1.5">
            <DayPicker date={date} />
            <Link className={round} href={link(shiftPodDay(date, -1))} aria-label="Previous day">
              <Icon name="chevron" size={17} className="rotate-180" />
            </Link>
            <Link className={cn(buttonVariants({ variant: 'outline' }))} href={link(shiftPodDay(today, 0))}>
              Today
            </Link>
            <Link className={round} href={link(shiftPodDay(date, 1))} aria-label="Next day">
              <Icon name="chevron" size={17} />
            </Link>
          </nav>
        </div>
        {day.holiday ? (
          <p role="status" className="mx-[22px] mb-4 rounded-lg bg-warning-soft px-4 py-3 text-[15px] text-warning-ink" data-testid="pod-holiday">
            Office holiday: {day.holiday}. Pods cannot be booked today.
          </p>
        ) : null}
        <DayGrid day={day} />
      </Card>

      {canManage ? (
        <div className="mt-2">
          <SpacesAdmin spaces={spaces} />
        </div>
      ) : null}
    </div>
  );
}
