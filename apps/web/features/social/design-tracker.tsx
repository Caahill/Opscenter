'use client';
// Design Tracker (asked for by Vedika on 23 Dec 2026): the designer's board over the same posts as the
// Social Media Tracker, plus design work that is not a post. The reviewer sends content, the designer
// sends the design back, the client's changes come back through the reviewer, and each handover alerts
// the other person.
import { DESIGN_COLUMNS, designColumn, type DesignColumn, type SocialMonthView, type SocialPostView } from '@opshub/shared';
import { Button, Card, Chip, EmptyState, NativeSelect } from '@opshub/ui';
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { monthName } from '@/features/content/content-parts';
import { MonthNav } from '@/features/content/month-nav';
import { SocialForm } from './social-form';
import { BackDialog, PostCard, ReminderDialog } from './social-tracker';

export function DesignTracker({ view, meId, today }: { view: SocialMonthView; meId: string; today: string }) {
  const designers = view.people.filter((u) => view.posts.some((p) => p.designerId === u.id));
  const [designerId, setDesignerId] = useState(designers.some((u) => u.id === meId) ? meId : '');
  const [clientId, setClientId] = useState('');
  const [editing, setEditing] = useState<SocialPostView | null>(null);
  const [asking, setAsking] = useState(false);
  const [backOf, setBackOf] = useState<SocialPostView | null>(null);
  const [reminders, setReminders] = useState(false);

  const posts = view.posts.filter(
    (p) =>
      (!designerId || p.designerId === designerId) &&
      (!clientId || p.clientId === clientId) &&
      // Done work only for the month shown; earlier months' open work stays on the board.
      (p.step !== 'POSTED' || p.month === view.month) &&
      designColumn(p) !== null,
  );
  const byColumn = (c: DesignColumn) => posts.filter((p) => designColumn(p) === c);
  const fresh = byColumn('NEW').length;
  const changes = byColumn('CHANGES').length;
  const clients = view.clients.filter((c) => view.posts.some((p) => p.clientId === c.id));
  const mine = designerId === meId;
  // "Sent to Steeve" when every card here has the same reviewer, else "Sent to reviewer".
  const reviewers = [...new Set(posts.map((p) => p.reviewerId).filter((id): id is string => !!id))];
  const reviewerFirst = reviewers.length === 1 ? view.people.find((u) => u.id === reviewers[0])?.name.split(' ')[0] : undefined;
  const columnLabel = (key: DesignColumn, label: string) => (key === 'SENT' && reviewerFirst ? `Sent to ${reviewerFirst}` : label);

  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <MonthNav path="/design" month={view.month} />
        <div className="flex flex-wrap gap-1" data-testid="design-counts">
          {fresh ? <Chip tone="accent">{fresh} new</Chip> : null}
          {changes ? <Chip tone="danger">{changes} with changes</Chip> : null}
        </div>
        <Button className="ml-auto" variant="outline" size="default" onClick={() => setReminders(true)}>
          My reminders
        </Button>
        <Button onClick={() => setAsking(true)}>
          <Icon name="plus" size={16} /> Ask for a design
        </Button>
      </div>

      <Card className="flex flex-wrap items-center gap-2 px-[18px] py-[18px]">
        <div className="w-56">
          <NativeSelect aria-label="Designer" value={designerId} onChange={(e) => setDesignerId(e.target.value)}>
            <option value="">All designers</option>
            {designers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.id === meId ? `${u.name} (me)` : u.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="w-56">
          <NativeSelect aria-label="Client" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">All clients</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      </Card>

      {posts.length === 0 ? (
        <Card>
        <EmptyState
          title={mine ? 'Nothing for you to design yet' : `No design work in ${monthName(view.month)} yet`}
          hint="Posts show here once the content is approved and sent to you. New content and changes come with an alert."
          action={<Button onClick={() => setAsking(true)}>Ask for a design</Button>}
        />
        </Card>
      ) : (
        <div className="flex gap-2 relative overflow-x-auto pb-4">
          {DESIGN_COLUMNS.map((col) => {
            const here = byColumn(col.key);
            const label = columnLabel(col.key, col.label);
            return (
              <section
                key={col.key}
                aria-label={label}
                data-testid="design-column"
                className="flex w-[272px] shrink-0 flex-col rounded-section bg-card p-2.5"
              >
                <header className="mt-1.5 mb-3 flex items-center justify-between px-2.5">
                  <h2 className="text-[16px] font-semibold tracking-[-0.02em]">{label}</h2>
                  <span className="text-[15px] text-muted tabular-nums">{here.length}</span>
                </header>
                <div className="flex flex-col gap-2">
                  {here.map((p) => (
                    <PostCard key={p.id} p={p} month={view.month} today={today} meId={meId} moves={col.key !== 'SENT'} onEdit={() => setEditing(p)} onBack={() => setBackOf(p)} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {asking ? <SocialForm view={view} request meId={meId} open onOpenChange={setAsking} /> : null}
      {editing ? <SocialForm key={editing.id} view={view} post={editing} open onOpenChange={(o) => (o ? null : setEditing(null))} /> : null}
      <BackDialog key={backOf?.id ?? 'none'} post={backOf} onClose={() => setBackOf(null)} />
      <ReminderDialog open={reminders} onClose={() => setReminders(false)} />
    </div>
  );
}
