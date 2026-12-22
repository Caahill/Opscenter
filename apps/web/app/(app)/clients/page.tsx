import { CLIENT_STATUS_LABELS, MARKETS, dayDate, type ClientView, type ClientWorkView, type MeView } from '@opshub/shared';
import { Button, Card, Chip, EmptyState, PageHeader, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import { hrs } from '@/features/daily-log/hrs';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ClientSearch } from './client-search';
import { NewClientForm } from './new-client-form';
import { plural } from '@/lib/format';

const DOT = ['bg-[#2563eb]', 'bg-[#7c3aed]', 'bg-[#16a34a]', 'bg-[#c2410c]', 'bg-[#0891b2]', 'bg-[#be123c]', 'bg-[#a16207]', 'bg-[#4f46e5]'];
const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0);
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
const STATUS_TABS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PAUSED', label: 'On hold' },
  { value: 'CHURNED', label: 'Stopped' },
  { value: 'LEAD', label: 'Leads' },
  { value: 'all', label: 'All' },
] as const;
const MARKET_NAMES: Record<(typeof MARKETS)[number], string> = {
  IN: 'India',
  AE: 'UAE',
  SA: 'Saudi Arabia',
  AU: 'Australia',
  UK: 'United Kingdom',
  CA: 'Canada',
  US: 'United States',
  NZ: 'New Zealand',
};
const chip = (on: boolean) => `rounded-full border px-3 py-1 text-[13px] font-medium transition-colors ${on ? 'border-body bg-primary text-on-primary' : 'border-border bg-canvas text-muted hover:text-body'}`;
const lastFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ search?: string; market?: string; status?: string; show?: string }> }) {
  const q = await searchParams;
  const qs = new URLSearchParams();
  if (q.search) qs.set('search', q.search);
  if (q.market) qs.set('market', q.market);
  // Opens on Active clients; "all" shows every status, including old ClickUp prospects.
  const status = q.status && ['ACTIVE', 'PAUSED', 'CHURNED', 'LEAD', 'all'].includes(q.status) ? q.status : 'ACTIVE';
  if (status !== 'all') qs.set('status', status);
  const [me, all, work] = await Promise.all([api<MeView>('/me'), api<ClientView[]>(`/clients?${qs}`), api<ClientWorkView[]>(`/clients/work?${qs}`).catch(() => [] as ClientWorkView[])]);
  const canCreate = me.permissions.includes('client.manage');
  const byId = new Map(work.map((w) => [w.clientId, w]));
  const activeOnly = q.show === 'active';
  const clients = activeOnly ? all.filter((c) => byId.get(c.id)?.activeThisMonth) : all;
  const keep = (extra: Record<string, string>, drop: string[] = []) => {
    const p = new URLSearchParams();
    if (q.search) p.set('search', q.search);
    if (q.market && !drop.includes('market')) p.set('market', q.market);
    if (q.status && !drop.includes('status')) p.set('status', q.status);
    if (activeOnly && !('show' in extra)) p.set('show', 'active');
    for (const [k, val] of Object.entries(extra)) if (val) p.set(k, val);
    const str = p.toString();
    return `/clients${str ? `?${str}` : ''}`;
  };

  return (
    <>
      <PageHeader
        title="Clients"
        description="Open work, this month's progress and time spent for each client. Click a client to see everything about it."
        actions={
          <nav aria-label="Which clients" className="flex rounded-lg border border-border bg-canvas p-1 text-[14px]">
            <Link href={keep({ show: '' })} aria-current={!activeOnly ? 'page' : undefined} className={`rounded-md px-3 py-1 font-medium ${!activeOnly ? 'bg-primary text-on-primary' : 'text-muted hover:text-body'}`}>
              All clients
            </Link>
            <Link href={keep({ show: 'active' })} aria-current={activeOnly ? 'page' : undefined} className={`rounded-md px-3 py-1 font-medium ${activeOnly ? 'bg-primary text-on-primary' : 'text-muted hover:text-body'}`}>
              Active this month
            </Link>
          </nav>
        }
      />
      {canCreate ? <NewClientForm /> : null}
      <nav aria-label="Client status" className="mb-3 flex flex-wrap gap-1 border-b border-border">
        {STATUS_TABS.map((t) => {
          const on = status === t.value;
          return (
            <Link
              key={t.value}
              href={keep({ status: t.value === 'ACTIVE' ? '' : t.value }, ['status'])}
              aria-current={on ? 'page' : undefined}
              className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-[14px] font-medium ${on ? 'border-body text-body' : 'border-transparent text-muted hover:text-body'}`}
            >
              {t.label}
              {on ? <span className="rounded-full bg-surface-alt px-1.5 text-[12px] tabular-nums text-muted">{clients.length >= 500 ? '500+' : clients.length}</span> : null}
            </Link>
          );
        })}
      </nav>
      <form className="mb-4 flex flex-wrap items-center gap-2" action="/clients">
        {activeOnly ? <input type="hidden" name="show" value="active" /> : null}
        {q.market ? <input type="hidden" name="market" value={q.market} /> : null}
        {q.status ? <input type="hidden" name="status" value={q.status} /> : null}
        <ClientSearch defaultValue={q.search ?? ''} keep={Object.fromEntries(Object.entries({ market: q.market ?? '', status: q.status ?? '', show: q.show ?? '' }).filter(([, v]) => v))} />
        <div role="group" aria-label="Market" className="flex flex-wrap gap-1.5">
          <Link href={keep({}, ['market'])} aria-current={!q.market ? 'true' : undefined} className={chip(!q.market)}>
            Any market
          </Link>
          {MARKETS.map((m) => (
            <Link key={m} href={keep({ market: q.market === m ? '' : m }, ['market'])} aria-current={q.market === m ? 'true' : undefined} title={m} className={chip(q.market === m)}>
              {MARKET_NAMES[m]}
            </Link>
          ))}
        </div>
        <span className="text-[14px] text-muted">
          {clients.length >= 500 ? 'First 500 clients. Search to narrow the list.' : plural(clients.length, 'client')}
        </span>
      </form>
      <Card className="p-0">
        {clients.length ? (
          <Table aria-label="Clients">
            <TableHeader className="bg-surface-alt">
              <TableRow className="hover:bg-surface-alt">
                <TableHead>Client</TableHead>
                <TableHead className="w-20 text-right">Open</TableHead>
                <TableHead className="w-20 text-right">Overdue</TableHead>
                <TableHead className="w-32 text-right">Done this month</TableHead>
                <TableHead className="w-28 text-right">Your hours</TableHead>
                <TableHead className="w-36 text-right">Last worked on</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {clients.map((c) => {
                const w = byId.get(c.id);
                const dim = (n: number | undefined) => (n ? 'font-semibold' : 'text-muted');
                return (
                  <TableRow key={c.id} data-testid="client-row">
                    <TableCell>
                      <span className="flex flex-wrap items-center gap-2">
                        <i aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${DOT[hash(c.id) % DOT.length]}`} />
                        <Link href={`/clients/${c.id}`} className="font-medium hover:text-link">
                          {c.companyName}
                        </Link>
                        {w?.people.length ? (
                          <span className="flex -space-x-1.5" aria-label={`Working on it: ${w.people.map((p) => p.name).join(', ')}`}>
                            {w.people.map((p) => (
                              <span key={p.id} title={p.name} className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-canvas bg-primary text-[9px] font-semibold text-on-primary">
                                {initials(p.name)}
                              </span>
                            ))}
                          </span>
                        ) : null}
                        {c.status && c.status !== 'ACTIVE' ? <Chip tone="warning">{CLIENT_STATUS_LABELS[c.status]}</Chip> : null}
                        {c.market ? <span className="text-[12px] text-muted">{c.market}</span> : null}
                      </span>
                    </TableCell>
                    <TableCell className={`text-right tabular-nums ${dim(w?.open)}`}>{w?.open ?? 0}</TableCell>
                    <TableCell className={`text-right tabular-nums ${w?.overdue ? 'font-semibold text-error' : 'text-muted'}`}>{w?.overdue ?? 0}</TableCell>
                    <TableCell className={`text-right tabular-nums ${dim(w?.doneThisMonth)}`}>{w?.doneThisMonth ?? 0}</TableCell>
                    <TableCell className={`text-right tabular-nums ${dim(w?.myMinutes)}`}>{hrs(w?.myMinutes ?? 0)}</TableCell>
                    <TableCell className="text-right text-muted">{w?.lastWorkedOn ? lastFmt.format(dayDate(w.lastWorkedOn)) : '-'}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <EmptyState
            title={activeOnly ? 'No client worked on this month' : 'No clients found'}
            hint={activeOnly ? 'Nobody has logged work on a client yet this month.' : status === 'all' ? 'No client matches this name, website or market.' : 'Only active clients are shown, and none match. Clients on hold or stopped are under the other tabs.'}
            action={
              <Button asChild variant="outline">
                <Link href="/clients?status=all">Show all clients</Link>
              </Button>
            }
          />
        )}
      </Card>
    </>
  );
}
