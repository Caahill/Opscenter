// Rankings > Clients (PRD 6.4): each SEO and Advanced SEO client's latest run and its ranking settings.
// Clients are added, renamed and removed on the Clients page.
// Admin and PMs see every client; the SEO and Advanced SEO teams see their own department's clients.
import { RANKING_DEPARTMENTS, type RankingClientView, type RankingDepartment, type RankingSummaryView } from '@opshub/shared';
import { Button, Card, EmptyState, Input } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { pillFilter, pillTab } from '@/components/pills';
import { apiIfAllowed, getMe } from '@/lib/api';
import { ClientsTable, type ClientRow } from '@/features/rankings/clients-table';
import { Stat, teamLabel } from '@/features/rankings/parts';

export default async function RankingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const team = RANKING_DEPARTMENTS.find((d) => d === q.team);
  const search = (q.q ?? '').trim().slice(0, 100);
  const [all, tracked] = await Promise.all([apiIfAllowed<RankingSummaryView[]>('/rankings'), apiIfAllowed<RankingClientView[]>('/rankings/manage')]);
  if (!all) return <NoAccess title="Rankings" />;

  const teams = RANKING_DEPARTMENTS.filter((d) => [...all, ...(tracked ?? [])].some((r) => r.department === d));
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const wanted = (r: { department: RankingDepartment; clientName: string }) => (!team || r.department === team) && words.every((w) => r.clientName.toLowerCase().includes(w));
  const rows = all.filter(wanted);
  const me = await getMe();
  const merged = new Map<string, ClientRow>();
  for (const s of rows) merged.set(`${s.clientId}:${s.department}`, { key: `${s.clientId}:${s.department}`, clientId: s.clientId, clientName: s.clientName, department: s.department, summary: s, settings: null });
  for (const c of (tracked ?? []).filter(wanted)) {
    const key = `${c.clientId}:${c.department}`;
    merged.set(key, { key, clientId: c.clientId, clientName: c.clientName, department: c.department, summary: merged.get(key)?.summary ?? null, settings: c });
  }
  const everyone = [...merged.values()].sort((a, b) => a.clientName.localeCompare(b.clientName));
  const has: Record<string, (r: ClientRow) => boolean> = {
    active: (r) => r.settings?.active ?? false,
    paused: (r) => r.settings?.active === false,
    unconfirmed: (r) => r.settings?.reportConfirmed === false,
  };
  const show = q.show && q.show in has ? q.show : '';
  const shown = show ? everyone.filter(has[show]!) : everyone;
  const filters = [
    { key: '', label: 'All', count: everyone.length },
    { key: 'active', label: 'Active', count: everyone.filter(has.active!).length },
    { key: 'paused', label: 'Paused', count: everyone.filter(has.paused!).length },
    { key: 'unconfirmed', label: 'Report not confirmed', count: everyone.filter(has.unconfirmed!).length },
  ];
  const sum = (k: 'keywords' | 'top10' | 'improved' | 'declined') => rows.reduce((n, r) => n + r[k], 0);
  const link = (t: RankingDepartment | undefined, f = show) => {
    const s = new URLSearchParams({ ...(t ? { team: t } : {}), ...(search ? { q: search } : {}), ...(f ? { show: f } : {}) }).toString();
    return `/rankings/clients${s ? `?${s}` : ''}`;
  };

  return (
    <div className="grid grid-cols-1 gap-2">
      {teams.length > 1 ? (
        <nav aria-label="Which team" className="flex flex-wrap gap-1">
          <Link href={link(undefined)} className={pillTab(!team)} aria-current={!team ? 'page' : undefined}>
            All
          </Link>
          {teams.map((d) => (
            <Link key={d} href={link(d)} className={pillTab(team === d)} aria-current={team === d ? 'page' : undefined}>
              {teamLabel(d)}
            </Link>
          ))}
        </nav>
      ) : null}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="Clients" value={everyone.length} hint={`${sum('keywords')} keywords tracked`} />
        <Stat label="Keywords in top 10" value={sum('top10')} />
        <Stat label="Moved up" value={sum('improved')} tone="success" hint="Since the check before" />
        <Stat label="Moved down" value={sum('declined')} tone="error" hint="Since the check before" />
      </div>

      <Card className="grid gap-3.5">
      <form className="flex gap-2" action="/rankings/clients">
        {team ? <input type="hidden" name="team" value={team} /> : null}
        {show ? <input type="hidden" name="show" value={show} /> : null}
        <Input name="q" defaultValue={search} placeholder="Search clients..." aria-label="Search clients" className="max-w-xs" />
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Show clients" className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <Link
              key={f.key}
              href={link(team, f.key)}
              aria-current={show === f.key ? 'page' : undefined}
              className={pillFilter(show === f.key)}
            >
              {f.label} ({f.count})
            </Link>
          ))}
        </nav>
        <p className="text-[14.5px] text-muted">
          Add, rename or remove a client on the{' '}
          <Link href="/clients" className="underline underline-offset-4">
            Clients page
          </Link>
          .
        </p>
      </div>
      </Card>

      <Card className="p-0">
      {shown.length === 0 ? (
        <EmptyState
          title={search || team || show ? 'No clients match' : 'No SEO clients yet'}
          hint={search || team || show ? 'Try another search or filter.' : 'A client shows here once it has an SEO or Advanced SEO project.'}
        />
      ) : (
        <ClientsTable rows={shown} canEdit={me.permissions.includes('rankings.manage')} canRun={me.permissions.includes('rankings.run')} />
      )}
      </Card>
    </div>
  );
}
