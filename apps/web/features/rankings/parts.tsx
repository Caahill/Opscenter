// Ranking dashboard pieces shared by the list and the client page (PRD 6.4).
import { DEPARTMENT_LABELS, type RankingDepartment, type RankingSummaryView } from '@opshub/shared';
import { Card, Chip, BigNumber } from '@opshub/ui';
import type { ReactNode } from 'react';
import { formatDate } from '@/lib/format';

/** Check dates are calendar days, so they are shown as stored, not shifted by time zone. */
export const rankDay = (d: string) => formatDate(`${d.slice(0, 10)}T00:00:00.000Z`, 'UTC');

export const teamLabel = (d: RankingDepartment) => DEPARTMENT_LABELS[d];

export function Stat({ label, value, tone, hint }: { label: string; value: ReactNode; tone?: 'success' | 'error'; hint?: string }) {
  const colour = tone === 'success' ? 'text-success' : tone === 'error' ? 'text-error' : '';
  return (
    <Card className="h-full">
      <p className={`flex h-[30px] items-center ${colour}`}>
        {typeof value === 'number' || typeof value === 'string' ? <BigNumber value={value} height={30} /> : <span className="font-display text-[26px] leading-none font-medium">{value}</span>}
      </p>
      <p className="mt-4 text-[16px] font-semibold tracking-[-0.02em]">{label}</p>
      {hint ? <p className="mt-0.5 text-[14.5px] text-muted">{hint}</p> : null}
    </Card>
  );
}

/** Position as shown in tables: "-" when not in the top 100. */
export const pos = (p: number | null) => (p === null ? '-' : String(p));

/** Places moved, up is good. `fresh` is what to show when there is nothing to compare with. */
export function Change({ now, before, fresh = 'new' }: { now: number | null; before: number | null; fresh?: 'new' | 'none' }) {
  if (before === null) return now !== null && fresh === 'new' ? <Chip tone="accent">New</Chip> : <span className="text-muted">-</span>;
  if (now === null) return <Chip tone="danger">Dropped out</Chip>;
  const moved = before - now;
  if (moved === 0) return <span className="text-muted">No change</span>;
  return moved > 0 ? (
    <span className="font-semibold text-success" aria-label={`Up ${moved}`}>
      ▲ {moved}
    </span>
  ) : (
    <span className="font-medium text-error" aria-label={`Down ${-moved}`}>
      ▼ {-moved}
    </span>
  );
}

export function ReportChip({ sentAt }: { sentAt: string | null }) {
  return sentAt ? <Chip tone="success">Sent {formatDate(sentAt)}</Chip> : <Chip tone="warning">Not sent</Chip>;
}

/** Clients for the picker, once each, by name: only those with a ranking run, as in SERP Console. */
export function clientOptions(list: Array<Pick<RankingSummaryView, 'clientId' | 'clientName'>>): Array<{ id: string; name: string }> {
  return [...new Map(list.map((r) => [r.clientId, r.clientName])).entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}
