'use client';
// Social Media Tracker (PRD 1.5): every post moves through the Social Media team's flow. "All posts"
// shows every step; "Design and review" is the designer's and reviewer's queue; "Monthly reports"
// ticks each client's report when it goes out.
import {
  SOCIAL_CLIENT_STEPS,
  SOCIAL_KIND_LABELS,
  SOCIAL_MOVES,
  SOCIAL_STEP_LABELS,
  SOCIAL_STEPS,
  SOCIAL_REMIND_DAYS,
  socialFlags,
  socialSentBack,
  socialWindow,
  type SocialMonthView,
  type SocialReminderView,
  type SocialPostView,
  type SocialStep,
} from '@opshub/shared';
import { Button, Chip, cn, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, EmptyState, NativeSelect, Textarea } from '@opshub/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { dayMonth, monthName, shiftMonth } from '@/features/content/content-parts';
import { send, upload, useAction } from '@/lib/client';
import { SocialForm } from './social-form';

type Tab = 'all' | 'work' | 'reports';
const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'all', label: 'All posts' },
  { key: 'work', label: 'Design and review' },
  { key: 'reports', label: 'Monthly reports' },
];
const WORK_STEPS: SocialStep[] = ['DESIGN', 'INTERNAL_REVIEW'];

/**
 * Button labels for a post: the reviewer sends changes straight to the designer by name, and design
 * work that is not a post is sent forward rather than scheduled (Design Tracker, 23 Dec 2026).
 */
export function moveLabels(p: SocialPostView) {
  const rule = SOCIAL_MOVES[p.step];
  let next = rule.nextLabel;
  let back = rule.backLabel;
  if (p.step === 'INTERNAL_REVIEW' && p.designerName) back = `Send to ${p.designerName.split(' ')[0]} with changes`;
  if (p.step === 'DESIGN' && p.reviewerName) next = `Send to ${p.reviewerName.split(' ')[0]}`;
  if (p.designRequest && p.step === 'APPROVED') next = 'Sent forward';
  return { next, back };
}

