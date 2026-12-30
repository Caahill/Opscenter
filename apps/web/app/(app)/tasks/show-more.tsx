'use client';
// The rows of one task group: the first few, then "Show 12 more" for the rest.
import { Children, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';

export function ShowMore({ children, first = 5 }: { children: ReactNode; first?: number }) {
  const [all, setAll] = useState(false);
  const rows = Children.toArray(children);
  const hidden = all ? 0 : Math.max(0, rows.length - first);
  return (
    <>
      <ul className="divide-y divide-border">{hidden ? rows.slice(0, first) : rows}</ul>
      {hidden || all ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="flex min-h-[60px] w-full items-center justify-center gap-2.5 border-t border-border text-[15px] font-semibold last:rounded-b-section hover:bg-surface"
        >
          <Icon name="chevron" size={16} className={all ? '-rotate-90' : 'rotate-90'} />
          {all ? 'Show fewer' : `Show ${hidden} more`}
        </button>
      ) : null}
    </>
  );
}
