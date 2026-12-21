'use client';
// Content Tracker (PRD 1.5, from Loop): each client's blogs and pages for the month. Click the button
// next to a blog when it moves to the next step.
import {
  CONTENT_KIND_LABELS,
  CONTENT_SECTION_LABELS,
  CONTENT_STEPS,
  CONTENT_TABS,
  CONTENT_WAIT_DAYS,
  type ContentItemView,
  type ContentMonthView,
  type ContentSection,
  type ContentStep,
  type ContentTab,
} from '@opshub/shared';
import { Button, Chip, cn, EmptyState, Input, NativeSelect } from '@opshub/ui';
import Link from 'next/link';
import { useState } from 'react';
import { send, useAction } from '@/lib/client';
import { ContentForm } from './content-form';
import { dayMonth, doneUnits, isDone, isLate, monthName, nextStep, shiftMonth, shortMonth, stepInfo, tally, units, waitingDays } from './content-parts';

type Quick = '' | 'wait' | 'hold' | 'late';
type Stage = ContentStep | 'done' | 'pending';
const BLOG_STAGES: Array<{ key: Stage; label: string }> = [
  { key: 'written', label: 'To write' },
  { key: 'images', label: 'Images' },
  { key: 'approval', label: 'With client' },
  { key: 'uploaded', label: 'To upload' },
  { key: 'done', label: 'Completed' },
];
// Pages have no steps (Vedika, 16 Dec 2026): only how many are left and how many are done.
const PAGE_STAGES: Array<{ key: Stage; label: string }> = [
  { key: 'pending', label: 'Pages to do' },
  { key: 'done', label: 'Completed' },
];
const pageStatus = (r: ContentItemView) => (isDone(r) ? 'Completed' : r.done > 0 ? 'In progress' : 'Not started');

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function ItemLine({ r, label, today }: { r: ContentItemView; label: string; today: string }) {
  const { run, busy, error } = useAction();
  const next = nextStep(r);
  const wait = waitingDays(r);
  if (r.kind !== 'BLOG') {
    const status = pageStatus(r);
    return (
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 shrink-0 text-[13px] text-muted">{label}</span>
          <span className="text-[14px] font-medium">
            {r.done}/{r.qty} done
          </span>
          <span className="ml-auto flex shrink-0 items-center justify-end gap-2 md:w-60">
            {r.done > 0 && !r.hold ? (
              <Button size="sm" variant="tertiary" disabled={busy} title="Take one page back" aria-label="One less page done" onClick={() => run(() => send('POST', `/content/${r.id}/minus`))}>
                -1
              </Button>
            ) : null}
            {!isDone(r) && !r.hold ? (
              <Button size="sm" variant="tertiary" disabled={busy} title="One more page done" onClick={() => run(() => send('POST', `/content/${r.id}/plus`))}>
                +1 done
              </Button>
            ) : null}
            {r.hold ? <Chip tone="muted">On hold</Chip> : <Chip tone={status === 'Completed' ? 'success' : status === 'In progress' ? 'warning' : 'neutral'}>{status}</Chip>}
          </span>
        </div>
        {isLate(r, today) ? <p className="text-[12px] text-error">Was due {dayMonth(r.dueDate!)}</p> : null}
        {error ? (
          <p className="text-[12px] text-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
        <span className="w-24 shrink-0 text-[13px] text-muted">
          {label}
        </span>
        <span className="flex min-w-0 flex-wrap gap-1" role="group" aria-label="Steps">
          {CONTENT_STEPS.map((s) => {
            const on = !!r.steps[s.key];
            return (
              <button
                key={s.key}
                type="button"
                disabled={busy}
                aria-pressed={on}
                aria-label={s.title}
                title={`${s.title}: ${on ? 'done (click to undo)' : 'click to tick'}`}
                onClick={() => run(() => send('POST', `/content/${r.id}/step`, { step: s.key, on: !on }))}
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[12px]',
                  on ? 'border-accent/30 bg-accent/10 text-accent' : 'border-border text-muted hover:text-body',
                  !on && next === s.key && 'border-dashed border-accent/60 text-body',
                )}
              >
                {s.label}
                {s.key === 'approval' && wait > 0 ? <span className={cn('ml-1', wait >= CONTENT_WAIT_DAYS && 'text-error')}>{wait}d</span> : null}
              </button>
            );
          })}
        </span>
        <span className="ml-auto flex shrink-0 items-center justify-end gap-2 md:w-44">
          {r.hold ? (
            <Chip tone="muted">On hold</Chip>
          ) : next ? (
            <Button size="sm" variant="tertiary" disabled={busy} title={`Mark: ${stepInfo(next).title}`} onClick={() => run(() => send('POST', `/content/${r.id}/step`, { step: next, on: true }))}>
              {stepInfo(next).next} ›
            </Button>
          ) : (
            <Chip tone="success">Completed</Chip>
          )}
        </span>
      </div>
      {isLate(r, today) ? <p className="text-[12px] text-error">Was due {dayMonth(r.dueDate!)}</p> : null}
      {error ? (
        <p className="text-[12px] text-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** One client's rows in a section: "2 blogs · 2000 words · writer", then a line per blog or page row. */
function ClientCard({ rows, today, onEdit }: { rows: ContentItemView[]; today: string; onEdit: (r: ContentItemView) => void }) {
  const first = rows[0]!;
  const blogs = rows.filter((r) => r.kind === 'BLOG');
  const pages = rows.filter((r) => r.kind !== 'BLOG').reduce((n, r) => n + r.qty, 0);
  const what = [blogs.length ? `${blogs.length} ${blogs.length === 1 ? 'blog' : 'blogs'}` : '', pages ? `${pages} ${pages === 1 ? 'page' : 'pages'}` : ''].filter(Boolean).join(', ');
  const kindCount = new Map<string, number>();
  const notes = rows.filter((r) => r.note || r.link);
  return (
    <article className="grid gap-2 border-b border-border px-4 py-3 last:border-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h4 className="font-semibold">{first.clientName}</h4>
        <span className="text-[13px] text-muted">
          {what}
          {first.words ? ` · ${first.words} words` : ''}
          {first.dueDate ? ` · ${isLate(first, today) ? 'was due' : 'due'} ${dayMonth(first.dueDate)}` : ''}
          {first.askedByName ? ` · for ${first.askedByName}` : ''}
        </span>
        {first.writerName ? (
          <span className="flex items-center gap-1 text-[13px]">
            <span className="grid size-5 place-items-center rounded-full bg-surface-alt text-[10px] font-semibold">{initials(first.writerName)}</span>
            {first.writerName}
          </span>
        ) : (
          <Chip tone="warning">No writer</Chip>
        )}
      </div>
      {rows.map((r) => {
        const kind = CONTENT_KIND_LABELS[r.kind];
        const same = rows.filter((x) => x.kind === r.kind).length;
        const n = (kindCount.get(r.kind) ?? 0) + 1;
        kindCount.set(r.kind, n);
        return (
          <div key={r.id} className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <ItemLine r={r} label={same > 1 ? `${kind} ${n}` : kind} today={today} />
            </div>
            <Button size="sm" variant="ghost" aria-label={`Change ${first.clientName} ${same > 1 ? `${kind} ${n}` : kind}`} title="Change" onClick={() => onEdit(r)}>
              Edit
            </Button>
          </div>
        );
      })}
      {notes.map((r) => (
        <p key={r.id} className="rounded-md bg-surface-alt px-3 py-1.5 text-[13px]">
          {r.note}
          {r.link ? (
            <a href={r.link} target="_blank" rel="noreferrer" className="ml-2 text-link hover:underline">
              Open doc
            </a>
          ) : null}
        </p>
      ))}
    </article>
  );
}

function groupByClient(rows: ContentItemView[]) {
  const groups = new Map<string, ContentItemView[]>();
  for (const r of rows) groups.set(r.clientId, [...(groups.get(r.clientId) ?? []), r]);
  return [...groups.values()];
}

export function ContentTracker({ view, meId, today, askedByDefault }: { view: ContentMonthView; meId: string; today: string; askedByDefault?: string }) {
  const isWriter = view.writers.some((w) => w.id === meId);
  const [tab, setTab] = useState<ContentTab>('seo');
  const [mine, setMine] = useState(isWriter);
  const [asker, setAsker] = useState('');
  const [q, setQ] = useState('');
  const [quick, setQuick] = useState<Quick>('');
  const [stage, setStage] = useState<Stage | ''>('');
  const [adding, setAdding] = useState<ContentSection | null>(null);
  const [editing, setEditing] = useState<ContentItemView | null>(null);
  const { run, busy, error } = useAction();

  const sections = CONTENT_TABS.find((t) => t.key === tab)!.sections as readonly ContentSection[];
  const inTab = (rows: ContentItemView[]) => rows.filter((r) => sections.includes(r.section));
  const base = (rows: ContentItemView[]) => rows.filter((r) => (!mine || r.writerId === meId) && (!asker || r.askedById === asker));
  const filtered = (rows: ContentItemView[]) => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!needle || r.clientName.toLowerCase().includes(needle) || (r.note ?? '').toLowerCase().includes(needle)) &&
        (quick !== 'wait' || waitingDays(r) >= CONTENT_WAIT_DAYS) &&
        (quick !== 'hold' || r.hold) &&
        (quick !== 'late' || isLate(r, today)) &&
        (!stage || (stage === 'done' ? isDone(r) : stage === 'pending' ? !r.hold && !isDone(r) && r.kind !== 'BLOG' : !r.hold && r.kind === 'BLOG' && nextStep(r) === stage)),
    );
  };

  const tabRows = base(inTab(view.items));
  const live = tabRows.filter((r) => !r.hold);
  const all = tally(view.items);
  const tabTally = tally(tabRows);
  const stages = tab === 'pages' ? PAGE_STAGES : BLOG_STAGES;
  const stageCount = (k: Stage) =>
    k === 'done'
      ? live.reduce((n, r) => n + doneUnits(r), 0)
      : k === 'pending'
        ? live.filter((r) => r.kind !== 'BLOG').reduce((n, r) => n + units(r) - doneUnits(r), 0)
        : live.filter((r) => r.kind === 'BLOG' && nextStep(r) === k).length;
  const waitLong = live.filter((r) => waitingDays(r) >= CONTENT_WAIT_DAYS).length;
  const late = tabRows.filter((r) => isLate(r, today)).length;
  const carry = filtered(base(inTab(view.carry)));
  const prev = shiftMonth(view.month, -1);
  const next = shiftMonth(view.month, 1);
  const askers = [...new Map(view.items.filter((r) => r.askedById).map((r) => [r.askedById!, r.askedByName ?? ''])).entries()].sort((a, b) => a[1].localeCompare(b[1]));

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="tertiary"
          disabled={busy || view.items.length === 0}
          title="Same clients and number of blogs, with every step cleared"
          onClick={() => run(() => send('POST', '/content/copy-month', { from: view.month, to: next }))}
        >
          Start {shortMonth(next)}
        </Button>
        <Button variant="tertiary" asChild>
          <a href={`/api/v1/content/export?month=${view.month}`}>Excel</a>
        </Button>
        <Button onClick={() => setAdding(sections[0]!)}>Add</Button>
        {error ? (
          <p className="text-[13px] text-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/content?month=${prev}`} aria-label="Previous month" className="rounded px-2 text-[18px] text-muted hover:text-body">
          ‹
        </Link>
        <h2 className="text-[20px] font-semibold">{monthName(view.month)}</h2>
        <Link href={`/content?month=${next}`} aria-label="Next month" className="rounded px-2 text-[18px] text-muted hover:text-body">
          ›
        </Link>
        <span className="text-[13px] text-muted">
          {all.done} of {all.target} done · {all.pending} pending · {all.hold} on hold
        </span>
        {view.earlierPending ? <Chip tone="warning">{view.earlierPending} pending from earlier months</Chip> : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav className="flex flex-wrap gap-1" aria-label="Content sections">
          {CONTENT_TABS.map((t) => {
            const tt = tally(base(view.items.filter((r) => (t.sections as readonly string[]).includes(r.section))));
            return (
              <button
                key={t.key}
                type="button"
                aria-pressed={tab === t.key}
                onClick={() => {
                  setTab(t.key);
                  setStage('');
                }}
                className={cn('rounded-full border px-3 py-1 text-[13px]', tab === t.key ? 'border-primary bg-primary text-on-primary' : 'border-border hover:bg-surface-alt')}
              >
                {t.label} {tt.done}/{tt.target}
              </button>
            );
          })}
        </nav>
        <div className="flex rounded-md border border-border p-0.5 text-[13px]" role="group" aria-label="Whose">
          {[
            [true, isWriter ? 'My blogs' : 'Mine'],
            [false, 'Everyone'],
          ].map(([v, label]) => (
            <button key={String(v)} type="button" aria-pressed={mine === v} onClick={() => setMine(v as boolean)} className={cn('rounded px-3 py-1', mine === v ? 'bg-primary text-on-primary' : 'text-muted')}>
              {label as string}
            </button>
          ))}
        </div>
      </div>

      <div className={cn('grid grid-cols-2 gap-2', tab === 'pages' ? 'sm:grid-cols-2' : 'sm:grid-cols-3 lg:grid-cols-5')}>
        {stages.map((s) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={stage === s.key}
            onClick={() => setStage(stage === s.key ? '' : s.key)}
            className={cn(
              'grid gap-1 rounded-lg border p-3 text-left',
              stage === s.key ? 'border-primary' : 'border-border',
              s.key === 'approval' && waitLong ? 'bg-[#fffbeb]' : '',
            )}
          >
            <span className="text-[12px] text-muted">
              {s.label}
              {s.key === 'approval' && waitLong ? ` · ${waitLong} over ${CONTENT_WAIT_DAYS} days` : ''}
            </span>
            <span className="text-[22px] font-semibold">
              {stageCount(s.key)}
              {s.key === 'done' ? <span className="text-[14px] font-normal text-muted"> / {tabTally.target}</span> : null}
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {waitLong ? (
          <Button size="sm" variant={quick === 'wait' ? 'primary' : 'tertiary'} onClick={() => setQuick(quick === 'wait' ? '' : 'wait')}>
            {waitLong} waiting on client {CONTENT_WAIT_DAYS}+ days
          </Button>
        ) : null}
        {tabTally.hold ? (
          <Button size="sm" variant={quick === 'hold' ? 'primary' : 'tertiary'} onClick={() => setQuick(quick === 'hold' ? '' : 'hold')}>
            {tabTally.hold} on hold
          </Button>
        ) : null}
        {late ? (
          <Button size="sm" variant={quick === 'late' ? 'primary' : 'tertiary'} onClick={() => setQuick(quick === 'late' ? '' : 'late')}>
            {late} past due date
          </Button>
        ) : null}
        <NativeSelect aria-label="Asked by" value={asker} onChange={(e) => setAsker(e.target.value)} wrapperClassName="ml-auto w-48">
          <option value="">Asked by anyone</option>
          {askers.map(([id, name]) => (
            <option key={id} value={id}>
              Asked by {name}
            </option>
          ))}
        </NativeSelect>
        <Input aria-label="Search client or comment" placeholder="Search client or comment" value={q} onChange={(e) => setQ(e.target.value)} className="w-64" />
      </div>

      {carry.length ? (
        <section className="overflow-hidden rounded-xl border border-[#f5d28a] bg-[#fffbeb]">
          <header className="px-4 pt-3">
            <h3 className="font-semibold">
              Still pending from {shortMonth(prev)} <Chip tone="warning">{carry.length} to finish</Chip>
            </h3>
            <p className="text-[13px] text-muted">Finish these first. Ticking them updates {shortMonth(prev)}&apos;s tracker.</p>
          </header>
          <div className="mt-2 bg-canvas">
            {groupByClient(carry).map((rows) => (
              <ClientCard key={rows[0]!.id} rows={rows} today={today} onEdit={setEditing} />
            ))}
          </div>
        </section>
      ) : null}

      {sections.map((section) => {
        const rows = filtered(tabRows.filter((r) => r.section === section));
        const t = tally(tabRows.filter((r) => r.section === section));
        return (
          <section key={section} className="overflow-hidden rounded-xl border border-border">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2">
              <div>
                <h3 className="font-semibold">{CONTENT_SECTION_LABELS[section]}</h3>
                <p className="text-[13px] text-muted">
                  {t.done} of {t.target} done · {t.pending} pending
                </p>
              </div>
              <Button size="sm" variant="tertiary" onClick={() => setAdding(section)}>
                Add
              </Button>
            </header>
            {rows.length ? (
              groupByClient(rows).map((g) => <ClientCard key={g[0]!.id} rows={g} today={today} onEdit={setEditing} />)
            ) : (
              <EmptyState className="m-4" title="Nothing here" hint={mine ? 'Switch to Everyone to see the whole team.' : 'Add a client to this section.'} />
            )}
          </section>
        );
      })}

      {adding ? <ContentForm view={view} section={adding} askedBy={askedByDefault} open onOpenChange={(o) => !o && setAdding(null)} /> : null}
      {editing ? <ContentForm view={view} section={editing.section} item={editing} open onOpenChange={(o) => !o && setEditing(null)} /> : null}
    </div>
  );
}
