'use client';
// Opens a run's client email, writing the draft from the template the first time (PRD 6.4 Reports).
import type { RankingReportView } from '@opshub/shared';
import { Button } from '@opshub/ui';
import { useRouter } from 'next/navigation';
import { send, useAction } from '@/lib/client';

export function WriteReportButton({ checkId, label = 'Write email', variant = 'outline' }: { checkId: string; label?: string; variant?: 'primary' | 'outline' }) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant={variant}
        disabled={busy}
        onClick={async () => {
          const r = await run(() => send<RankingReportView>('POST', `/rankings/runs/${checkId}/report`));
          if (r) router.push(`/rankings/reports/${r.id}`);
        }}
      >
        {busy ? 'Opening…' : label}
      </Button>
      {error ? <span className="text-[12px] text-error">{error}</span> : null}
    </span>
  );
}
