// Pods (PRD 9): which office space is free and when, for interviews and meetings. Day view of
// 09:30 to 18:30 India time, Monday to Friday, one column per space; free time in green.
import { DEFAULT_TIMEZONE, podNowText, shiftPodDay, todayIn, type PodDayView, type PodNowView, type PodSpaceView } from '@opshub/shared';
import { Card, Chip, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { api, getMe } from '@/lib/api';
import { formatDay } from '@/lib/format';
import { LiveRefresh } from '@/lib/realtime';
import { DayGrid } from './day-grid';
import { DayPicker, FindFreePod } from './find-free';
import { SpacesAdmin } from './spaces-admin';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export default async function PodsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date: asked } = await searchParams;
  const today = todayIn(DEFAULT_TIMEZONE);
  // Weekends have no pod hours: show the next working day.
  const date = shiftPodDay(asked && DAY.test(asked) ? asked : today, 0);
  const [me, day, now] = await Promise.all([getMe(), api<PodDayView>(`/pods/day?date=${date}`), api<PodNowView[]>('/pods/now')]);
  const canManage = me.permissions.includes('pods.manage');
  const spaces = canManage ? await api<PodSpaceView[]>('/pods/spaces') : [];
  const link = (d: string) => `/pods?date=${d}`;

  return (
    <div>
      <LiveRefresh events={['pods.changed']} />
      {/* "Free until" moves on as the clock does. */}
      <AutoRefresh seconds={60} />
      <PageHeader title="Pods" description="Which office space is free and when. Click a green time to book it for an interview or a meeting. All times are India time." />

      <section aria-label="Each space now" className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {now.map((n) => (
          <Card key={n.spaceId} className="flex items-center justify-between gap-3 px-4 py-3" data-testid="pod-now">
            <div className="min-w-0">
              <p className="truncate font-semibold">{n.spaceName}</p>
              <p className="text-sm text-muted">{podNowText(n)}</p>
            </div>
            <Chip tone={n.state === 'FREE' ? 'success' : n.state === 'BOOKED' ? 'warning' : 'muted'}>{n.state === 'FREE' ? 'Free' : n.state === 'BOOKED' ? 'Booked' : 'Closed'}</Chip>
          </Card>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{formatDay(date)}</h2>
              <p className="text-sm text-muted">{date === today ? 'Today' : new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })}</p>
            </div>
            <nav aria-label="Change day" className="flex flex-wrap items-center gap-2">
              <Link className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface" href={link(shiftPodDay(date, -1))}>
                Previous day
              </Link>
              <Link className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface" href={link(shiftPodDay(today, 0))}>
                Today
              </Link>
              <Link className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface" href={link(shiftPodDay(date, 1))}>
                Next day
              </Link>
              <DayPicker date={date} />
            </nav>
          </div>
          {day.holiday ? (
            <p role="status" className="mb-4 rounded-md border border-[#fdba74] bg-pale-orange px-3 py-2 text-sm text-[#b45309]" data-testid="pod-holiday">
              Office holiday: {day.holiday}. Pods cannot be booked today.
            </p>
          ) : null}
          <DayGrid day={day} />
        </Card>

        <aside className="flex flex-col gap-6">
          <FindFreePod date={date} />
          {canManage ? <SpacesAdmin spaces={spaces} /> : null}
        </aside>
      </div>
    </div>
  );
}
