// Keyword movement as mirrored bars (PRD 6.4): three thin lines up and three down per row, on one
// scale. Used on Rankings and, with `dark`, on the Home card.
export interface MovementRow {
  label: string;
  up: number;
  down: number;
  /** Extra line in the pop-up, such as "12 no change". */
  note?: string;
}

/** The two halves, with a small gap at the middle. */
const MIDDLE = 8;
/** Something that moved always shows, however small. */
const SMALLEST = 6;

function Lines({ size, className, up }: { size: number; className: string; up: boolean }) {
  return (
    <span aria-hidden className={`flex justify-center gap-[1.5px] sm:gap-[3.5px] ${up ? 'items-end' : 'items-start'}`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={`w-[2px] sm:w-[2.5px] ${className}`} style={{ height: size }} />
      ))}
    </span>
  );
}

export function MovementBars({ rows, dark = false, height = 286, label = 'Keywords that moved up and down' }: { rows: MovementRow[]; dark?: boolean; height?: number; label?: string }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.up, r.down]));
  const half = (height - MIDDLE) / 2;
  const size = (n: number) => (n > 0 ? Math.max(SMALLEST, Math.round((n / max) * half)) : 0);
  return (
    <ul aria-label={label} className="flex w-full" style={{ height }}>
      {rows.map((r, i) => (
        <li key={`${r.label}-${i}`} className="group relative min-w-0 max-w-[56px] flex-1 hover:opacity-80">
          <span className="grid h-full" style={{ gridTemplateRows: `${half}px ${half}px`, rowGap: MIDDLE }}>
            <Lines up size={size(r.up)} className={dark ? 'bg-leaf' : 'bg-success'} />
            <Lines up={false} size={size(r.down)} className={dark ? 'bg-white/75' : 'bg-primary'} />
          </span>
          <span className="sr-only">
            {r.label}: {r.up} up, {r.down} down{r.note ? `, ${r.note}` : ''}
          </span>
          <span
            aria-hidden
            className={`pointer-events-none absolute top-1/2 z-10 hidden w-max max-w-[200px] -translate-y-1/2 rounded-lg bg-canvas px-3 py-2 text-[13px] text-body shadow-panel group-hover:block ${i < rows.length / 2 ? 'left-full' : 'right-full'}`}
          >
            <b className="block font-semibold">{r.label}</b>
            {r.up} up, {r.down} down
            {r.note ? <span className="block text-muted">{r.note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
