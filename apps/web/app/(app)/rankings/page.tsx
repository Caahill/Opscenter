// Ranking dashboard (PRD 6.4): keyword positions per SEO and Advanced SEO client, from SERP Console.
// Admin and PMs see every client; the SEO and Advanced SEO teams see their own department's clients.
import { RANKING_DEPARTMENTS, type RankingDepartment, type RankingSummaryView } from '@opshub/shared';
import { Button, EmptyState, Input, PageHeader, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed } from '@/lib/api';
import { rankDay, ReportChip, Stat, teamLabel } from '@/features/rankings/parts';

export default async function RankingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const team = RANKING_DEPARTMENTS.find((d) => d === q.team);
  const search = (q.q ?? '').trim().slice(0, 100);
  const all = await apiIfAllowed<RankingSummaryView[]>('/rankings');
  if (!all) return <NoAccess title="Rankings" />;

  const teams = RANKING_DEPARTMENTS.filter((d) => all.some((r) => r.department === d));
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = all.filter((r) => (!team || r.department === team) && words.every((w) => r.clientName.toLowerCase().includes(w)));
  const sum = (k: 'keywords' | 'top10' | 'improved' | 'declined') => rows.reduce((n, r) => n + r[k], 0);
  const link = (t?: RankingDepartment) => {
    const s = new URLSearchParams({ ...(t ? { team: t } : {}), ...(search ? { q: search } : {}) }).toString();
    return `/rankings${s ? `?${s}` : ''}`;
  };
  const tab = (active: boolean) => `rounded-md px-3 py-1.5 text-[14px] font-medium ${active ? 'bg-primary text-on-primary' : 'text-muted hover:bg-surface-alt'}`;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Rankings" description="Google positions of each SEO client's keywords, from the latest SERP Console check. Click a client to see every keyword." />

      {teams.length > 1 ? (
        <nav aria-label="Which team" className="mb-4 inline-flex gap-1 rounded-lg border border-border bg-canvas p-1">
          <Link href={link()} className={tab(!team)} aria-current={!team ? 'page' : undefined}>
            All
          </Link>
          {teams.map((d) => (
            <Link key={d} href={link(d)} className={tab(team === d)} aria-current={team === d ? 'page' : undefined}>
              {teamLabel(d)}
            </Link>
          ))}
        </nav>
      ) : null}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Clients" value={rows.length} hint={`${sum('keywords')} keywords tracked`} />
        <Stat label="Keywords in top 10" value={sum('top10')} />
        <Stat label="Moved up" value={sum('improved')} tone="success" hint="Since the check before" />
        <Stat label="Moved down" value={sum('declined')} tone="error" hint="Since the check before" />
      </div>

      <form className="mb-3 flex gap-2" action="/rankings">
        {team ? <input type="hidden" name="team" value={team} /> : null}
        <Input name="q" defaultValue={search} placeholder="Search clients..." aria-label="Search clients" className="max-w-xs" />
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      {rows.length === 0 ? (
        <EmptyState
          title={all.length ? 'No clients match' : 'No rankings yet'}
          hint={all.length ? 'Try another search or team.' : 'Rankings appear here after SERP Console finishes a check for a client whose website matches the client in Ops Hub.'}
        />
      ) : (
        <Table aria-label="Rankings">
          <TableHeader>
            <TableRow>
              <TableHead>Client</TableHead>
              <TableHead>Team</TableHead>
              <TableHead>Last checked</TableHead>
              <TableHead className="text-right">Keywords</TableHead>
              <TableHead className="text-right">Top 3</TableHead>
              <TableHead className="text-right">Top 10</TableHead>
              <TableHead className="text-right">Not ranking</TableHead>
              <TableHead className="text-right">Up</TableHead>
              <TableHead className="text-right">Down</TableHead>
              <TableHead className="text-right">Avg position</TableHead>
              <TableHead>Report</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={`${r.clientId}-${r.department}`}>
                <TableCell>
                  <Link href={`/rankings/${r.clientId}?team=${r.department}`} className="whitespace-nowrap font-medium hover:text-accent hover:underline">
                    {r.clientName}
                  </Link>
                </TableCell>
                <TableCell className="text-muted">{teamLabel(r.department)}</TableCell>
                <TableCell className="whitespace-nowrap">{rankDay(r.checkedOn)}</TableCell>
                <TableCell className="text-right">{r.keywords}</TableCell>
                <TableCell className="text-right">{r.top3}</TableCell>
                <TableCell className="text-right font-medium">{r.top10}</TableCell>
                <TableCell className="text-right text-muted">{r.notRanking}</TableCell>
                <TableCell className="text-right text-success">{r.improved || '-'}</TableCell>
                <TableCell className="text-right text-error">{r.declined || '-'}</TableCell>
                <TableCell className="text-right">{r.averagePosition ?? '-'}</TableCell>
                <TableCell>
                  <ReportChip sentAt={r.reportSentAt} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
