// A number tile (redesign, Dec 2026): an icon square, a large number, a short label, and a tag
// that says whether the number is good news. Used on Home, My tasks, Leave and HR.
import { Card, Chip, BigNumber, type ChipTone } from '@opshub/ui';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';

/** The icon square's colour. Each one means the same thing everywhere (screen review, colours page). */
export type StatColor = 'red' | 'orange' | 'blue' | 'purple' | 'green' | 'grey';

const SQUARE: Record<StatColor, string> = {
  red: 'bg-error-soft text-error-ink',
  orange: 'bg-warning-soft text-warning-ink',
  blue: 'bg-primary text-on-primary',
  purple: 'bg-primary text-on-primary',
  green: 'bg-leaf text-leaf-ink',
  grey: 'bg-surface-alt text-muted',
};

const TAG = {
  error: ['Do this first', 'danger'],
  warning: ['Check soon', 'warning'],
  good: ['All clear', 'success'],
} as const satisfies Record<string, readonly [string, ChipTone]>;

/** Large numbers, with their unit in normal letters: 7, "0m", "6h 30m", "45%", "3 days". Other values as text. */
function Figure({ value }: { value: number | ReactNode }) {
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string') return <>{text}</>;
  const parts = text.split(' ').map((w): { n: string | null; unit?: string } => {
    const m = /^(\d[\d.,]*)([a-z%]*)$/i.exec(w);
    return m ? { n: m[1]!, unit: m[2] } : { n: null, unit: w };
  });
  if (parts[0]?.n === null) return <span className="font-display text-[24px] leading-none font-medium tracking-[-0.04em]">{text}</span>;
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5">
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i ? ' ' : null}
          {p.n ? <BigNumber value={p.n} height={24} unit={p.unit ? <span className="font-display text-[22px]">{p.unit}</span> : undefined} className="h-6 gap-1" /> : <span className="font-display text-[20px] leading-none">{p.unit}</span>}
        </Fragment>
      ))}
    </span>
  );
}

export function StatCard({
  label,
  value,
  icon,
  color = 'grey',
  href,
  tone,
  zeroGood,
  hint,
  action,
  tag,
  good,
  testId,
}: {
  label: string;
  value: number | ReactNode;
  icon: IconName;
  color?: StatColor;
  href?: string;
  /** Colours the number and adds a tag: red "Do this first" or amber "Check soon". */
  tone?: 'error' | 'warning';
  /** Nothing is good news (overdue, at risk): at 0 a green "All clear" tag shows. */
  zeroGood?: boolean;
  hint?: string;
  /** A short link at the right instead of a tag, like "Pick one". */
  action?: string;
  /** Own words for the tag, like "Has room" instead of "All clear". */
  tag?: string;
  /** Shows the green tag even when the number is not 0 (with `tag`, e.g. "Has room"). */
  good?: boolean;
  testId?: string;
}) {
  const state = tone ?? ((zeroGood && value === 0) || good ? 'good' : undefined);
  const body = (
    <Card className={`flex h-full min-h-[92px] items-center gap-x-3.5 gap-y-2 px-4 py-3 transition-colors max-sm:flex-wrap ${href ? 'group-hover:bg-canvas' : ''}`}>
      <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-md ${SQUARE[color]}`}>
        <Icon name={icon} size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={`block leading-none ${tone === 'error' ? 'text-error' : tone === 'warning' ? 'text-warning-ink' : ''}`}
        >
          <Figure value={value} />
        </span>
        <span className="mt-1.5 block text-[14.5px] leading-snug text-muted">{label}</span>
        {hint ? <span className="block truncate text-[13px] text-muted">{hint}</span> : null}
      </span>
      {action ? (
        <span className="flex shrink-0 items-center gap-1 text-[14px] font-semibold text-link underline underline-offset-4">
          {action} <Icon name="open" size={14} />
        </span>
      ) : state ? (
        <span className="flex shrink-0 max-sm:w-full">
          <Chip tone={TAG[state][1]}>{tag ?? TAG[state][0]}</Chip>
        </span>
      ) : null}
    </Card>
  );
  const id = testId ?? `stat-${label}`;
  return href ? (
    <Link href={href} className="group block" data-testid={id}>
      {body}
    </Link>
  ) : (
    <div data-testid={id}>{body}</div>
  );
}
