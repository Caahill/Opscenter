// A round progress ring (SVG): hours logged today on the Daily Log, priorities done on the Weekly Plan.
import type { ReactNode } from 'react';

export function ProgressRing({
  value,
  size = 128,
  stroke = 12,
  barClassName = 'text-primary',
  label,
  children,
}: {
  /** 0 to 100. */
  value: number;
  size?: number;
  stroke?: number;
  /** Text colour class for the filled part, e.g. "text-success". */
  barClassName?: string;
  /** Read out by screen readers, e.g. "2h of 8h logged today". */
  label: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div role="img" aria-label={label} className="relative shrink-0" style={{ width: size, height: size }}>
      <svg aria-hidden width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} stroke="currentColor" className="text-surface-alt" />
        {pct > 0 ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            stroke="currentColor"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct / 100)}
            className={`transition-[stroke-dashoffset] duration-500 ${barClassName}`}
          />
        ) : null}
      </svg>
      <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
        {children}
      </div>
    </div>
  );
}
