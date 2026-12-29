// Run queue (PRD 6.4, as SERP Console): every team's runs share one line, urgent ones first. Another
// team's run shows its team only.
import type { RankingLineView } from '@opshub/shared';
import { Card, CardTitle, Chip } from '@opshub/ui';
import Link from 'next/link';
import { teamLabel } from './parts';

export function RunLine({ line }: { line: RankingLineView[] }) {
  if (!line.length) return null;
  return (
    <Card>
      <CardTitle>Run queue</CardTitle>
      <ol className="mt-3 grid gap-2" aria-label="Run queue">
        {line.map((r) => (
          <li key={r.position} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
            <span className="w-10 font-medium">{r.running ? 'Now' : `#${r.position}`}</span>
            {r.runId ? (
              <Link href={`/rankings/new/${r.runId}`} className="font-medium hover:text-accent hover:underline">
                {r.clientName}
              </Link>
            ) : (
              <span className="text-muted">{teamLabel(r.department)} run</span>
            )}
            {r.urgent ? <Chip tone="danger">Urgent</Chip> : null}
            {r.urgentReason ? <span className="text-[13px] text-muted">{r.urgentReason}</span> : null}
            <span className="ml-auto text-[13px] text-muted">{r.running ? `${r.checked} of ${r.totalRows} checked` : `${r.totalRows} keywords`}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
