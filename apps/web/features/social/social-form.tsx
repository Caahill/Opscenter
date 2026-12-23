'use client';
// Add or change a Social Media Tracker post (PRD 1.5), or a design request that is not a post
// (Design Tracker, 23 Dec 2026): that one starts at Design and needs a due date.
import { DESIGN_REQUEST_KINDS, SOCIAL_KIND_LABELS, SOCIAL_POST_KINDS, socialWindow, type SocialKind, type SocialMonthView, type SocialPostView } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FieldLabel, Input, NativeSelect, SearchSelect, Textarea, useConfirm } from '@opshub/ui';
import { useState, type ReactNode } from 'react';
import { send, useAction } from '@/lib/client';
import { dayMonth, monthName } from '@/features/content/content-parts';

function Row({ label, optional, children }: { label: string; optional?: boolean; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <FieldLabel>
        {label} {optional ? <span className="font-normal text-muted">(optional)</span> : null}
      </FieldLabel>
      {children}
    </div>
  );
}

export function SocialForm({
  view,
  post,
  open,
  onOpenChange,
  request = false,
  meId,
}: {
  view: SocialMonthView;
  post?: SocialPostView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Adding a design request rather than a post. */
  request?: boolean;
  meId?: string;
}) {
  const isRequest = post ? post.designRequest : request;
  const kinds = isRequest ? DESIGN_REQUEST_KINDS : SOCIAL_POST_KINDS;
  const [clientId, setClientId] = useState(post?.clientId ?? '');
  const [title, setTitle] = useState(post?.title ?? '');
  const [kind, setKind] = useState<SocialKind>(post?.kind ?? kinds[0] ?? 'STATIC');
  const [designerId, setDesignerId] = useState(post?.designerId ?? '');
  // A design request comes back to whoever asked for it.
  const [reviewerId, setReviewerId] = useState(post?.reviewerId ?? (request && meId ? meId : ''));
  const [dueDate, setDueDate] = useState(post?.dueDate ?? '');
  const [postOn, setPostOn] = useState(post?.postOn ?? '');
  const [link, setLink] = useState(post?.link ?? '');
  const [note, setNote] = useState(post?.note ?? '');
  const [clientRequest, setClientRequest] = useState(post?.clientRequest ?? '');
  const { run, busy, error } = useAction();
  const [confirm, confirmDialog] = useConfirm();

  const clients = !post || view.clients.some((c) => c.id === post.clientId) ? view.clients : [{ id: post.clientId, name: post.clientName }, ...view.clients];
  const people = [{ value: '', label: 'No one yet' }, ...view.people.map((p) => ({ value: p.id, label: p.name }))];

  const save = async () => {
    const fields = {
      clientId,
      title: title.trim(),
      kind,
      designerId: designerId || null,
      reviewerId: reviewerId || null,
      dueDate: dueDate || null,
      postOn: postOn || null,
      link: link.trim() || null,
      note: note.trim() || null,
      clientRequest: clientRequest.trim() || null,
    };
    const ok = post
      ? await run(() => send('PATCH', `/social/${post.id}`, fields))
      : await run(() => send('POST', '/social', { ...fields, month: view.month, ...(isRequest ? { designRequest: true } : {}) }));
    if (ok) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{post ? (isRequest ? 'Change design request' : 'Change post') : isRequest ? 'Ask for a design' : `Add a post to ${monthName(view.month)}`}</DialogTitle>
          <DialogDescription>
            {post
              ? 'Change who makes it, who checks it, the dates or the comments.'
              : isRequest
                ? 'For design work that is not a social post, like an ad creative or a banner. It goes straight to the designer.'
                : 'It starts at Content plan.'}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Row label="Client">
            <SearchSelect aria-label="Client" options={clients.map((c) => ({ value: c.id, label: c.name }))} value={clientId} onChange={setClientId} placeholder="Choose…" />
          </Row>
          <Row label="Type">
            <NativeSelect aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value as SocialKind)}>
              {(kinds.includes(kind) ? kinds : [kind, ...kinds]).map((k) => (
                <option key={k} value={k}>
                  {SOCIAL_KIND_LABELS[k]}
                </option>
              ))}
            </NativeSelect>
          </Row>
          <div className="sm:col-span-2">
            <Row label={isRequest ? 'What to design' : 'Post'}>
              <Input
                aria-label={isRequest ? 'What to design' : 'Post'}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isRequest ? 'e.g. Google Ads banner set, 3 sizes' : 'e.g. Diwali offer reel'}
              />
            </Row>
          </div>
          <Row label="Designer" optional>
            <SearchSelect aria-label="Designer" options={people} value={designerId} onChange={setDesignerId} placeholder="No one yet" />
          </Row>
          <Row label="Reviewer" optional>
            <SearchSelect aria-label="Reviewer" options={people} value={reviewerId} onChange={setReviewerId} placeholder="No one yet" />
          </Row>
          {isRequest ? (
            <Row label="Due date">
              <Input aria-label="Due date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Row>
          ) : (
            <>
              <Row label={`Due date (blank: ${dayMonth(socialWindow(post?.month ?? view.month).deadline)})`} optional>
                <Input aria-label="Due date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </Row>
              <Row label="Post on" optional>
                <Input aria-label="Post on" type="date" value={postOn} onChange={(e) => setPostOn(e.target.value)} />
              </Row>
            </>
          )}
          <div className="sm:col-span-2">
            <Row label="Link to the creative" optional>
              <Input aria-label="Link to the creative" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://drive.google.com/…" />
            </Row>
          </div>
          <div className="sm:col-span-2">
            <Row label={isRequest ? 'Brief' : 'Comments'} optional>
              <Textarea aria-label={isRequest ? 'Brief' : 'Comments'} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </Row>
          </div>
          <div className="sm:col-span-2">
            <Row label="Client request" optional>
              <Textarea
                aria-label="Client request"
                rows={2}
                value={clientRequest}
                onChange={(e) => setClientRequest(e.target.value)}
                placeholder="What the client asked for on WhatsApp: a topic, a date, a change. The designer, reviewer and Team Leader are told."
              />
            </Row>
          </div>
          {error ? (
            <p className="text-[13px] text-error sm:col-span-2" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter className="sm:col-span-2 sm:justify-between">
            {post ? (
              <Button
                type="button"
                variant="danger"
                disabled={busy}
                onClick={async () => {
                  const yes = await confirm({ title: 'Remove this post?', description: `${post.clientName}: ${post.title}.`, confirmLabel: 'Remove', destructive: true });
                  if (yes && (await run(() => send('DELETE', `/social/${post.id}`)))) onOpenChange(false);
                }}
              >
                Remove
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="tertiary" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !clientId || !title.trim() || (isRequest && !dueDate)}>
                {post ? 'Save' : 'Add'}
              </Button>
            </div>
          </DialogFooter>
        </form>
        {confirmDialog}
      </DialogContent>
    </Dialog>
  );
}
