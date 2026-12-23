// Rankings > Overview (PRD 6.4, like SERP Console's Overall Overview): totals over each client's
// latest run, keyword movement per run date and the most recent runs. Pick a client to narrow it.
import type { RankingOverviewView, RankingClientView, RankingSummaryView } from '@opshub/shared';
import { Card, CardTitle } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed } from '@/lib/api';
import { ClientPicker } from '@/features/rankings/client-picker';
import { MovementChart } from '@/features/rankings/movement-chart';
import { clientOptions, rankDay, ReportChip, Stat, teamLabel } from '@/features/rankings/parts';

export default async function RankingsOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const [list, tracked] = await Promise.all([apiIfAllowed<RankingSummaryView[]>('/rankings'), apiIfAllowed<RankingClientView[]>('/rankings/manage')]);
  if (!list) return <NoAccess title="Rankings" />;
  const clients = clientOptions([...(tracked ?? []), ...list]);
  const client = clients.some((c) => c.id === q.client) ? q.client! : '';
  const o = (await apiIfAllowed<RankingOverviewView>(`/rankings/overview${client ? `?clientId=${client}` : ''}`))!;

  return (
    <div className="grid gap-4">
      <ClientPicker clients={clients} value={client} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total runs" value={o.runs} hint={client ? undefined : `${o.clients} ${o.clients === 1 ? 'client' : 'clients'}`} />
        <Stat label="Ranking increased" value={o.improved} hint="Latest run against the one before" />
        <Stat label="Ranking decreased" value={o.declined} hint="Latest run against the one before" />
        <Stat label="No change" value={o.unchanged} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardTitle>Keyword movement</CardTitle>
          <div className="mt-3">
            <MovementChart days={o.daily} />
          </div>
        </Card>
        <Card>
          <div className="flex items-center justify-between">
            <CardTitle>Recent runs</CardTitle>
            <Link href={`/rankings/runs${client ? `?client=${client}` : ''}`} className="text-[13px] text-muted hover:text-accent hover:underline">
              View all
            </Link>
          </div>
          {o.recentRuns.length ? (
            <ul className="mt-3 grid gap-3" aria-label="Recent runs">
              {o.recentRuns.map((r) => (
                <li key={r.checkId}>
                  <Link href={`/rankings/runs/${r.checkId}`} className="group flex items-start justify-between gap-2">
                    <span>
                      <span className="block font-medium group-hover:text-accent group-hover:underline">{r.clientName}</span>
                      <span className="block text-[12px] text-muted">
                        {rankDay(r.checkedOn)} · {teamLabel(r.department)} · {r.keywords} keywords
                      </span>
                    </span>
                    <ReportChip sentAt={r.reportSentAt} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[14px] text-muted">No runs yet.</p>
          )}
        </Card>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Keywords tracked" value={o.keywords} />
        <Stat label="Top 3" value={o.top3} />
        <Stat label="Top 10" value={o.top10} />
        <Stat label="Not in top 100" value={o.notRanking} />
        <Stat label="Average position" value={o.averagePosition ?? '-'} />
      </div>
    </div>
  );
}
