// One client's rankings (PRD 6.4): every keyword now, at the run before and at the baseline,
// plus how the top 10 count moved over the last runs.
import { RANKING_DEPARTMENTS, type RankingDetailView } from '@opshub/shared';
import { Card, CardTitle } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed, apiIfVisible } from '@/lib/api';
import { DownloadExcel } from '@/features/rankings/download-excel';
import { KeywordTable } from '@/features/rankings/keyword-table';
import { rankDay, ReportChip, Stat, teamLabel } from '@/features/rankings/parts';

export default async function ClientRankingsPage({ params, searchParams }: { params: Promise<{ clientId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { clientId } = await params;
  const q = await searchParams;
  const team = RANKING_DEPARTMENTS.find((d) => d === q.team);
  const d = await apiIfAllowed<RankingDetailView>(`/rankings/${encodeURIComponent(clientId)}${team ? `?department=${team}` : ''}`);
  if (!d) return <NoAccess title="Rankings" />;
  const s = d.summary;
  // "Open client" only for people who can open the client page.
  const canOpenClient = Boolean(await apiIfVisible<{ id: string }>(`/clients/${encodeURIComponent(s.clientId)}`));
  const most = Math.max(1, ...d.history.map((h) => h.top10));

  return (
    <div className="grid grid-cols-1 gap-2">
      <Card>
        <p className="text-[14.5px]">
          <Link href="/rankings/clients" className="text-muted hover:text-body">
            ‹ Clients
          </Link>
        </p>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-[26px] font-medium tracking-[-0.04em]">{s.clientName}</h2>
          <span className="flex flex-wrap items-center gap-4 text-[14px] font-medium">
            <DownloadExcel checkId={s.checkId} />
            <Link href={`/rankings/runs?client=${s.clientId}`} className="underline underline-offset-4">
              All runs
            </Link>
            {canOpenClient ? (
              <Link href={`/clients/${s.clientId}`} className="underline underline-offset-4">
                Open client
              </Link>
            ) : null}
          </span>
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-1 text-[14px] text-muted">
          {teamLabel(s.department)} · checked {rankDay(s.checkedOn)}
          {s.baselineOn ? ` · baseline ${rankDay(s.baselineOn)}` : ''} · <ReportChip sentAt={s.reportSentAt} />
        </p>
      </Card>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Stat label="Keywords" value={s.keywords} />
        <Stat label="Top 3" value={s.top3} />
        <Stat label="Top 10" value={s.top10} />
        <Stat label="Moved up" value={s.improved} tone="success" />
        <Stat label="Moved down" value={s.declined} tone="error" />
      </div>

      {d.history.length > 1 ? (
        <Card>
          <CardTitle>Top 10 over time</CardTitle>
          <ol className="mt-3 flex items-end gap-3" aria-label="Keywords in the top 10 at each run">
            {d.history.map((h) => (
              <li key={h.checkedOn} className="flex w-16 flex-col items-center gap-1 text-[12px]">
                <span className="font-medium">{h.top10}</span>
                <span className="w-1.5 rounded-full bg-primary" style={{ height: `${Math.max(4, (h.top10 / most) * 80)}px` }} aria-hidden />
                <span className="text-muted">{rankDay(h.checkedOn).slice(0, 6)}</span>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      <Card className="p-0">
        <KeywordTable rows={d.keywordRows} />
      </Card>
    </div>
  );
}
