'use client';
// Add or change a Content Tracker row (PRD 1.5), with the same fields as Loop's form.
import {
  CONTENT_KIND_LABELS,
  CONTENT_KINDS,
  CONTENT_SECTION_LABELS,
  CONTENT_SECTIONS,
  type ContentItemView,
  type ContentKind,
  type ContentMonthView,
  type ContentSection,
} from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FieldLabel, Input, NativeSelect, SearchSelect, Textarea, useConfirm } from '@opshub/ui';
import { useState, type ReactNode } from 'react';
import { send, useAction } from '@/lib/client';
import { monthName } from './content-parts';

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

export function ContentForm({
  view,
  section: defaultSection,
  item,
  askedBy,
  open,
  onOpenChange,
}: {
  view: ContentMonthView;
  section: ContentSection;
  item?: ContentItemView;
  /** Who is asking, filled in for the SEO teams. */
  askedBy?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [clientId, setClientId] = useState(item?.clientId ?? '');
  const [section, setSection] = useState<ContentSection>(item?.section ?? defaultSection);
  const [kind, setKind] = useState<ContentKind>(item?.kind ?? (defaultSection === 'PAGES' ? 'WEB_PAGES' : 'BLOG'));
  const [qty, setQty] = useState(String(item?.qty ?? 1));
  const [done, setDone] = useState(String(item?.done ?? 0));
  const [writerId, setWriterId] = useState(item?.writerId ?? '');
  const [askedById, setAskedById] = useState(item?.askedById ?? askedBy ?? '');
  const [words, setWords] = useState(item?.words ?? '');
  const [dueDate, setDueDate] = useState(item?.dueDate ?? '');
  const [link, setLink] = useState(item?.link ?? '');
  const [note, setNote] = useState(item?.note ?? '');
  const [hold, setHold] = useState(item?.hold ?? false);
  const { run, busy, error } = useAction();
  const [confirm, confirmDialog] = useConfirm();

  // A row's client may have stopped since; keep it in the list so the row can still be changed.
  const clients = view.clients.some((c) => c.id === item?.clientId) || !item ? view.clients : [{ id: item.clientId, name: item.clientName }, ...view.clients];
  const blogRow = item?.kind === 'BLOG';

  const save = async () => {
    const fields = {
      section,
      kind,
      writerId: writerId || null,
      askedById: askedById || null,
      words: words.trim() || null,
      dueDate: dueDate || null,
      link: link.trim() || null,
      note: note.trim() || null,
      hold,
    };
    const ok = item
      ? await run(() => send('PATCH', `/content/${item.id}`, { ...fields, clientId, ...(blogRow ? {} : { qty: Number(qty), done: Math.min(Number(done), Number(qty)) }) }))
      : await run(() => send('POST', '/content', { ...fields, month: view.month, clientId, qty: Number(qty) }));
    if (ok) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item ? `Change ${item.clientName}` : `Add to ${monthName(view.month)}`}</DialogTitle>
          <DialogDescription>
            {item ? 'Change who writes it, the due date or the comments.' : 'More than one blog adds one row per blog, so each can be ticked on its own. Pages stay as one row.'}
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
            <SearchSelect
              aria-label="Client"
              options={clients.map((c) => ({ value: c.id, label: c.name }))}
              value={clientId}
              onChange={setClientId}
              placeholder="Choose…"
            />
          </Row>
          <Row label="Section">
            <NativeSelect aria-label="Section" value={section} onChange={(e) => setSection(e.target.value as ContentSection)}>
              {CONTENT_SECTIONS.map((s) => (
                <option key={s} value={s}>
                  {CONTENT_SECTION_LABELS[s]}
                </option>
              ))}
            </NativeSelect>
          </Row>
          <Row label="What">
            <NativeSelect aria-label="What" value={kind} disabled={blogRow} onChange={(e) => setKind(e.target.value as ContentKind)}>
              {CONTENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {CONTENT_KIND_LABELS[k]}
                </option>
              ))}
            </NativeSelect>
          </Row>
          <Row label="How many">
            <Input aria-label="How many" type="number" min={1} max={200} value={blogRow ? '1' : qty} disabled={blogRow} onChange={(e) => setQty(e.target.value)} />
          </Row>
          {item && !blogRow ? (
            <Row label="Pages done">
              <Input aria-label="Pages done" type="number" min={0} max={Number(qty) || 0} value={done} onChange={(e) => setDone(e.target.value)} />
            </Row>
          ) : null}
          <Row label="Writer">
            <NativeSelect aria-label="Writer" value={writerId} onChange={(e) => setWriterId(e.target.value)}>
              <option value="">No one yet</option>
              {view.writers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </NativeSelect>
          </Row>
          <Row label="Asked by" optional>
            <SearchSelect
              aria-label="Asked by"
              options={[{ value: '', label: 'No one' }, ...view.askers.map((a) => ({ value: a.id, label: a.name }))]}
              value={askedById}
              onChange={setAskedById}
              placeholder="No one"
            />
          </Row>
          <Row label="Words" optional>
            <Input aria-label="Words" value={words} onChange={(e) => setWords(e.target.value)} placeholder="e.g. 2000 or 1000-1500" />
          </Row>
          <Row label="Due date" optional>
            <Input aria-label="Due date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Row>
          <div className="sm:col-span-2">
            <Row label="Link to the doc" optional>
              <Input aria-label="Link to the doc" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://docs.google.com/…" />
            </Row>
          </div>
          <div className="sm:col-span-2">
            <Row label="Comments" optional>
              <Textarea aria-label="Comments" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Sent to client 24/11" />
            </Row>
          </div>
          <label className="flex items-center gap-2 text-[14px] sm:col-span-2">
            <input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} />
            On hold (not counted in this month&apos;s target)
          </label>
          {error ? (
            <p className="text-[13px] text-error sm:col-span-2" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter className="sm:col-span-2 sm:justify-between">
            {item ? (
              <Button
                type="button"
                variant="danger"
                disabled={busy}
                onClick={async () => {
                  const yes = await confirm({ title: `Remove this ${CONTENT_KIND_LABELS[item.kind].toLowerCase()} row?`, description: `${item.clientName}, ${monthName(item.month)}.`, confirmLabel: 'Remove', destructive: true });
                  if (yes && (await run(() => send('DELETE', `/content/${item.id}`)))) onOpenChange(false);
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
              <Button type="submit" disabled={busy || !clientId || Number(qty) < 1}>
                {item ? 'Save' : 'Add'}
              </Button>
            </div>
          </DialogFooter>
        </form>
        {confirmDialog}
      </DialogContent>
    </Dialog>
  );
}
