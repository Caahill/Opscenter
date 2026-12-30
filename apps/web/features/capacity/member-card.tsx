// One person's week on Capacity (PRD 3.3) as a dark card: a line per slice of their week. White is
// work given (orange when almost full, red when too much), green is free, grey is leave or holiday.
import type { MemberCapacityView } from '@opshub/shared';
import { Avatar, Chip } from '@opshub/ui';
import type { ReactNode } from 'react';
import { hours, plural } from '@/lib/format';

export type Level = 'room' | 'full' | 'over';
/** Green = has room, orange = almost full (85% or more), red = too much. */
export const levelOf = (m: { utilisationPct: number | null; over: boolean; assignedH: number }): Level =>
  m.over ? 'over' : (m.utilisationPct ?? (m.assignedH > 0 ? 100 : 0)) >= 85 ? 'full' : 'room';

const CHIP: Record<Level, { text: string; tone: 'success' | 'warning' | 'danger'; className?: string }> = {
  room: { text: 'Has room', tone: 'success' },
  full: { text: 'Almost full', tone: 'warning' },
  over: { text: 'Too much', tone: 'danger', className: 'bg-error-solid' },
};
const GIVEN: Record<Level, string> = { room: 'bg-canvas', full: 'bg-warning', over: 'bg-error-solid' };

function WeekTicks({ weeklyH, availableH, assignedH, level, count, height }: { weeklyH: number; availableH: number; assignedH: number; level: Level; count: number; height: number }) {
  const whole = Math.max(weeklyH, availableH, 1);
  const free = Math.round((availableH / whole) * count);
  const given = Math.min(free, assignedH > 0 ? Math.max(1, Math.round((assignedH / whole) * count)) : 0);
  // Someone on leave all week with work waiting still shows red, not grey.
  const colour = (i: number) => (i < given || (level === 'over' && free === 0) ? GIVEN[level] : i < free ? 'bg-leaf' : 'bg-white/20');
  return (
    <div aria-hidden className="flex items-end gap-px sm:gap-[1.5px]" style={{ height }}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={`min-w-px flex-1 rounded-full ${colour(i)}`} style={{ height: i % 16 === 0 ? '100%' : '72%' }} />
      ))}
    </div>
  );
}

const away = (m: { leaveDays: number; holidayDays: number }) =>
  [m.leaveDays ? `${plural(m.leaveDays, 'day')} leave` : null, m.holidayDays ? `${plural(m.holidayDays, 'day')} holiday` : null].filter(Boolean).join(', ');

export function WeekCard({
  name,
  avatar,
  sub,
  weeklyH,
  week,
  note,
  large = false,
}: {
  name: string;
  avatar?: ReactNode;
  sub: string;
  weeklyH: number;
  week: { availableH: number; assignedH: number; utilisationPct: number | null; over: boolean };
  /** Leave and holidays, at the right under the lines. */
  note?: string;
  large?: boolean;
}) {
  const level = levelOf(week);
  const chip = CHIP[level];
  return (
    <div className={`flex h-full flex-col rounded-section bg-night text-on-primary ${large ? 'min-h-[329px] p-[22px]' : 'p-[18px]'}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {avatar ?? <Avatar name={name} size={large ? 46 : 38} className="bg-leaf text-leaf-ink" />}
        <div className="min-w-0 flex-1 basis-24">
          <p className={`truncate font-semibold tracking-[-0.02em] ${large ? 'font-display text-[18px]' : 'text-[16px]'}`}>{name}</p>
          <p className="truncate text-[14.5px] text-white/75">{sub}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {large ? <span className="text-[15px] font-semibold whitespace-nowrap">{hours(week.assignedH)} assigned</span> : null}
          <Chip tone={chip.tone} className={chip.className}>
            {chip.text}
          </Chip>
        </div>
      </div>
      <div className={`mt-auto ${large ? 'pt-10' : 'pt-5'}`}>
        <WeekTicks weeklyH={weeklyH} availableH={week.availableH} assignedH={week.assignedH} level={level} count={large ? 121 : 81} height={large ? 150 : 72} />
      </div>
      <p className="mt-3 flex flex-wrap justify-between gap-x-3 text-[15px] font-medium">
        <span className="text-leaf">
          {large ? null : <span className="text-on-primary">{hours(week.assignedH)} assigned, </span>}
          {hours(week.availableH)} available
          {week.assignedH > 0 ? <span className="text-white/75">{week.utilisationPct === null ? ', no hours left' : `, ${week.utilisationPct}% busy`}</span> : null}
        </span>
        {note ? <span className="text-white/75">{note}</span> : null}
      </p>
    </div>
  );
}

export function MemberCard({ m, teamName, large }: { m: MemberCapacityView; teamName: string; large?: boolean }) {
  // "No time guess": open tasks with no hours written on them, so the numbers may be too low.
  const guess = m.unestimatedCount ? `${plural(m.unestimatedCount, 'task')} with no time guess` : '';
  return (
    <div className="h-full min-w-0" data-testid="capacity-member" data-over={m.over ? 'true' : 'false'}>
      <WeekCard name={m.name} sub={`${teamName}, ${hours(m.weeklyCapacityH)} a week`} weeklyH={Number(m.weeklyCapacityH)} week={m} note={[away(m), guess].filter(Boolean).join(' · ')} large={large} />
    </div>
  );
}
