// The redesign's figures: dot-matrix numbers and tick bars (docs/DESIGN.md). Plain SVG and CSS, so
// they work in server components. Screen readers and tests read the real number, not the dots.
import type { ReactNode } from 'react';
import { cn } from './utils';

// 5 x 7 dots per digit.
const GLYPHS: Record<string, string[]> = {
  '0': ['..#..', '.#.#.', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  '1': ['..#..', '.##..', '#.#..', '..#..', '..#..', '..#..', '#####'],
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  '3': ['#####', '....#', '...#.', '..##.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '#.##.', '##..#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#..##', '.##.#', '....#', '...#.', '.##..'],
};
// Narrow marks used inside figures such as "1,028" and "7.5".
const MARKS: Record<string, { w: number; rows: string[] }> = {
  ',': { w: 1, rows: ['.', '.', '.', '.', '.', '#', '#'] },
  '.': { w: 1, rows: ['.', '.', '.', '.', '.', '.', '#'] },
  '-': { w: 3, rows: ['...', '...', '...', '###', '...', '...', '...'] },
};
const GAP = 0.7;

/** A number drawn in dots. Anything that is not digits is shown as normal large text. */
export function DotNumber({ value, height = 42, unit, className }: { value: number | string; height?: number; unit?: ReactNode; className?: string }) {
  const text = String(value);
  const chars = [...text];
  const drawable = chars.length > 0 && chars.every((c) => GLYPHS[c] || MARKS[c]);
  let x = 0;
  const cells: Array<[number, number]> = [];
  if (drawable) {
    for (const c of chars) {
      const rows = GLYPHS[c] ?? MARKS[c]!.rows;
      rows.forEach((row, y) => [...row].forEach((dot, i) => (dot === '#' ? cells.push([x + i, y]) : null)));
      x += (GLYPHS[c] ? 5 : MARKS[c]!.w) + GAP;
    }
  }
  const width = x - GAP;
  return (
    <span className={cn('inline-flex items-baseline gap-2', className)}>
      {drawable ? (
        <>
          <svg aria-hidden height={height} width={(height / 7) * width} viewBox={`0 0 ${width} 7`} fill="currentColor" className="shrink-0">
            {cells.map(([cx, cy]) => (
              <rect key={`${cx}-${cy}`} x={cx + 0.04} y={cy + 0.04} width="0.92" height="0.92" rx="0.06" />
            ))}
          </svg>
          <span className="sr-only">{text}</span>
        </>
      ) : (
        <span style={{ fontSize: height * 0.9, lineHeight: 1 }} className="font-medium tracking-[-0.05em]">
          {text}
        </span>
      )}
      {unit ? (
        <span style={{ fontSize: Math.max(18, height * 0.62), lineHeight: 1 }} className="font-normal">
          {unit}
        </span>
      ) : null}
    </span>
  );
}

export interface TickGroup {
  count: number;
  /** A Tailwind background class, e.g. bg-success. */
  className: string;
  /** Height of these ticks as a percentage of the bar (100 by default). */
  heightPct?: number;
}

/**
 * One thin upright line per item, in coloured groups. `spread` fills the width; otherwise lines keep
 * a fixed gap. Always decorative: the same numbers are written next to it.
 */
export function Ticks({ groups, height = 46, width = 4, gap = 7, spread = false, max = 120, className }: { groups: TickGroup[]; height?: number; width?: number; gap?: number; spread?: boolean; max?: number; className?: string }) {
  const total = groups.reduce((n, g) => n + g.count, 0);
  // Very long lists are drawn to scale, never dropping a group that has something in it.
  const scale = total > max ? max / total : 1;
  return (
    <div aria-hidden className={cn('flex max-w-full items-end overflow-hidden', spread ? 'justify-between' : '', className)} style={{ height, gap: spread ? 1 : gap }}>
      {groups.flatMap((g, gi) =>
        Array.from({ length: g.count > 0 ? Math.max(1, Math.round(g.count * scale)) : 0 }, (_, i) => (
          <span key={`${gi}-${i}`} className={cn('shrink-0 rounded-full', g.className)} style={{ width, height: `${g.heightPct ?? 100}%` }} />
        )),
      )}
    </div>
  );
}

/** The round progress ring with words in the middle. */
export function Ring({ value, size = 128, stroke = 13, children, className, trackClassName = 'text-track', barClassName = 'text-success' }: { value: number; size?: number; stroke?: number; children?: ReactNode; className?: string; trackClassName?: string; barClassName?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <span className={cn('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }}>
      <svg aria-hidden width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none" strokeWidth={stroke} className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="currentColor" className={trackClassName} />
        {v > 0 ? <circle cx={size / 2} cy={size / 2} r={r} stroke="currentColor" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} className={barClassName} /> : null}
      </svg>
      <span className="relative text-center">{children}</span>
    </span>
  );
}

/** Initials in a circle. */
export function Avatar({ name, size = 36, className }: { name: string; size?: number; className?: string }) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]!)
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span aria-hidden className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-primary font-bold text-on-primary', className)} style={{ width: size, height: size, fontSize: Math.max(9, size * 0.34) }}>
      {letters}
    </span>
  );
}
