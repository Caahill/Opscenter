// One client's rankings (PRD 6.4): every keyword now, at the check before and at the baseline,
// plus how the top 10 count moved over the last checks.
import { RANKING_DEPARTMENTS, type RankingDetailView } from '@opshub/shared';
import { Card, CardTitle, PageHeader, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed } from '@/lib/api';
import { Change, pos, rankDay, ReportChip, Stat, teamLabel } from '@/features/rankings/parts';

export default async function ClientRankingsPage({ params, searchParams }: { params: Promise<{ clientId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { clientId } = await params;
  const q = await searchParams;
  const team = RANKING_DEPARTMENTS.find((d) => d === q.team);
  const d = await apiIfAllowed<RankingDetailView>(`/rankings/${encodeURIComponent(clientId)}${team ? `?department=${team}` : ''}`);
  if (!d) return <NoAccess title="Rankings" />;
  const s = d.summary;
  const most = Math.max(1, ...d.history.map((h) => h.top10));

  return (
    <div className="mx-auto max-w-7xl">
      <p className="mb-2 text-[14px]">
        <Link href="/rankings" className="text-muted hover:text-accent">
          ← Rankings
        </Link>
      </p>
      <PageHeader
        title={s.clientName}
        description={
          <>
            {teamLabel(s.department)} · checked {rankDay(s.checkedOn)}
            {s.baselineOn ? ` · baseline ${rankDay(s.baselineOn)}` : ''} · <ReportChip sentAt={s.reportSentAt} />
          </>
        }
        actions={
          <Link href={`/clients/${s.clientId}`} className="text-[14px] font-medium text-accent hover:underline">
            Open client
          </Link>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Keywords" value={s.keywords} />
        <Stat label="Top 3" value={s.top3} />
        <Stat label="Top 10" value={s.top10} />
        <Stat label="Moved up" value={s.improved} tone="success" />
        <Stat label="Moved down" value={s.declined} tone="error" />
      </div>

      {d.history.length > 1 ? (
        <Card className="mb-4">
          <CardTitle>Top 10 over time</CardTitle>
          <ol className="mt-3 flex items-end gap-3" aria-label="Keywords in the top 10 at each check">
            {d.history.map((h) => (
              <li key={h.checkedOn} className="flex w-16 flex-col items-center gap-1 text-[12px]">
                <span className="font-medium">{h.top10}</span>
                <span className="w-8 rounded-t bg-accent" style={{ height: `${Math.max(4, (h.top10 / most) * 80)}px` }} aria-hidden />
                <span className="text-muted">{rankDay(h.checkedOn).slice(0, 6)}</span>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      <Table aria-label="Keywords">
        <TableHeader>
          <TableRow>
            <TableHead>Keyword</TableHead>
            <TableHead className="text-right">Now</TableHead>
            <TableHead className="text-right">Before</TableHead>
            <TableHead>Change</TableHead>
            <TableHead className="text-right">Baseline</TableHead>
            <TableHead>Since baseline</TableHead>
            <TableHead>Ranking page</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {d.keywordRows.map((k) => (
            <TableRow key={k.keyword}>
              <TableCell className="font-medium">{k.keyword}</TableCell>
              <TableCell className="text-right font-medium">{pos(k.position)}</TableCell>
              <TableCell className="text-right text-muted">{pos(k.previousPosition)}</TableCell>
              <TableCell>
                <Change now={k.position} before={k.previousPosition} />
              </TableCell>
              <TableCell className="text-right text-muted">{pos(k.baselinePosition)}</TableCell>
              <TableCell>
                <Change now={k.position} before={k.baselinePosition} fresh="none" />
              </TableCell>
              <TableCell className="max-w-[260px] truncate text-[13px] text-muted">
                {k.rankingUrl ? (
                  <a href={k.rankingUrl} target="_blank" rel="noreferrer" className="hover:text-accent hover:underline">
                    {k.rankingUrl.replace(/^https?:\/\//, '')}
                  </a>
                ) : (
                  '-'
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
