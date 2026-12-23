// Shared pieces of the Recruitment screens (PRD 8) that need no browser code.
import { RECRUIT_CLOSED, RECRUIT_REJECTED, RECRUIT_STAGE_LABELS, type RecruitCount, type RecruitFunnelRow, type RecruitStage } from '@opshub/shared';
import { Card, Chip, Label, Progress, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, type ChipTone } from '@opshub/ui';

const tone = (s: RecruitStage): ChipTone =>
  RECRUIT_REJECTED.includes(s) ? 'danger' : ['JOINED', 'OFFER_ACCEPTED', 'SELECTED', 'JOINING_SCHEDULED'].includes(s) ? 'success' : s === 'ON_HOLD' || s === 'NEEDS_REVIEW' ? 'warning' : RECRUIT_CLOSED.includes(s) ? 'muted' : 'neutral';

export const StageChip = ({ stage }: { stage: RecruitStage }) => <Chip tone={tone(stage)}>{RECRUIT_STAGE_LABELS[stage]}</Chip>;

/** Names with a count and a bar, biggest first (or in the order given). */
export function CountList({ title, rows, label = (s) => s, limit = 31 }: { title: string; rows: RecruitCount[]; label?: (s: string) => string; limit?: number }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card>
      <Label>{title}</Label>
      {rows.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing in this period.</p> : null}
      <ul className="mt-3 flex flex-col gap-2.5">
        {rows.slice(0, limit).map((r) => (
          <li key={r.label} className="text-sm">
            <div className="mb-1 flex justify-between gap-3">
              <span className="min-w-0 truncate">{label(r.label)}</span>
              <span className="font-semibold tabular-nums">{r.count}</span>
            </div>
            <Progress value={(r.count / max) * 100} aria-label={`${label(r.label)}: ${r.count}`} />
          </li>
        ))}
      </ul>
      {rows.length > limit ? <p className="mt-3 text-xs text-muted">{rows.length - limit} more in the Excel file.</p> : null}
    </Card>
  );
}

const COLS = [
  ['received', 'Received'],
  ['contacted', 'Contacted'],
  ['shortlisted', 'Shortlisted'],
  ['offered', 'Offered'],
  ['joined', 'Joined'],
  ['rejected', 'Rejected'],
] as const;

export function FunnelTable({ title, rows, hint }: { title: string; rows: RecruitFunnelRow[]; hint?: string }) {
  return (
    <Card className="p-0">
      <div className="px-5 pt-5 pb-3">
        <Label>{title}</Label>
        {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
      </div>
      {rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-muted">Nothing in this period.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Name</TableHead>
              {COLS.map(([k, l]) => (
                <TableHead key={k} className="text-right">
                  {l}
                </TableHead>
              ))}
              <TableHead className="pr-5 text-right">Joined %</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.label}>
                <TableCell className="pl-5 font-medium">{r.label}</TableCell>
                {COLS.map(([k]) => (
                  <TableCell key={k} className={`text-right tabular-nums ${r[k] ? '' : 'text-muted'}`}>
                    {r[k]}
                  </TableCell>
                ))}
                <TableCell className="pr-5 text-right tabular-nums">{Math.round((r.joined / r.received) * 100)}%</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
