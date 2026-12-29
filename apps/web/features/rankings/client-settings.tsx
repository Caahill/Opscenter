'use client';
// Edit a client's ranking settings (PRD 6.4 Client management): tracking, the email template and the
// contacts new report drafts start with (by label; the API keeps ids only), and notes.
import type { RankingClientView, RankingReportType, ReportVariant } from '@opshub/shared';
import { Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NativeSelect, Textarea } from '@opshub/ui';
import { useState } from 'react';
import { send, useAction } from '@/lib/client';
import { teamLabel } from './parts';

export function EditRankingClient({ row }: { row: RankingClientView }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(row.active);
  const [variant, setVariant] = useState<ReportVariant>(row.variant);
  const [to, setTo] = useState(row.contactIds);
  const [cc, setCc] = useState(row.ccContactIds);
  const [notes, setNotes] = useState(row.notes ?? '');
  const saved: RankingReportType = !row.reportConfirmed ? 'NOT_CONFIRMED' : row.consolidated ? 'CONSOLIDATED' : 'STANDARD';
  const [type, setType] = useState<RankingReportType>(saved);
  const { run, busy, error } = useAction();

  const reset = () => {
    setActive(row.active);
    setVariant(row.variant);
    setTo(row.contactIds);
    setCc(row.ccContactIds);
    setNotes(row.notes ?? '');
    setType(saved);
  };

  const save = async () => {
    const r = await run(() => send('PUT', `/rankings/manage/${row.clientId}`, { department: row.department, active, variant, contactIds: to, ccContactIds: cc, notes: notes.trim() || undefined, consolidated: type === 'CONSOLIDATED', reportConfirmed: type !== 'NOT_CONFIRMED' }));
    if (r) setOpen(false);
  };

  const pick = (title: string, list: string[], set: (v: string[]) => void, other: string[]) => (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1 text-[13px] font-medium">{title}</legend>
      {row.recipients.length === 0 ? <p className="text-[13px] text-muted">No contacts yet. Add them on the client page.</p> : null}
      {row.recipients.map((c) => (
        <label key={c.contactId} className={`flex items-center gap-2 text-[14px] ${!c.hasEmail || other.includes(c.contactId) ? 'text-muted' : ''}`}>
          <Checkbox
            checked={list.includes(c.contactId)}
            disabled={!c.hasEmail || other.includes(c.contactId)}
            onCheckedChange={() => set(list.includes(c.contactId) ? list.filter((x) => x !== c.contactId) : [...list, c.contactId])}
            aria-label={`${title}: ${c.label}`}
          />
          {c.label}
          {!c.hasEmail ? <span className="text-[12px]">(no email)</span> : null}
        </label>
      ))}
    </fieldset>
  );

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          reset();
          setOpen(true);
        }}
      >
        Edit
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{row.clientName}</DialogTitle>
            <DialogDescription>{teamLabel(row.department)} ranking settings</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <label className="flex items-start gap-2 text-[14px]">
              <Checkbox checked={active} onCheckedChange={(v) => setActive(v === true)} aria-label="Track rankings" className="mt-0.5" />
              <span>
                Track rankings
                <span className="block text-[12px] text-muted">Paused clients are left out of &quot;All active clients&quot; in run slots.</span>
              </span>
            </label>
            <label className="grid gap-1 text-[13px] font-medium">
              Report email template
              <NativeSelect aria-label="Report email template" value={variant} onChange={(e) => setVariant(e.target.value as ReportVariant)}>
                <option value="REGULAR">Regular</option>
                <option value="GA">Google Analytics</option>
              </NativeSelect>
            </label>
            <label className="grid gap-1 text-[13px] font-medium">
              Report type
              <NativeSelect aria-label="Report type" value={type} onChange={(e) => setType(e.target.value as RankingReportType)}>
                <option value="NOT_CONFIRMED">Not confirmed</option>
                <option value="STANDARD">Standard, two dates</option>
                <option value="CONSOLIDATED">Consolidated, every past date as a column</option>
              </NativeSelect>
              {type === 'CONSOLIDATED' ? (
                <span className="text-[12px] font-normal text-muted">
                  {row.consolidatedHistory ? `Last one: ${row.consolidatedHistory.fileName}, up to ${row.consolidatedHistory.newestOn}.` : 'Upload the last one the client received on the report page.'}
                </span>
              ) : null}
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              {pick('Send to', to, setTo, cc)}
              {pick('Cc', cc, setCc, to)}
            </div>
            <label className="grid gap-1 text-[13px] font-medium">
              Notes
              <Textarea aria-label="Notes" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="For example: report goes out by the 5th" />
            </label>
            <p className="text-[12px] text-muted">New report emails for this client start with this template and these contacts.</p>
            {error ? <p className="text-[13px] text-error">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
