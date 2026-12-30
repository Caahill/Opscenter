import { CLIENT_STATUS_LABELS, MARKETS, dayDate, type ClientView, type ClientWorkView, type MeView } from '@opshub/shared';
import { Avatar, Button, Card, Chip, BigNumber, EmptyState, Ticks } from '@opshub/ui';
import Link from 'next/link';
import { pillFilter, pillTab } from '@/components/pills';
import { hrs } from '@/features/daily-log/hrs';
import { api } from '@/lib/api';
import { ClientSearch } from './client-search';
import { ClientsHeader } from './new-client-form';

const STATUS_TABS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PAUSED', label: 'On hold' },
  { value: 'CHURNED', label: 'Stopped' },
  { value: 'LEAD', label: 'Leads' },
  { value: 'all', label: 'All' },
] as const;
const COUNT_WORD: Record<(typeof STATUS_TABS)[number]['value'], string> = { ACTIVE: 'active', PAUSED: 'on hold', CHURNED: 'stopped', LEAD: 'leads', all: 'in all' };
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
const marketName = (m: string) => MARKET_NAMES[m as (typeof MARKETS)[number]] ?? m;
const lastFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function ClientCard({ c, w }: { c: ClientView; w: ClientWorkView | undefined }) {
  const open = w?.open ?? 0;
  const overdue = w?.overdue ?? 0;
  const people = w?.people ?? [];
  const facts = [
    [String(w?.doneThisMonth ?? 0), 'done this month'],
    [hrs(w?.myMinutes ?? 0), 'your hours'],
    [w?.lastWorkedOn ? lastFmt.format(dayDate(w.lastWorkedOn)) : '-', 'last worked on'],
  ];
  return (
    <li data-testid="client-row" className="relative flex min-w-0 flex-col rounded-section bg-card px-[22px] pt-7 pb-7 transition-colors hover:bg-canvas sm:px-[26px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {/* The link covers the whole card. */}
          <Link href={`/clients/${c.id}`} className="block font-display text-[20px] leading-[1.25] font-semibold tracking-[-0.035em] [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-section">
            {c.companyName}
          </Link>
          <p className="mt-0.5 flex min-h-[26px] flex-wrap items-center gap-2 text-[15.5px] text-muted">
            {c.market ? marketName(c.market) : null}
            {c.status && c.status !== 'ACTIVE' ? <Chip tone="warning">{CLIENT_STATUS_LABELS[c.status]}</Chip> : null}
          </p>
        </div>
        {people.length ? (
          <span role="img" className="relative z-[1] mt-1 flex shrink-0 -space-x-2" aria-label={`Working on it: ${people.map((p) => p.name).join(', ')}`}>
            {people.map((p) => (
              <span key={p.id} title={p.name} className="rounded-full ring-2 ring-card">
                <Avatar name={p.name} size={38} />
              </span>
            ))}
          </span>
        ) : null}
      </div>
      <div className="mt-7 flex items-center gap-5">
        <BigNumber value={open} height={62} />
        <div>
          <p className="text-[16.5px] font-semibold tracking-[-0.02em]">open {open === 1 ? 'task' : 'tasks'}</p>
          {overdue ? (
            <Chip tone="danger" className="mt-1">
              {overdue} overdue
            </Chip>
          ) : (
            <p className="mt-0.5 text-[15.5px] text-muted">None overdue</p>
          )}
        </div>
      </div>
      <Ticks
        className="mt-[30px]"
        height={64}
        spread={open > 30}
        groups={[
          { count: overdue, className: 'bg-error-solid' },
          { count: Math.max(0, open - overdue), className: 'bg-primary' },
        ]}
      />
      <dl className="mt-[22px] grid grid-cols-3 gap-2 border-t border-border pt-5">
        {facts.map(([value, label]) => (
          <div key={label} className="flex min-w-0 flex-col-reverse justify-end">
            <dt className="text-[14.5px] leading-snug text-muted">{label}</dt>
            <dd className="font-display text-[24px] leading-[1.3] font-medium tracking-[-0.04em]">{value}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ search?: string; market?: string; status?: string; show?: string }> }) {
  const q = await searchParams;
  const qs = new URLSearchParams();
  if (q.search) qs.set('search', q.search);
  if (q.market) qs.set('market', q.market);
  // Opens on Active clients; "all" shows every status, including old ClickUp prospects.
  const status = STATUS_TABS.find((t) => t.value === q.status)?.value ?? 'ACTIVE';
  if (status !== 'all') qs.set('status', status);
  const [me, all, work] = await Promise.all([api<MeView>('/me'), api<ClientView[]>(`/clients?${qs}`), api<ClientWorkView[]>(`/clients/work?${qs}`).catch(() => [] as ClientWorkView[])]);
  const canCreate = me.permissions.includes('client.manage');
  const byId = new Map(work.map((w) => [w.clientId, w]));
  const activeOnly = q.show === 'active';
  const clients = activeOnly ? all.filter((c) => byId.get(c.id)?.activeThisMonth) : all;
  const count = clients.length >= 500 ? '500+' : String(clients.length);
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
      <ClientsHeader
        canCreate={canCreate}
        count={`${count} ${COUNT_WORD[status]}`}
        which={
          <nav aria-label="Which clients" className="flex gap-0.5">
            <Link href={keep({ show: '' })} aria-current={!activeOnly ? 'page' : undefined} className={pillTab(!activeOnly)}>
              All clients
            </Link>
            <Link href={keep({ show: 'active' })} aria-current={activeOnly ? 'page' : undefined} className={pillTab(activeOnly)}>
              Active this month
            </Link>
          </nav>
        }
      />
      <Card className="mb-2 grid gap-3.5 px-[18px] py-[18px]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Client status" className="flex flex-wrap gap-0.5">
            {STATUS_TABS.map((t) => {
              const on = status === t.value;
              return (
                <Link key={t.value} href={keep({ status: t.value === 'ACTIVE' ? '' : t.value }, ['status'])} aria-current={on ? 'page' : undefined} className={pillTab(on)}>
                  {t.label}
                  {on ? <span className="tabular-nums">{count}</span> : null}
                </Link>
              );
            })}
          </nav>
          <form action="/clients" className="w-full sm:w-[280px]">
            {activeOnly ? <input type="hidden" name="show" value="active" /> : null}
            {q.market ? <input type="hidden" name="market" value={q.market} /> : null}
            {q.status ? <input type="hidden" name="status" value={q.status} /> : null}
            <ClientSearch defaultValue={q.search ?? ''} keep={Object.fromEntries(Object.entries({ market: q.market ?? '', status: q.status ?? '', show: q.show ?? '' }).filter(([, v]) => v))} />
          </form>
        </div>
        <div role="group" aria-label="Market" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[15.5px] font-semibold">Market</span>
          <Link href={keep({}, ['market'])} aria-current={!q.market ? 'true' : undefined} className={pillFilter(!q.market)}>
            Any
          </Link>
          {MARKETS.map((m) => (
            <Link key={m} href={keep({ market: q.market === m ? '' : m }, ['market'])} aria-current={q.market === m ? 'true' : undefined} title={m} className={pillFilter(q.market === m)}>
              {MARKET_NAMES[m]}
            </Link>
          ))}
        </div>
      </Card>
      {clients.length ? (
        <>
          <ul aria-label="Clients" className="grid gap-2 lg:grid-cols-2">
            {clients.map((c) => (
              <ClientCard key={c.id} c={c} w={byId.get(c.id)} />
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-2 text-[15.5px]">
            <p className="text-muted">Each line is one open task.{clients.length >= 500 ? ' First 500 clients. Search to narrow the list.' : ''}</p>
            <p className="flex items-center gap-5">
              <span className="inline-flex items-center gap-2">
                <span aria-hidden className="size-3.5 rounded-full bg-primary" /> Open
              </span>
              <span className="inline-flex items-center gap-2">
                <span aria-hidden className="size-3.5 rounded-full bg-error-solid" /> Overdue
              </span>
            </p>
          </div>
        </>
      ) : (
        <Card>
          <EmptyState
            title={activeOnly ? 'No client worked on this month' : 'No clients found'}
            hint={activeOnly ? 'Nobody has logged work on a client yet this month.' : status === 'all' ? 'No client matches this name, website or market.' : 'Only active clients are shown, and none match. Clients on hold or stopped are under the other tabs.'}
            action={
              <Button asChild variant="outline">
                <Link href="/clients?status=all">Show all clients</Link>
              </Button>
            }
          />
        </Card>
      )}
    </>
  );
}
