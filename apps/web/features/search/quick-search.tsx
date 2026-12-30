'use client';
// The search box at the top of every page (screen review, Dec 2026): pages, clients and open tasks
// as you type. Ctrl+K (Cmd+K on Mac) jumps to it. Only asks the API for what the person may see;
// the API still decides what comes back.
import type { ClientView, TaskView } from '@opshub/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { getJson } from '@/lib/client';
import { ask, askKind, type AskCan, type Answer } from './ask';

export interface SearchPage {
  href: string;
  label: string;
  icon: IconName;
}

interface Hit {
  key: string;
  href: string;
  label: string;
  hint?: string;
  icon: IconName;
  group: 'Pages' | 'Clients' | 'Tasks';
}

export function QuickSearch({ pages, canClients, canTasks, can }: { pages: SearchPage[]; canClients: boolean; canTasks: boolean; can: AskCan }) {
  const router = useRouter();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const [mac, setMac] = useState(false);
  const [answer, setAnswer] = useState<Extract<Answer, { text: string }> | null>(null);

  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    // Ask Ops Hub on Home hands over anything it does not know.
    const onAsk = (e: Event) => {
      setQ((e as CustomEvent<string>).detail);
      setOpen(true);
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('opshub:search', onAsk);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('opshub:search', onAsk);
    };
  }, []);

  useEffect(() => {
    const term = q.trim();
    const lower = term.toLowerCase();
    const pageHits: Hit[] = term
      ? pages
          .filter((p) => p.label.toLowerCase().includes(lower))
          .slice(0, 4)
          .map((p) => ({ key: `p${p.href}`, href: p.href, label: p.label, icon: p.icon, group: 'Pages' }))
      : [];
    setHits(pageHits);
    setActive(0);
    if (term.length < 2 || (!canClients && !canTasks)) {
      setLoading(false);
      return;
    }
    let stale = false;
    setLoading(true);
    const t = setTimeout(async () => {
      const s = encodeURIComponent(term);
      const [clients, tasks] = await Promise.all([
        canClients ? getJson<ClientView[]>(`/clients?search=${s}`).catch(() => [] as ClientView[]) : Promise.resolve([] as ClientView[]),
        canTasks ? getJson<TaskView[]>(`/tasks?search=${s}&open=true&limit=6`).catch(() => [] as TaskView[]) : Promise.resolve([] as TaskView[]),
      ]);
      if (stale) return;
      setHits([
        ...pageHits,
        ...clients.slice(0, 5).map<Hit>((c) => ({ key: `c${c.id}`, href: `/clients/${c.id}`, label: c.companyName ?? 'Client', icon: 'clients', group: 'Clients' })),
        ...tasks.slice(0, 6).map<Hit>((t) => ({ key: `t${t.id}`, href: `/tasks/${t.id}`, label: t.title ?? 'Task', hint: t.clientName, icon: 'tasks', group: 'Tasks' })),
      ]);
      setLoading(false);
    }, 250);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, pages, canClients, canTasks]);

  function go(href: string) {
    setOpen(false);
    setQ('');
    input.current?.blur();
    router.push(href);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, Math.max(hits.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = hits[active];
      if (askKind(q, can)) {
        setLoading(true);
        void ask(q, can).then((a) => {
          setLoading(false);
          if (a && 'go' in a) go(a.go);
          else setAnswer(a);
        });
      } else if (hit) go(hit.href);
      else if (canTasks && q.trim()) go(`/tasks?search=${encodeURIComponent(q.trim())}`);
    } else if (e.key === 'Escape') {
      setOpen(false);
      input.current?.blur();
    }
  }

  const term = q.trim();
  const show = open && term.length > 0;
  let lastGroup = '';

  return (
    <div className="relative w-full max-w-[506px]" data-testid="quick-search">
      <label className="flex h-12 items-center gap-3.5 rounded-full bg-canvas px-[18px] text-body focus-within:outline-2 focus-within:outline-ring">
        <Icon name="search" size={20} />
        <input
          ref={input}
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAnswer(null);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          placeholder={canClients || canTasks ? can.capacity ? 'Search, or ask: who is free today?' : 'Search, or ask: is a pod free now?' : 'Search pages...'}
          aria-label="Search Ops Hub"
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[16px] text-body outline-none placeholder:text-muted"
        />
        <kbd className="hidden shrink-0 font-sans text-[14px] font-medium text-muted sm:inline">{mac ? '⌘ K' : 'Ctrl K'}</kbd>
      </label>
      {show ? (
        <div id={listId} role="listbox" className="absolute top-14 left-0 z-30 w-full overflow-hidden rounded-xxl bg-canvas p-1.5 shadow-panel">
          {answer ? (
            <p role="status" className="rounded-xl bg-leaf-soft px-3 py-2.5 text-[15px] text-leaf-ink">
              {answer.text}{' '}
              <a href={answer.href} onMouseDown={(e) => e.preventDefault()} className="font-semibold underline">
                Open
              </a>
            </p>
          ) : askKind(q, can) ? (
            <p className="px-3 py-2 text-[14px] text-muted">Press Enter for the answer.</p>
          ) : null}
          {hits.map((h, i) => {
            const heading = h.group !== lastGroup ? h.group : null;
            lastGroup = h.group;
            return (
              <div key={h.key}>
                {heading ? <p className="px-3 pt-2 pb-1 text-[13px] font-medium text-muted">{heading}</p> : null}
                <Link
                  href={h.href}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.preventDefault();
                    go(h.href);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-[15px] ${i === active ? 'bg-surface-alt' : ''}`}
                >
                  <Icon name={h.icon} size={16} className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 truncate">{h.label}</span>
                  {h.hint ? <span className="max-w-[40%] shrink-0 truncate text-[12px] text-muted">{h.hint}</span> : null}
                </Link>
              </div>
            );
          })}
          {loading ? <p className="px-3 py-2 text-[13px] text-muted">Searching...</p> : null}
          {!loading && hits.length === 0 && !askKind(q, can) ? (
            <p className="px-3 py-2 text-[13px] text-muted">{term.length < 2 && (canClients || canTasks) ? 'Keep typing to search clients and tasks.' : 'Nothing found.'}</p>
          ) : null}
          {canTasks && term ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(`/tasks?search=${encodeURIComponent(term)}`)}
              className="mt-1 block w-full border-t border-border px-3 py-2 text-left text-[13px] text-link hover:bg-surface"
            >
              See all tasks matching &quot;{term}&quot; →
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
