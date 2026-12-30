'use client';
// Overview chart (PRD 6.4): keywords that moved up and down at each run date, as mirrored bars, with
// the numbers per date on hover and a table view of every date.
import { useState } from 'react';
import { MovementBars } from './movement-bars';

type Day = { date: string; improved: number; declined: number; unchanged: number };

const fmt = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const short = (d: string) => fmt.format(new Date(`${d}T00:00:00Z`));
/** Run dates that fit in the chart. The table has every one of them. */
const SHOWN = 30;

export function MovementChart({ days }: { days: Day[] }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="mr-auto text-[17px] font-semibold tracking-[-0.02em]">Keyword movement</h2>
        {days.length ? (
          <>
            <span className="inline-flex items-center gap-1.5 text-[14.5px]">
              <span aria-hidden className="size-2 rounded-full bg-success" /> Moved up
            </span>
            <span className="inline-flex items-center gap-1.5 text-[14.5px]">
              <span aria-hidden className="size-2 rounded-full bg-primary" /> Moved down
            </span>
            <button type="button" onClick={() => setAsTable((t) => !t)} className="min-h-9 pl-2 text-[14.5px] font-semibold hover:underline">
              {asTable ? 'Show chart' : 'Show as table'}
            </button>
          </>
        ) : null}
      </div>
      {!days.length ? (
        <p className="mt-6 text-[15px] text-muted">No runs in the last year.</p>
      ) : asTable ? (
        <div className="mt-4 max-h-[320px] overflow-auto">
          <table className="w-full text-[15px]">
            <caption className="sr-only">Keyword movement per run date</caption>
            <thead>
              <tr className="text-left text-[13px] text-muted">
                <th className="py-1.5 font-medium">Run date</th>
                <th className="py-1.5 text-right font-medium">Moved up</th>
                <th className="py-1.5 text-right font-medium">Moved down</th>
                <th className="py-1.5 text-right font-medium">No change</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.date} className="border-t border-border tabular-nums">
                  <td className="py-1.5">{short(d.date)}</td>
                  <td className="py-1.5 text-right">{d.improved}</td>
                  <td className="py-1.5 text-right">{d.declined}</td>
                  <td className="py-1.5 text-right">{d.unchanged}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-7">
          <MovementBars
            label="Keywords that moved up and down at each run date"
            rows={days.slice(-SHOWN).map((d) => ({ label: short(d.date), up: d.improved, down: d.declined, note: `${d.unchanged} no change` }))}
          />
        </div>
      )}
    </>
  );
}
