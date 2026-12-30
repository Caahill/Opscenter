// Rankings > Overview (PRD 6.4, like SERP Console's Overall Overview): totals over each client's
// latest run, keyword movement per run date and the most recent runs. Pick a client to narrow it.
import type { RankingOverviewView, RankingSummaryView } from '@opshub/shared';
import { Card, DotNumber } from '@opshub/ui';
import Link from 'next/link';
import { Icon } from '@/components/icons';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed } from '@/lib/api';
import { plural } from '@/lib/format';
import { MovementChart } from '@/features/rankings/movement-chart';
import { clientOptions, rankDay, ReportChip, Stat, teamLabel } from '@/features/rankings/parts';

function Total({ value, label, hint, icon, look = 'bg-card', hintClass = '' }: { value: number; label: string; hint?: string; icon?: 'up' | 'down'; look?: string; hintClass?: string }) {
  return (
    <div className={`min-h-[163px] min-w-0 rounded-section p-6 pt-8 ${look}`}>
      <p className="flex items-center justify-between gap-2">
        <DotNumber value={value} height={41} />
        {icon ? <Icon name={icon} size={28} /> : null}
      </p>
      <p className="mt-5 text-[16.5px] font-semibold tracking-[-0.02em]">{label}</p>
      {hint ? <p className={`mt-0.5 text-[15.5px] ${hintClass}`}>{hint}</p> : null}
    </div>
  );
}

export default async function RankingsOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const list = await apiIfAllowed<RankingSummaryView[]>('/rankings');
  if (!list) return <NoAccess title="Rankings" />;
  const clients = clientOptions(list);
  const client = clients.some((c) => c.id === q.client) ? q.client! : '';
  const o = (await apiIfAllowed<RankingOverviewView>(`/rankings/overview${client ? `?clientId=${client}` : ''}`))!;
  const share = (n: number) => (o.keywords ? `${Math.round((n / o.keywords) * 100)}% of keywords` : undefined);

  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,284fr)_minmax(0,389fr)_minmax(0,288fr)_minmax(0,170fr)]">
        <Total value={o.improved} label="Moved up" hint={share(o.improved)} icon="up" look="bg-leafy text-leaf-ink" />
        <Total value={o.unchanged} label="No change" hint={share(o.unchanged)} />
        <Total value={o.declined} label="Moved down" hint={share(o.declined)} icon="down" look="bg-night text-white" />
        <Total value={o.runs} label="Total runs" hint={client ? undefined : plural(o.clients, 'client')} hintClass="text-muted" />
      </div>
      <div className="grid gap-2 lg:grid-cols-[minmax(0,725fr)_minmax(0,422fr)]">
        <Card className="min-h-[407px] pt-6">
          <MovementChart days={o.daily} />
        </Card>
        <Card className="pt-6">
          <div className="flex min-h-9 items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Recent runs</h2>
            <Link href={`/rankings/runs${client ? `?client=${client}` : ''}`} className="px-2 text-[14.5px] font-semibold hover:underline">
              View all
            </Link>
          </div>
          {o.recentRuns.length ? (
            <ul className="mt-2.5" aria-label="Recent runs">
              {o.recentRuns.map((r) => (
                <li key={r.checkId} className="border-t border-border">
                  <Link href={`/rankings/runs/${r.checkId}`} className="group flex min-h-[62px] items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <span className="block truncate text-[16px] font-semibold tracking-[-0.02em] group-hover:underline">{r.clientName}</span>
                      <span className="block text-[14px] text-muted">
                        {rankDay(r.checkedOn)} · {teamLabel(r.department)} · {r.keywords} keywords
                      </span>
                    </span>
                    <ReportChip sentAt={r.reportSentAt} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[15px] text-muted">No runs yet.</p>
          )}
        </Card>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Stat label="Keywords tracked" value={o.keywords} />
        <Stat label="Top 3" value={o.top3} />
        <Stat label="Top 10" value={o.top10} />
        <Stat label="Not in top 100" value={o.notRanking} />
        <Stat label="Average position" value={o.averagePosition ?? '-'} />
      </div>
    </div>
  );
}
