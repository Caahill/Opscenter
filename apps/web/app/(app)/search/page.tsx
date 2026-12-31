import { DEFAULT_TIMEZONE, todayIn, type MeView, type SearchResultsView } from '@opshub/shared';
import { Button, Card, EmptyState, Label } from '@opshub/ui';
import Link from 'next/link';
import { api } from '@/lib/api';
import { PriorityChip, StatusChip } from '@/components/chips';
import { Icon } from '@/components/icons';
import { ThreadRow } from '@/features/inbox/thread-row';
import { WhenFilters } from './when-filters';

const EXAMPLES = ['Demo renewal', 'invoice', 'website access'];

/** PRD 2.2: find any message by client and keyword; also tasks and clients. Results follow your access. */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; channel?: string; from?: string; to?: string; more?: string }> }) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim();
  const me = await api<MeView>('/me');
  const qs = new URLSearchParams({ q, ...(sp.channel ? { channel: sp.channel } : {}), ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}) });
  const results = q.length >= 2 ? await api<SearchResultsView>(`/search?${qs}`) : null;
  const today = todayIn(me.timezone || DEFAULT_TIMEZONE);
  const shift = (days: number) => new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  const ranges = [
    { label: 'Last 7 days', from: shift(7) },
    { label: 'Last 30 days', from: shift(30) },
    { label: 'This year', from: `${today.slice(0, 4)}-01-01` },
  ];
  const link = (change: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { q: q || undefined, channel: sp.channel, from: sp.from, to: sp.to, ...change };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/search?${p}`;
  };
  const total = results ? (results.communications?.length ?? 0) + (results.tasks?.length ?? 0) + (results.clients?.length ?? 0) : 0;

  return (
    <div className="grid grid-cols-1 gap-2">
      <section className={`bg-night flex flex-col items-center rounded-section px-4 py-10 text-center text-white ${q ? '' : 'sm:min-h-[388px] sm:pt-[76px]'}`}>
        <h1 className="font-display text-[42px] leading-[1.1] font-medium tracking-[-0.06em] sm:text-[60px]">Search mail</h1>
        <p className="mt-2 text-[15.5px] text-white/85">Client name plus one word works best.</p>
        <form id="mail-search" action="/search" className="mt-5 flex h-[60px] w-full max-w-[720px] items-center gap-3 rounded-xl bg-canvas pr-2 pl-4 text-body focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-leaf sm:h-[68px] sm:gap-3.5 sm:pl-[21px]">
          <Icon name="search" size={20} className="shrink-0" />
          <input name="q" defaultValue={q} aria-label="Search" placeholder="e.g. Demo renewal" autoFocus={!q} className="h-full min-w-0 flex-1 bg-transparent text-[18px] tracking-[-0.02em] outline-none placeholder:text-muted" />
          <Button variant="leaf" type="submit" className="min-h-11 px-5 text-[16px] sm:min-h-[52px] sm:w-[119px]">
            Search
          </Button>
        </form>
        {!q ? (
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 text-[15px]">
            <span className="text-white/80">Try</span>
            {EXAMPLES.map((ex) => (
              <Link key={ex} href={link({ q: ex })} className="inline-flex min-h-10 items-center rounded-full bg-white/10 px-3.5 font-semibold hover:bg-white/20">
                {ex}
              </Link>
            ))}
          </div>
        ) : null}
      </section>
      <WhenFilters
        key={`${sp.channel}-${sp.from}-${sp.to}`}
        formId="mail-search"
        channel={sp.channel ?? ''}
        whatsapp={me.permissions.includes('inbox.whatsapp')}
        from={sp.from ?? ''}
        to={sp.to ?? ''}
        startOpen={Boolean(sp.more || sp.channel || sp.to || (sp.from && !ranges.some((r) => r.from === sp.from)))}
        ranges={ranges.map((r) => {
          const on = sp.from === r.from && !sp.to;
          return { label: r.label, on, href: link({ from: on ? undefined : r.from, to: undefined }) };
        })}
      />

      {results ? (
        <>
          <p className="px-2 pt-1 text-[14.5px] text-muted" data-testid="search-summary">
            {total} results in {results.tookMs} ms
          </p>
          <div className="grid grid-cols-1 gap-2">
            {results.communications?.length ? (
              <Card className="p-0 pt-5">
                <Label className="px-5 sm:px-7">Messages</Label>
                <ul className="mt-3 divide-y border-t border-border divide-border">
                  {results.communications.map((t) => (
                    <ThreadRow key={t.threadKey} t={t} timezone={me.timezone} />
                  ))}
                </ul>
              </Card>
            ) : null}
            {results.tasks?.length ? (
              <Card>
                <Label>Tasks</Label>
                <ul className="mt-2 space-y-1">
                  {results.tasks.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center gap-2">
                      <Link href={`/tasks/${t.id}`} className="text-link">
                        {t.title}
                      </Link>
                      <span className="text-[13px] text-muted">{t.clientName}</span>
                      <StatusChip status={t.statusType} />
                      <PriorityChip priority={t.priority} />
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
            {results.clients?.length ? (
              <Card>
                <Label>Clients</Label>
                <ul className="mt-2 space-y-1">
                  {results.clients.map((c) => (
                    <li key={c.id}>
                      <Link href={`/clients/${c.id}`} className="text-link">
                        {c.companyName}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
            {total === 0 ? (
              <Card>
                <EmptyState title="Nothing found" hint="Try the client name plus one word, or pick a wider date range." />
              </Card>
            ) : null}
          </div>
        </>
      ) : (
        <Card className="flex min-h-[264px] flex-col items-center justify-center text-center">
          <span aria-hidden className="flex size-[60px] items-center justify-center rounded-2xl bg-track">
            <Icon name="mail" size={19} />
          </span>
          <p className="mt-2.5 text-[16.5px] font-semibold tracking-[-0.02em]">{q ? 'Type at least 2 letters' : 'Results show here'}</p>
          <p className="mt-1.5 text-[15.5px] text-muted">Addresses and numbers are never searchable.</p>
        </Card>
      )}
    </div>
  );
}
