// A number card from the screen review (Dec 2026): a coloured icon square, the number, a short
// label, and a tag that says whether the number is good news. Used on Home and My tasks.
import { Card } from '@opshub/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

/** The icon square's colour. Each one means the same thing everywhere (screen review, colours page). */
export type StatColor = 'red' | 'orange' | 'blue' | 'purple' | 'green' | 'grey';

const SQUARE: Record<StatColor, string> = {
  red: 'bg-error/10 text-error',
  orange: 'bg-[#fff4e5] text-[#c2410c]',
  blue: 'bg-[#e8f3ff] text-link',
  purple: 'bg-[#f1edfd] text-[#6647f0]',
  green: 'bg-success/10 text-success',
  grey: 'bg-surface-alt text-muted',
};

const TAG = {
  error: ['Do this first', 'bg-error/10 text-error'],
  warning: ['Check soon', 'bg-[#fff4e5] text-[#b45309]'],
  good: ['All clear', 'bg-success/10 text-success'],
} as const;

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
    <Card className={`flex h-full items-center gap-3.5 px-4 py-4 transition-colors ${href ? 'group-hover:border-border-strong' : ''}`}>
      <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${SQUARE[color]}`}>
        <Icon name={icon} size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={`block font-display text-[26px] font-[650] leading-none tracking-[-0.03em] tabular-nums ${tone === 'error' ? 'text-error' : tone === 'warning' ? 'text-[#b45309]' : ''}`}
        >
          {value}
        </span>
        <span className="mt-1 block text-[13px] leading-snug text-muted">{label}</span>
        {hint ? <span className="block truncate text-[12px] text-muted">{hint}</span> : null}
      </span>
      {action ? (
        <span className="shrink-0 text-[13px] font-medium text-link group-hover:underline">{action} →</span>
      ) : state ? (
        <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${TAG[state][1]}`}>{tag ?? TAG[state][0]}</span>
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
