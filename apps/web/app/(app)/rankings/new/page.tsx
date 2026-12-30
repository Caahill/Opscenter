// Rankings > Runs > New run (PRD 6.4, as SERP Console's): upload a client's keyword Excel. The file is
// read first, then the run's own page asks to start it.
import type { RankingSlotOptionsView, RankingSummaryView } from '@opshub/shared';
import { Card, EmptyState } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed } from '@/lib/api';
import { NewRunForm } from '@/features/rankings/run-actions';

export default async function NewRankingRunPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const checked = await apiIfAllowed<RankingSummaryView[]>('/rankings');
  if (!checked) return <NoAccess title="New run" />;
  const options = await apiIfAllowed<RankingSlotOptionsView>('/rankings/slots/options');
  return (
    <div className="grid grid-cols-1 gap-2">
      <Link href="/rankings/runs" className="px-1 text-[14.5px] text-muted hover:text-body">
        ‹ Runs
      </Link>
      {options?.teams.length ? (
        <NewRunForm key={`${q.team}-${q.client}`} teams={options.teams} withRuns={checked.map((c) => `${c.department}:${c.clientId}`)} startTeam={q.team} startClient={q.client} />
      ) : (
        <Card>
          <EmptyState title="You cannot start runs" hint="Ask your Team Leader or the Ops Hub Admin." />
        </Card>
      )}
    </div>
  );
}
