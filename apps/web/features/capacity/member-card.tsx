// One person's week on Capacity (PRD 3.3) as a dark card, with their week as one bar. White is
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

function WeekBar({ weeklyH, availableH, assignedH, level, height }: { weeklyH: number; availableH: number; assignedH: number; level: Level; height: number }) {
  const whole = Math.max(weeklyH, availableH, 1);
  // Someone on leave all week with work waiting still shows red, not grey.
  const given = level === 'over' && availableH === 0 ? whole : Math.min(availableH, assignedH);
  const pct = (h: number) => `${(h / whole) * 100}%`;
  return (
    <div aria-hidden className="flex overflow-hidden rounded-xl bg-white/20" style={{ height }}>
      <span className={GIVEN[level]} style={{ width: pct(given) }} />
      <span className="bg-leaf" style={{ width: pct(Math.max(0, availableH - given)) }} />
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
  /** Leave and holidays, at the right under the bar. */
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
        <WeekBar weeklyH={weeklyH} availableH={week.availableH} assignedH={week.assignedH} level={level} height={large ? 56 : 12} />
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
