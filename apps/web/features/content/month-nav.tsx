// The month with round previous and next buttons, shared by the Content, Social Media and Design trackers.
import Link from 'next/link';
import { Icon } from '@/components/icons';
import { monthName, shiftMonth } from './content-parts';

const round = 'inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-border-strong bg-canvas hover:bg-surface';

export function MonthNav({ path, month }: { path: string; month: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <Link href={`${path}?month=${shiftMonth(month, -1)}`} aria-label="Previous month" className={round}>
        <Icon name="chevron" size={16} className="rotate-180" />
      </Link>
      <h2 className="text-center font-display text-[20px] font-semibold tracking-[-0.035em] whitespace-nowrap">{monthName(month)}</h2>
      <Link href={`${path}?month=${shiftMonth(month, 1)}`} aria-label="Next month" className={round}>
        <Icon name="chevron" size={16} />
      </Link>
    </div>
  );
}
