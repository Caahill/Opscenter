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
import { Button, Card, Chip, cn, BigNumber, EmptyState, Input, NativeSelect, PageHeader, Ticks } from '@opshub/ui';
import { Fragment, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { pillTab } from '@/components/pills';
import { send, useAction } from '@/lib/client';
import { ContentForm } from './content-form';
import { dayMonth, doneUnits, isDone, isLate, nextStep, shiftMonth, shortMonth, stepInfo, tally, units, waitingDays } from './content-parts';
import { MonthNav } from './month-nav';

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

/** What the black button says for each step. */
const MARK: Record<ContentStep, string> = { written: 'Mark written', images: 'Images ready', approval: 'Client approved', uploaded: 'Mark uploaded', completed: 'Mark done' };
/** Clients shown under "Still pending" before "Show more". */
const CARRY_SHOWN = 2;

/** The five steps as dots on a line. Click one to tick it or take it back. */
function Steps({ r, busy, onStep }: { r: ContentItemView; busy: boolean; onStep: (step: ContentStep, on: boolean) => void }) {
  const next = nextStep(r);
  const wait = waitingDays(r);
  return (
    <div className="flex w-full items-start lg:w-[424px]" role="group" aria-label="Steps">
      {CONTENT_STEPS.map((s, i) => {
        const on = !!r.steps[s.key];
        const current = !on && next === s.key;
        return (
          <Fragment key={s.key}>
            {i > 0 ? <span aria-hidden className={cn('mt-[11px] h-[1.5px] min-w-1 flex-1', on ? 'bg-primary' : 'bg-border-strong/50')} /> : null}
            <button
              type="button"
              disabled={busy}
              aria-pressed={on}
              aria-label={s.title}
              title={`${s.title}: ${on ? 'done (click to undo)' : 'click to tick'}`}
              onClick={() => onStep(s.key, !on)}
              className="group/step grid min-w-[50px] justify-items-center gap-1 pt-[3px] sm:min-w-[58px]"
            >
              <span
                aria-hidden
                className={cn(
                  'flex size-[18px] items-center justify-center rounded-full border-2 group-hover/step:border-primary',
                  on ? 'border-primary bg-primary text-on-primary' : current ? 'border-primary bg-surface-alt' : 'border-border-strong bg-canvas',
                )}
              >
                {on ? <Icon name="tick" size={11} /> : null}
              </span>
              <span className={cn('text-[13px] leading-tight sm:text-[14px]', on || current ? 'font-semibold text-body' : 'text-muted')}>
                {s.label}
                {s.key === 'approval' && wait > 0 ? <span className={cn('ml-1', wait >= CONTENT_WAIT_DAYS && 'text-error')}>{wait}d</span> : null}
              </span>
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

/** One blog or page row: who and what at the left, its steps, the button for the next one, and Edit. */
function ItemLine({ r, head, editLabel, today, onEdit }: { r: ContentItemView; head: ReactNode; editLabel: string; today: string; onEdit: () => void }) {
  const { run, busy, error } = useAction();
  const next = nextStep(r);
  const status = pageStatus(r);
  const step = (key: ContentStep, on: boolean) => run(() => send('POST', `/content/${r.id}/step`, { step: key, on }));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 lg:flex-nowrap">
        <div className="min-w-0 basis-full lg:flex-1 lg:basis-0">{head}</div>
        {r.kind === 'BLOG' ? <Steps r={r} busy={busy} onStep={step} /> : <span className="text-[15.5px] font-semibold">{`${r.done}/${r.qty} done`}</span>}
        <div className="ml-auto flex shrink-0 items-center justify-end gap-1 lg:w-[228px]">
          {r.hold ? (
            <Chip tone="muted">On hold</Chip>
          ) : r.kind !== 'BLOG' ? (
            <>
              <Chip tone={status === 'Completed' ? 'success' : status === 'In progress' ? 'warning' : 'neutral'}>{status}</Chip>
              {r.done > 0 ? (
                <Button size="sm" variant="tertiary" disabled={busy} title="Take one page back" aria-label="One less page done" onClick={() => run(() => send('POST', `/content/${r.id}/minus`))}>
                  -1
                </Button>
              ) : null}
              {!isDone(r) ? (
                <Button size="sm" disabled={busy} title="One more page done" onClick={() => run(() => send('POST', `/content/${r.id}/plus`))}>
                  +1 done
                </Button>
              ) : null}
            </>
          ) : next ? (
            <Button className="min-h-10 px-3.5" disabled={busy} title={`Mark: ${stepInfo(next).title}`} onClick={() => step(next, true)}>
              <Icon name="tick" size={14} /> {MARK[next]}
            </Button>
          ) : (
            <Chip tone="success">Completed</Chip>
          )}
          <Button variant="ghost" className="min-h-10 px-3.5" aria-label={`Change ${editLabel}`} title="Change" onClick={onEdit}>
            Edit
          </Button>
        </div>
      </div>
      {isLate(r, today) ? <p className="mt-1 text-[13.5px] font-medium text-error">Was due {dayMonth(r.dueDate!)}</p> : null}
      {error ? (
        <p className="mt-1 text-[13.5px] text-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** One client's rows in a section: name, writer and "2 blogs · 2000 words", then a line per blog or page row. */
function ClientCard({ rows, today, onEdit }: { rows: ContentItemView[]; today: string; onEdit: (r: ContentItemView) => void }) {
  const first = rows[0]!;
  const blogs = rows.filter((r) => r.kind === 'BLOG');
  const pages = rows.filter((r) => r.kind !== 'BLOG').reduce((n, r) => n + r.qty, 0);
  const what = [blogs.length ? `${blogs.length} ${blogs.length === 1 ? 'blog' : 'blogs'}` : '', pages ? `${pages} ${pages === 1 ? 'page' : 'pages'}` : ''].filter(Boolean).join(', ');
  const facts = [
    what,
    first.words ? `${first.words} words` : '',
    first.dueDate ? `${isLate(first, today) ? 'was due' : 'due'} ${dayMonth(first.dueDate)}` : '',
    first.askedByName ? `for ${first.askedByName}` : '',
  ].filter(Boolean);
  const kindCount = new Map<string, number>();
  const notes = rows.filter((r) => r.note || r.link);
  return (
    <article className="grid gap-3.5 border-t border-border px-5 py-4">
      {rows.map((r, i) => {
        const kind = CONTENT_KIND_LABELS[r.kind];
        const same = rows.filter((x) => x.kind === r.kind).length;
        const n = (kindCount.get(r.kind) ?? 0) + 1;
        kindCount.set(r.kind, n);
        const label = same > 1 ? `${kind} ${n}` : kind;
        return (
          <ItemLine
            key={r.id}
            r={r}
            today={today}
            editLabel={`${first.clientName} ${label}`}
            onEdit={() => onEdit(r)}
            head={
              i === 0 ? (
                <>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h4 className="text-[16px] font-semibold tracking-[-0.02em]">{first.clientName}</h4>
                    {first.writerName ? (
                      <Chip tone="neutral" title="Writer">
                        {first.writerName}
                      </Chip>
                    ) : (
                      <Chip tone="warning">No writer</Chip>
                    )}
                  </div>
                  <p className="mt-0.5 text-[14.5px] text-muted">
                    <span>{label}</span>
                    {facts.map((f) => ` · ${f}`).join('')}
                  </p>
                </>
              ) : (
                <p className="text-[14.5px] text-muted">{label}</p>
              )
            }
          />
        );
      })}
      {notes.map((r) => (
        <p key={r.id} className="rounded-lg bg-surface-alt px-3 py-1.5 text-[14.5px] text-muted [overflow-wrap:anywhere]">
          {r.note}
          {r.link ? (
            <a href={r.link} target="_blank" rel="noreferrer" className={cn('font-semibold text-body underline underline-offset-4', r.note && 'ml-2')}>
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

export function ContentTracker({ view, meId, today, askedByDefault, extra }: { view: ContentMonthView; meId: string; today: string; askedByDefault?: string; /** More buttons for the header (Import from Loop). */ extra?: ReactNode }) {
  const isWriter = view.writers.some((w) => w.id === meId);
  const [tab, setTab] = useState<ContentTab>('seo');
  const [mine, setMine] = useState(isWriter);
  const [asker, setAsker] = useState('');
  const [q, setQ] = useState('');
  const [quick, setQuick] = useState<Quick>('');
  const [stage, setStage] = useState<Stage | ''>('');
  const [allCarry, setAllCarry] = useState(false);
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
  const hasCarry = inTab(view.carry).length > 0;
  const carryGroups = groupByClient(carry);
  const carryShown = allCarry || q.trim() ? carryGroups : carryGroups.slice(0, CARRY_SHOWN);
  const prev = shiftMonth(view.month, -1);
  const next = shiftMonth(view.month, 1);
  const askers = [...new Map(view.items.filter((r) => r.askedById).map((r) => [r.askedById!, r.askedByName ?? ''])).entries()].sort((a, b) => a[1].localeCompare(b[1]));

  const quicks: Array<{ key: Exclude<Quick, ''>; n: number; label: string }> = [
    { key: 'hold', n: tabTally.hold, label: `${tabTally.hold} on hold` },
    { key: 'wait', n: waitLong, label: `${waitLong} waiting on client ${CONTENT_WAIT_DAYS}+ days` },
    { key: 'late', n: late, label: `${late} past due date` },
  ];
  // The filters sit at the top right of the first list, whichever that is.
  const filters = (
    <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:justify-end">
      {quicks.map((x) =>
        x.n || quick === x.key ? (
          <Button key={x.key} variant={quick === x.key ? 'primary' : 'outline'} aria-pressed={quick === x.key} className="min-h-10 px-3.5 font-medium" onClick={() => setQuick(quick === x.key ? '' : x.key)}>
            {x.label}
          </Button>
        ) : null,
      )}
      <NativeSelect aria-label="Asked by" value={asker} onChange={(e) => setAsker(e.target.value)} wrapperClassName="w-full sm:w-[186px]" className="h-10 min-h-10">
        <option value="">Asked by anyone</option>
        {askers.map(([id, name]) => (
          <option key={id} value={id}>
            Asked by {name}
          </option>
        ))}
      </NativeSelect>
      <Input aria-label="Search client or comment" placeholder="Search client or comment" value={q} onChange={(e) => setQ(e.target.value)} className="h-10 min-h-10 w-full sm:w-[210px]" />
    </div>
  );

  return (
    <div>
      <PageHeader
        title="Content Tracker"
        count={`${all.done} of ${all.target}`}
        description="Each client's blogs and pages for the month. Click the button next to a blog when it moves to the next step."
        actions={
          <>
            {extra}
            <Button variant="outline" asChild>
              <a href={`/api/v1/content/export?month=${view.month}`}>
                <Icon name="file" size={16} /> Excel
              </a>
            </Button>
            <Button
              variant="outline"
              disabled={busy || view.items.length === 0}
              title="Same clients and number of blogs, with every step cleared"
              onClick={() => run(() => send('POST', '/content/copy-month', { from: view.month, to: next }))}
            >
              Start {shortMonth(next)}
            </Button>
            <Button onClick={() => setAdding(sections[0]!)}>
              <Icon name="plus" size={16} /> Add
            </Button>
          </>
        }
      />
      {error ? (
        <p className="mb-2 px-1 text-[14.5px] text-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="mb-2 flex flex-wrap items-center gap-x-6 gap-y-3">
        <MonthNav path="/content" month={view.month} />
        <div className="min-w-[240px] flex-1">
          <div role="progressbar" aria-label="Done this month" aria-valuemin={0} aria-valuemax={all.target} aria-valuenow={all.done} className="h-4 overflow-hidden rounded-full bg-track">
            <div className="h-full bg-primary" style={{ width: `${all.target ? (all.done / all.target) * 100 : 0}%` }} />
          </div>
          <p className="mt-1 text-[14.5px] text-muted">
            <b className="font-semibold text-body">
              {all.done} of {all.target} done
            </b>{' '}
            · {all.pending} pending · {all.hold} on hold
          </p>
        </div>
        {view.earlierPending ? (
          <Chip tone="warning" className="min-h-[43px] gap-2.5 px-[18px] text-[15px] [&_svg]:size-4">
            {view.earlierPending} pending from earlier months
          </Chip>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-2">
        <Card className="p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-1">
            <nav className="flex flex-wrap gap-0.5" aria-label="Content sections">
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
                    className={pillTab(tab === t.key)}
                  >
                    {t.label} <span className="tabular-nums">{`${tt.done}/${tt.target}`}</span>
                  </button>
                );
              })}
            </nav>
            <div className="flex gap-0.5" role="group" aria-label="Whose">
              {[
                [true, isWriter ? 'My blogs' : 'Mine'],
                [false, 'Everyone'],
              ].map(([v, label]) => (
                <button key={String(v)} type="button" aria-pressed={mine === v} onClick={() => setMine(v as boolean)} className={pillTab(mine === v)}>
                  {label as string}
                </button>
              ))}
            </div>
          </div>

          <div className={cn('mt-[18px] grid grid-cols-2 gap-2', tab !== 'pages' && 'sm:grid-cols-3 lg:grid-cols-5')}>
            {stages.map((s) => {
              const n = stageCount(s.key);
              const done = s.key === 'done';
              const waiting = s.key === 'approval' && waitLong > 0;
              return (
                <button
                  key={s.key}
                  type="button"
                  aria-pressed={stage === s.key}
                  onClick={() => setStage(stage === s.key ? '' : s.key)}
                  className={cn(
                    'flex min-h-[190px] min-w-0 flex-col items-start rounded-xl px-[18px] pt-[18px] pb-5 text-left outline-offset-[-3px] lg:min-h-[228px]',
                    done && tab !== 'pages' && 'max-sm:col-span-2',
                    done ? 'bg-night text-white' : 'bg-surface hover:bg-surface-alt',
                    stage === s.key && (done ? 'outline-3 outline-leaf' : 'outline-3 outline-primary'),
                  )}
                >
                  <span className="text-[16px] font-semibold tracking-[-0.02em]">{s.label}</span>
                  <BigNumber value={n} height={41} className="mt-5" />
                  <Ticks className={cn('mt-auto w-full', !(done || waiting) && 'mb-2.5')} height={46} spread={n > 14} groups={[{ count: n, className: done ? 'bg-leaf' : waiting ? 'bg-warning' : 'bg-primary' }]} />
                  {done ? <span className="mt-2.5 text-[15px] text-white/80">of {tabTally.target}</span> : null}
                  {waiting ? (
                    <span className="mt-2.5 text-[15px] font-medium text-warning-ink">
                      {waitLong} over {CONTENT_WAIT_DAYS} days
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </Card>

        {hasCarry ? (
          <Card className="p-0">
            <header className="flex flex-wrap items-center gap-x-2.5 gap-y-2 px-5 py-3.5">
              <h3 className="text-[17px] font-semibold tracking-[-0.03em]">Still pending from {shortMonth(prev)}</h3>
              <Chip tone="warning">{carry.length} to finish</Chip>
              <p className="min-w-[200px] flex-1 text-[14.5px] leading-[1.4] text-muted">Finish these first. Ticking them updates {shortMonth(prev)}&apos;s tracker.</p>
              {filters}
            </header>
            {carryShown.map((rows) => (
              <ClientCard key={rows[0]!.id} rows={rows} today={today} onEdit={setEditing} />
            ))}
            {carry.length === 0 ? <p className="border-t border-border px-5 py-5 text-[15px] text-muted">Nothing here matches.</p> : null}
            {carryGroups.length > CARRY_SHOWN && !q.trim() ? (
              <div className="flex justify-center border-t border-border py-1.5">
                <Button variant="ghost" onClick={() => setAllCarry(!allCarry)}>
                  <Icon name="chevron" size={15} className={allCarry ? '-rotate-90' : 'rotate-90'} />
                  {allCarry ? 'Show fewer' : `Show ${carryGroups.length - CARRY_SHOWN} more`}
                </Button>
              </div>
            ) : null}
          </Card>
        ) : null}

        {sections.map((section, i) => {
          const rows = filtered(tabRows.filter((r) => r.section === section));
          const t = tally(tabRows.filter((r) => r.section === section));
          return (
            <Card key={section} className="p-0">
              <header className="flex flex-wrap items-center gap-x-2.5 gap-y-2 px-5 py-3.5">
                <h3 className="text-[17px] font-semibold tracking-[-0.03em]">{CONTENT_SECTION_LABELS[section]}</h3>
                <p className="min-w-[180px] flex-1 text-[14.5px] text-muted">
                  {t.done} of {t.target} done · {t.pending} pending
                </p>
                {i === 0 && !hasCarry ? filters : null}
                <Button variant="outline" className="min-h-10 px-3.5" aria-label={`Add to ${CONTENT_SECTION_LABELS[section]}`} onClick={() => setAdding(section)}>
                  <Icon name="plus" size={15} /> Add
                </Button>
              </header>
              {rows.length ? (
                groupByClient(rows).map((g) => <ClientCard key={g[0]!.id} rows={g} today={today} onEdit={setEditing} />)
              ) : (
                <EmptyState className="border-t border-border" title="Nothing here" hint={mine ? 'Switch to Everyone to see the whole team.' : 'Add a client to this section.'} />
              )}
            </Card>
          );
        })}
      </div>

      {adding ? <ContentForm view={view} section={adding} askedBy={askedByDefault} open onOpenChange={(o) => !o && setAdding(null)} /> : null}
      {editing ? <ContentForm view={view} section={editing.section} item={editing} open onOpenChange={(o) => !o && setEditing(null)} /> : null}
    </div>
  );
}
