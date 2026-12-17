'use client';
// Overview chart (PRD 6.4): keywords that moved up (above the line) and down (below) at each run date.
// Diverging bars on one axis, blue up and red down (palette checked for colour blindness), with a
// legend, a hover tooltip per date and a table view.
import { useState } from 'react';

type Day = { date: string; improved: number; declined: number; unchanged: number };

const UP = '#257de0';
const DOWN = '#ec4647';
const fmt = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const short = (d: string) => fmt.format(new Date(`${d}T00:00:00Z`));

export function MovementChart({ days }: { days: Day[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  if (!days.length) return <p className="text-[14px] text-muted">No runs in the last year.</p>;

  const W = 720;
  const H = 240;
  const top = 16;
  const bottom = 28;
  const max = Math.max(1, ...days.map((d) => Math.max(d.improved, d.declined)));
  const half = (H - top - bottom) / 2;
  const mid = top + half;
  const slot = W / days.length;
  const bar = Math.max(4, Math.min(28, slot * 0.5));
  const h = (n: number) => (n / max) * (half - 4);
  // Label every date when they fit, otherwise about eight of them.
  const every = Math.max(1, Math.ceil(days.length / 8));
  const shown = hover === null ? null : days[hover]!;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-[13px]">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: UP }} /> Moved up
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: DOWN }} /> Moved down
        </span>
        <button type="button" onClick={() => setAsTable((t) => !t)} className="ml-auto text-muted underline-offset-2 hover:text-ink hover:underline">
          {asTable ? 'Show chart' : 'Show as table'}
        </button>
      </div>

      {asTable ? (
        <table className="w-full text-[14px]">
          <caption className="sr-only">Keyword movement per run date</caption>
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-medium">Run date</th>
              <th className="py-1 text-right font-medium">Moved up</th>
              <th className="py-1 text-right font-medium">Moved down</th>
              <th className="py-1 text-right font-medium">No change</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date} className="border-t border-border">
                <td className="py-1">{short(d.date)}</td>
                <td className="py-1 text-right">{d.improved}</td>
                <td className="py-1 text-right">{d.declined}</td>
                <td className="py-1 text-right">{d.unchanged}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Keywords that moved up and down at each run date" onMouseLeave={() => setHover(null)}>
            <line x1={0} x2={W} y1={mid} y2={mid} stroke="var(--color-border-strong)" strokeWidth={1} />
            {days.map((d, i) => {
              const x = i * slot + slot / 2 - bar / 2;
              const up = d.improved ? Math.max(4, h(d.improved)) : 0;
              const down = d.declined ? Math.max(4, h(d.declined)) : 0;
              return (
                <g key={d.date} opacity={hover === null || hover === i ? 1 : 0.45}>
                  {/* Rounded at the data end only, flat on the zero line. */}
                  {up > 0 ? <path d={`M${x},${mid - 1} v${-(up - 4)} a4,4 0 0 1 4,-4 h${bar - 8} a4,4 0 0 1 4,4 v${up - 4} z`} fill={UP} /> : null}
                  {down > 0 ? <path d={`M${x},${mid + 1} v${down - 4} a4,4 0 0 0 4,4 h${bar - 8} a4,4 0 0 0 4,-4 v${-(down - 4)} z`} fill={DOWN} /> : null}
                  {i % every === 0 ? (
                    <text x={i * slot + slot / 2} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--color-muted)">
                      {short(d.date)}
                    </text>
                  ) : null}
                  {/* Hit target: the whole column, bigger than the bars. */}
                  <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${short(d.date)}: ${d.improved} up, ${d.declined} down, ${d.unchanged} no change`} />
                </g>
              );
            })}
          </svg>
          {shown && hover !== null ? (
            <div
              role="status"
              className="pointer-events-none absolute top-2 z-10 rounded-md border border-border bg-canvas px-3 py-2 text-[13px] shadow-sm"
              style={{ left: `${Math.min(80, ((hover + 0.5) / days.length) * 100)}%` }}
            >
              <p className="font-medium">{short(shown.date)}</p>
              <p>
                <span aria-hidden style={{ color: UP }}>■</span> {shown.improved} up
              </p>
              <p>
                <span aria-hidden style={{ color: DOWN }}>■</span> {shown.declined} down
              </p>
              <p className="text-muted">{shown.unchanged} no change</p>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
