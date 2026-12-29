// A run's place in the line (PRD 6.4 New run).
import type { RankingQueueRunView } from '@opshub/shared';
import { Chip } from '@opshub/ui';

export function RunStatus({ r }: { r: RankingQueueRunView }) {
  if (r.status === 'UPLOADED') return <Chip tone="warning">Not started</Chip>;
  if (r.status === 'CANCELLED') return <Chip tone="muted">Cancelled</Chip>;
  if (r.status === 'QUEUED') return <Chip tone="neutral">{r.inLine ? `In line (${r.inLine} ahead)` : 'Next in line'}</Chip>;
  if (r.status === 'RUNNING')
    return (
      <Chip tone="accent">
        Checking {r.done + r.failed} of {r.totalRows}
      </Chip>
    );
  if (r.status === 'FAILED') return <Chip tone="danger">Failed</Chip>;
  return r.failed ? <Chip tone="warning">Done, {r.failed} not checked</Chip> : <Chip tone="success">Done</Chip>;
}
