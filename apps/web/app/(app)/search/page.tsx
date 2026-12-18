import { CHANNELS, DEFAULT_TIMEZONE, todayIn, type MeView, type SearchResultsView } from '@opshub/shared';
import { Button, Card, EmptyState, Input, Label, NativeSelect, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { api } from '@/lib/api';
import { PriorityChip, StatusChip } from '@/components/chips';
import { ThreadRow } from '@/features/inbox/thread-row';

const EXAMPLES = ['Demo renewal', 'invoice', 'website access'];

/** PRD 2.2: find any message by client and keyword; also tasks and clients. Results follow your access. */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; channel?: string; from?: string; to?: string }> }) {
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
    <>
      <PageHeader title="Search mail" description="Client name plus one word works best. Addresses and numbers are never searchable." />
      <form className="mb-3 grid gap-2" action="/search">
        <div className="flex gap-2">
          <Input name="q" defaultValue={q} aria-label="Search" placeholder="e.g. Demo renewal" autoFocus={!q} className="h-12 flex-1 rounded-lg border border-border bg-canvas px-4 text-[17px]" />
          <Button variant="default" type="submit" className="h-12 px-6">
            Search
          </Button>
        </div>
        <details className="text-[14px]" open={Boolean(sp.channel || sp.from || sp.to)}>
          <summary className="cursor-pointer text-muted hover:text-body">More filters</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-[160px_160px_160px]">
            <NativeSelect name="channel" defaultValue={sp.channel ?? ''} aria-label="Channel" className="rounded-lg border border-border bg-canvas px-3 py-2 text-[15px]">
              <option value="">Any channel</option>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {c === 'EMAIL' ? 'Email' : 'WhatsApp'}
                </option>
              ))}
            </NativeSelect>
            <Input type="date" name="from" defaultValue={sp.from ?? ''} aria-label="From date" className="rounded-lg border border-border bg-canvas px-3 py-2 text-[15px]" />
            <Input type="date" name="to" defaultValue={sp.to ?? ''} aria-label="To date" className="rounded-lg border border-border bg-canvas px-3 py-2 text-[15px]" />
          </div>
        </details>
      </form>
      <div className="mb-6 flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-muted">When:</span>
        {ranges.map((r) => {
          const on = sp.from === r.from && !sp.to;
          return (
            <Link key={r.label} href={link({ from: on ? undefined : r.from, to: undefined })} aria-current={on ? 'true' : undefined} className={`rounded-full border px-3 py-1 font-medium ${on ? 'border-body bg-primary text-on-primary' : 'border-border bg-canvas text-muted hover:text-body'}`}>
              {r.label}
            </Link>
          );
        })}
        {!q ? (
          <>
            <span className="ml-3 text-muted">Try:</span>
            {EXAMPLES.map((ex) => (
              <Link key={ex} href={link({ q: ex })} className="rounded-full bg-surface-alt px-3 py-1 text-body hover:bg-border">
                {ex}
              </Link>
            ))}
          </>
        ) : null}
      </div>

      {results ? (
        <>
          <p className="mb-3 font-mono text-[12px] text-muted" data-testid="search-summary">
            {total} results in {results.tookMs} ms
          </p>
          <div className="grid gap-4">
            {results.communications?.length ? (
              <Card className="p-0">
                <Label className="px-4 pt-4">Messages</Label>
                <ul className="mt-2 divide-y divide-surface-alt">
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
            {total === 0 ? <EmptyState title="Nothing found" hint="Try the client name plus one word, or pick a wider date range." /> : null}
          </div>
        </>
      ) : null}
    </>
  );
}
