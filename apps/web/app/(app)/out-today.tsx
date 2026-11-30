// "Out today" (PRD 3.1): who in your team, or within your leave scope, is away today. Names and half
// days only; the API never sends the kind or reason here.
import type { HalfDayPart } from '@opshub/shared';
import { Card, Chip, Label } from '@opshub/ui';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/format';

interface OutTodayView {
  userId: string;
  userName: string;
  teamId: string | null;
  endDate: string;
  halfDay: boolean;
  halfDayPart: HalfDayPart | null;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

export async function OutToday({ className, hideWhenEmpty = false }: { className?: string; hideWhenEmpty?: boolean }) {
  const out = await api<OutTodayView[]>('/leave/out-today').catch(() => [] as OutTodayView[]);
  if (out.length === 0 && hideWhenEmpty) return null;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

  return (
    <Card className={className} data-testid="out-today">
      <div className="flex items-center justify-between gap-2">
        <Label>Out today</Label>
        <Chip tone={out.length ? 'warning' : 'muted'}>{out.length ? `${out.length} away` : 'Everyone in'}</Chip>
      </div>
      {out.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Nobody in your team is on leave today.</p>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2">
          {out.map((o) => {
            const back = o.endDate.slice(0, 10) > today ? `back after ${formatDay(o.endDate)}` : null;
            const half = o.halfDay ? (o.halfDayPart === 'FIRST' ? '1st half' : o.halfDayPart === 'SECOND' ? '2nd half' : 'half day') : null;
            return (
              <li key={o.userId} className="flex items-center gap-2 rounded-full border border-border bg-canvas py-1 pr-3 pl-1">
                <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-surface-alt text-[11px] font-semibold">
                  {initials(o.userName)}
                </span>
                <span className="text-sm font-medium">{o.userName}</span>
                {half || back ? <span className="text-xs text-muted">· {half ?? back}</span> : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
