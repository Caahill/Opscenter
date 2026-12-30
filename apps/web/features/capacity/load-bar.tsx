// Assigned hours against available hours (PRD 3.3), as a short bar and a percentage.

export function LoadBar({ m }: { m: { utilisationPct: number | null; over: boolean; assignedH: number } }) {
  const pct = m.utilisationPct ?? (m.assignedH > 0 ? 100 : 0);
  // Green = has room, orange = almost full (85% or more), red = too much.
  const level = m.over ? 'over' : pct >= 85 ? 'full' : 'room';
  const bar = { over: 'bg-error-solid', full: 'bg-warning', room: 'bg-success' }[level];
  const tag = { over: ['Too much', 'text-error'], full: ['Almost full', 'text-warning-ink'], room: ['Has room', 'text-success-ink'] }[level];
  return (
    <div className="flex items-center gap-2">
      <div className="h-2.5 w-28 overflow-hidden rounded-full bg-track" aria-hidden>
        <div className={`h-full ${bar}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <span className={`text-[13px] tabular-nums ${m.over ? 'font-semibold text-error' : 'text-muted'}`}>
        {m.utilisationPct === null ? (m.assignedH > 0 ? 'no hours left' : '-') : `${m.utilisationPct}%`}
      </span>
      <span className={`whitespace-nowrap text-[12px] font-semibold ${tag[1]}`}>{tag[0]}</span>
    </div>
  );
}