export function BackDialog({ post, onClose }: { post: SocialPostView | null; onClose: () => void }) {
  // Sending the client's changes on to the designer starts from what the client asked.
  const [note, setNote] = useState(() => (post?.step === 'INTERNAL_REVIEW' ? (socialSentBack(post)?.note ?? '') : ''));
  const { run, busy, error } = useAction();
  const rule = post ? SOCIAL_MOVES[post.step] : null;
  return (
    <Dialog open={post !== null} onOpenChange={(o) => (o ? null : onClose())}>
      {post && rule?.back ? (
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{moveLabels(post).back}</DialogTitle>
            <DialogDescription>
              {post.title} goes back to {SOCIAL_STEP_LABELS[rule.back]}. Say what needs to change.
            </DialogDescription>
          </DialogHeader>
          <Textarea aria-label="What to change" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          {error ? (
            <p className="text-[13px] text-error" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="tertiary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={busy || !note.trim()}
              onClick={async () => {
                if (await run(() => send('POST', `/social/${post.id}/move`, { to: rule.back, note: note.trim() }))) onClose();
              }}
            >
              {post.step === 'INTERNAL_REVIEW' && post.designerName ? `Send to ${post.designerName.split(' ')[0]}` : 'Send back'}
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

const fileSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** Files shared on the post between the designer and the reviewer (23 Dec 2026). */
function PostFiles({ p, meId }: { p: SocialPostView; meId: string }) {
  const { run, busy, error } = useAction();
  return (
    <div className="grid gap-1" data-testid="social-files">
      {p.files.map((f) => (
        <div key={f.id} className="flex items-center gap-1 text-[13px]">
          <Icon name="paperclip" size={13} />
          <a href={`/api/v1/social/files/${f.id}`} className="min-w-0 flex-1 truncate text-link" title={`${f.fileName} · ${fileSize(f.size)}${f.uploadedByName ? ` · ${f.uploadedByName}` : ''}`}>
            {f.fileName}
          </a>
          <span className="shrink-0 text-[11px] text-muted">{f.uploadedByName?.split(' ')[0] ?? ''}</span>
          {f.uploadedById === meId ? (
            <button
              type="button"
              aria-label={`Remove ${f.fileName}`}
              disabled={busy}
              className="rounded px-1 text-muted hover:text-error"
              onClick={() => run(() => send('DELETE', `/social/files/${f.id}`))}
            >
              ×
            </button>
          ) : null}
        </div>
      ))}
      <label className="inline-flex cursor-pointer items-center gap-1 justify-self-start text-[12px] text-muted hover:text-body">
        <Icon name="paperclip" size={13} />
        {busy ? 'Uploading...' : 'Add file'}
        <input
          type="file"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void run(() => upload(`/social/${p.id}/files`, file));
          }}
        />
      </label>
      {error ? (
        <p className="text-[12px] text-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** moves false: no move buttons (the designer's Sent column: the reviewer moves it from there). */
export function PostCard({
  p,
  month,
  today,
  meId,
  moves = true,
  onEdit,
  onBack,
}: {
  p: SocialPostView;
  month: string;
  today: string;
  meId: string;
  moves?: boolean;
  onEdit: () => void;
  onBack: () => void;
}) {
  const { run, busy, error } = useAction();
  const rule = SOCIAL_MOVES[p.step];
  const labels = moveLabels(p);
  const back = socialSentBack(p);
  const f = socialFlags(p, today);
  const late = f.late;
  const [showHistory, setShowHistory] = useState(false);
  return (
    <article data-testid="social-card" className="grid gap-1.5 rounded-lg border border-border bg-canvas p-3 shadow-card">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-muted">{p.clientName}</p>
          <p className="break-words font-semibold leading-tight">{p.title}</p>
        </div>
        <button type="button" onClick={onEdit} aria-label={`Change ${p.title}`} className="rounded p-1 text-muted hover:text-body">
          <Icon name="pencil" size={15} />
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        <Chip tone="muted">{SOCIAL_KIND_LABELS[p.kind]}</Chip>
        {p.designRequest ? <Chip tone="accent">Design request</Chip> : null}
        {p.month < month ? <Chip tone="warning">From {monthName(p.month)}</Chip> : null}
        {SOCIAL_CLIENT_STEPS.includes(p.step) ? <Chip tone="warning">Waiting on client</Chip> : null}
        {f.scheduleToday ? <Chip tone={f.scheduleLate ? 'danger' : 'accent'}>{f.scheduleLate ? 'Not scheduled yet: late' : 'Schedule today'}</Chip> : f.late ? <Chip tone="danger">Late</Chip> : null}
        {p.clientRequest ? <Chip tone="accent">Client request</Chip> : null}
      </div>
      <p className="text-[13px] text-muted">
        {p.designerName ? `Design: ${p.designerName}` : 'No designer'}
        {' · '}
        {p.reviewerName ? `Review: ${p.reviewerName}` : 'No reviewer'}
      </p>
      {p.step !== 'POSTED' || p.postOn ? (
        <p className={cn('text-[13px]', late ? 'text-error' : 'text-muted')}>
          {p.step !== 'POSTED' ? `Due ${dayMonth(f.finish)}` : ''}
          {p.step !== 'POSTED' && p.postOn ? ' · ' : ''}
          {p.postOn ? `Post on ${dayMonth(p.postOn)}` : ''}
        </p>
      ) : null}
      {p.clientRequest ? (
        <p className="rounded-md bg-surface-alt px-2 py-1 text-[13px]">
          Client asked{p.clientRequestAt ? ` on ${dayMonth(p.clientRequestAt.slice(0, 10))}` : ''}: {p.clientRequest}
        </p>
      ) : null}
      {back ? (
        <p className="rounded-md bg-[#fef2f2] px-2 py-1 text-[13px] text-[#b91c1c]">
          {back.from === 'CREATIVE_APPROVAL'
            ? `Client asked${back.byName ? ` (logged by ${back.byName})` : ''}`
            : `${back.from === 'INTERNAL_REVIEW' ? 'Changes from' : 'Sent back by'} ${back.byName ?? 'the team'}`}
          : {back.note}
        </p>
      ) : null}
      {p.link ? (
        <a href={p.link} target="_blank" rel="noreferrer" className="truncate text-[13px] text-link">
          Open the creative
        </a>
      ) : null}
      {p.note ? <p className="whitespace-pre-line text-[13px]">{p.note}</p> : null}
      {!moves ? (
        <p className="text-[12px] text-muted" data-testid="social-now">
          Now: {p.step === 'INTERNAL_REVIEW' ? `with ${p.reviewerName?.split(' ')[0] ?? 'the reviewer'}` : p.step === 'CREATIVE_APPROVAL' ? 'with the client' : p.step === 'APPROVED' ? 'approved by the client' : 'done'}
        </p>
      ) : null}
      <PostFiles p={p} meId={meId} />
      <div className="mt-1 flex flex-wrap gap-1.5">
        {moves && rule.next ? (
          <Button size="sm" disabled={busy} onClick={() => run(() => send('POST', `/social/${p.id}/move`, { to: rule.next }))}>
            {labels.next}
          </Button>
        ) : null}
        {moves && rule.back ? (
          <Button size="sm" variant="tertiary" disabled={busy} onClick={onBack}>
            {labels.back}
          </Button>
        ) : null}
      </div>
      {p.history.length ? (
        <button type="button" className="justify-self-start text-[12px] text-muted hover:text-body" onClick={() => setShowHistory((s) => !s)}>
          {showHistory ? 'Hide history' : `History (${p.history.length})`}
        </button>
      ) : null}
      {showHistory ? (
        <ol className="grid gap-1 border-l border-border pl-2 text-[12px] text-muted">
          {p.history.map((h, i) => (
            <li key={i}>
              {dayMonth(h.at.slice(0, 10))} {h.byName ?? ''}: {SOCIAL_STEP_LABELS[h.from]} to {SOCIAL_STEP_LABELS[h.to]}
              {h.note ? ` (${h.note})` : ''}
            </li>
          ))}
        </ol>
      ) : null}
      {error ? (
        <p className="text-[12px] text-error" role="alert">
          {error}
        </p>
      ) : null}
    </article>
  );
}

function Columns({ steps, posts, month, today, meId, onEdit, onBack }: { steps: SocialStep[]; posts: SocialPostView[]; month: string; today: string; meId: string; onEdit: (p: SocialPostView) => void; onBack: (p: SocialPostView) => void }) {
  return (
    <div className="flex gap-3 overflow-x-auto pb-4">
      {steps.map((step) => {
        const here = posts.filter((p) => p.step === step);
        return (
          <section key={step} aria-label={SOCIAL_STEP_LABELS[step]} data-testid="social-column" className="flex w-64 shrink-0 flex-col rounded-xl border border-border bg-surface-alt p-2">
            <header className="mb-2 flex items-center justify-between px-1">
              <h2 className="text-[14px] font-semibold">{SOCIAL_STEP_LABELS[step]}</h2>
              <span className="font-mono text-[12px] text-muted">{here.length}</span>
            </header>
            <div className="flex flex-col gap-2">
              {here.map((p) => (
                <PostCard key={p.id} p={p} month={month} today={today} meId={meId} onEdit={() => onEdit(p)} onBack={() => onBack(p)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Reports({ view }: { view: SocialMonthView }) {
  const { run, busy, error } = useAction();
  const own = view.posts.filter((p) => p.month === view.month && !p.designRequest);
  const ids = [...new Set([...own.map((p) => p.clientId), ...view.reports.map((r) => r.clientId)])];
  const name = (id: string) => view.clients.find((c) => c.id === id)?.name ?? own.find((p) => p.clientId === id)?.clientName ?? '';
  if (ids.length === 0) return <EmptyState title={`No posts in ${monthName(view.month)} yet`} hint="Clients show here once they have posts this month." />;
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-canvas">
      <table className="w-full text-[14px]">
        <thead className="text-left text-[12px] text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">Client</th>
            <th className="px-3 py-2 font-medium">Posted</th>
            <th className="px-3 py-2 font-medium">Report sent</th>
          </tr>
        </thead>
        <tbody>
          {ids
            .sort((a, b) => name(a).localeCompare(name(b)))
            .map((id) => {
              const posts = own.filter((p) => p.clientId === id);
              const sent = view.reports.find((r) => r.clientId === id);
              return (
                <tr key={id} className="border-t border-border">
                  <td className="px-3 py-2">{name(id)}</td>
                  <td className="px-3 py-2 font-mono text-[13px]">
                    {posts.filter((p) => p.step === 'POSTED').length}/{posts.length}
                  </td>
                  <td className="px-3 py-2">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        aria-label={`Report sent for ${name(id)}`}
                        checked={Boolean(sent)}
                        disabled={busy}
                        onChange={(e) => run(() => send('POST', '/social/report', { clientId: id, month: view.month, sent: e.target.checked }))}
                      />
                      {sent ? (
                        <span className="text-[13px] text-muted">
                          {dayMonth(sent.sentAt.slice(0, 10))}
                          {sent.sentByName ? ` by ${sent.sentByName}` : ''}
                        </span>
                      ) : null}
                    </label>
                  </td>
                </tr>
              );
            })}
        </tbody>
      </table>
      {error ? (
        <p className="px-3 py-2 text-[13px] text-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const HOURS = Array.from({ length: 15 }, (_, i) => i + 7);
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;

/** Each person picks when their daily Social Media reminder comes, and how early posts show in it. */
export function ReminderDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { run, busy, error } = useAction();
  const [r, setR] = useState<SocialReminderView | null>(null);
  useEffect(() => {
    if (!open) return;
    fetch('/api/v1/social/reminder', { credentials: 'same-origin' })
      .then((res) => (res.ok ? (res.json() as Promise<SocialReminderView>) : null))
      .then(setR)
      .catch(() => setR({ hour: 10, days: 1 }));
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>My reminders</DialogTitle>
          <DialogDescription>Once a day you get a list of posts waiting on you, work sitting with your designer or reviewer for over a day, and client-approved posts still to schedule.</DialogDescription>
        </DialogHeader>
        {r ? (
          <div className="grid gap-3">
            <label className="grid gap-1 text-[14px]">
              When
              <NativeSelect aria-label="Reminder time" value={r.hour === null ? 'off' : String(r.hour)} onChange={(e) => setR({ ...r, hour: e.target.value === 'off' ? null : Number(e.target.value) })}>
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    Every day at {hourLabel(h)}
                  </option>
                ))}
                <option value="off">Off</option>
              </NativeSelect>
            </label>
            <label className="grid gap-1 text-[14px]">
              How early
              <NativeSelect aria-label="How early" value={String(r.days)} disabled={r.hour === null} onChange={(e) => setR({ ...r, days: Number(e.target.value) })}>
                {SOCIAL_REMIND_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d === 0 ? 'On the due date' : `${d} day${d === 1 ? '' : 's'} before the due date`}
                  </option>
                ))}
              </NativeSelect>
            </label>
          </div>
        ) : (
          <p className="text-[14px] text-muted">Loading…</p>
        )}
        {error ? <p className="text-[13px] text-error">{error}</p> : null}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !r} onClick={async () => r && (await run(() => send('PUT', '/social/reminder', r))) && onClose()}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SocialTracker({ view, meId, today }: { view: SocialMonthView; meId: string; today: string }) {
  const mineAny = view.posts.some((p) => p.designerId === meId || p.reviewerId === meId);
  const [tab, setTab] = useState<Tab>('all');
  const [clientId, setClientId] = useState('');
  const [mine, setMine] = useState(mineAny);
  const [editing, setEditing] = useState<SocialPostView | null>(null);
  const [adding, setAdding] = useState(false);
  const [backOf, setBackOf] = useState<SocialPostView | null>(null);
  const [reminders, setReminders] = useState(false);
  const win = socialWindow(view.month);
  const own = view.posts.filter((p) => p.month === view.month && !p.designRequest);
  const late = own.filter((p) => socialFlags(p, today).late).length;

  const posts = view.posts.filter(
    (p) =>
      (!clientId || p.clientId === clientId) &&
      (!mine || tab === 'all' || (p.step === 'DESIGN' ? p.designerId === meId : p.step === 'INTERNAL_REVIEW' ? p.reviewerId === meId : false)),
  );
  const prev = shiftMonth(view.month, -1);
  const next = shiftMonth(view.month, 1);
  const clients = view.clients.filter((c) => view.posts.some((p) => p.clientId === c.id));

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/social?month=${prev}`} aria-label="Previous month" className="rounded px-2 text-[18px] text-muted hover:text-body">
          ‹
        </Link>
        <h2 className="min-w-32 text-center text-[16px] font-semibold">{monthName(view.month)}</h2>
        <Link href={`/social?month=${next}`} aria-label="Next month" className="rounded px-2 text-[18px] text-muted hover:text-body">
          ›
        </Link>
        <p className={cn('text-[13px]', today > win.deadline && late ? 'text-error' : 'text-muted')} data-testid="social-window">
          Plan {dayMonth(win.start)} to {dayMonth(win.deadline)}: client-approved and scheduled by {dayMonth(win.deadline)}
          {late ? ` · ${late} late` : ''}
        </p>
        <Button className="ml-auto" variant="tertiary" onClick={() => setReminders(true)}>
          My reminders
        </Button>
        <Button onClick={() => setAdding(true)}>
          Add a post
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1" role="tablist" aria-label="Views">
          {TABS.map((t) => (
            <Button key={t.key} role="tab" aria-selected={tab === t.key} size="sm" variant={tab === t.key ? 'default' : 'outline'} className="rounded-full" onClick={() => setTab(t.key)}>
              {t.label}
            </Button>
          ))}
        </div>
        {tab !== 'reports' ? (
          <>
            <div className="w-56">
              <NativeSelect aria-label="Client" value={clientId} onChange={(e) => setClientId(e.target.value)}>
                <option value="">All clients</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({own.filter((p) => p.clientId === c.id).length} posts)
                  </option>
                ))}
              </NativeSelect>
            </div>
            {tab === 'work' ? (
              <label className="flex items-center gap-2 text-[14px]">
                <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
                Only mine
              </label>
            ) : null}
          </>
        ) : null}
      </div>

      {tab === 'reports' ? (
        <Reports view={view} />
      ) : view.posts.length === 0 ? (
        <EmptyState title={`No posts in ${monthName(view.month)} yet`} hint="Add a post to start its content plan." action={<Button onClick={() => setAdding(true)}>Add a post</Button>} />
      ) : (
        <Columns
          steps={tab === 'work' ? WORK_STEPS : SOCIAL_STEPS.map((s) => s.key)}
          posts={posts}
          month={view.month}
          today={today}
          meId={meId}
          onEdit={setEditing}
          onBack={setBackOf}
        />
      )}

      {adding ? <SocialForm view={view} open onOpenChange={setAdding} /> : null}
      {editing ? <SocialForm key={editing.id} view={view} post={editing} open onOpenChange={(o) => (o ? null : setEditing(null))} /> : null}
      <BackDialog key={backOf?.id ?? 'none'} post={backOf} onClose={() => setBackOf(null)} />
      <ReminderDialog open={reminders} onClose={() => setReminders(false)} />
    </div>
  );
}
