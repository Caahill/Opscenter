'use client';
import type { LeaveView } from '@opshub/shared';
import { Avatar, Button, Input } from '@opshub/ui';
import { useState } from 'react';
import { send, useAction } from '@/lib/client';
import { formatLeave } from '@/lib/format';

/** One leave request waiting for you, with Approve and Decline. */
export function LeaveAsk({ leave }: { leave: LeaveView }) {
  const { run, busy, error } = useAction();
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState('');
  return (
    <li className="flex gap-3 rounded-xl bg-surface px-4 py-4">
      <Avatar name={leave.userName} size={42} className="bg-avatar" />
      <div className="min-w-0 flex-1">
        <p className="text-[15.5px] leading-[1.35] font-medium">{leave.userName} asks for leave</p>
        <p className="text-[15px] leading-[1.35] text-muted">
          {formatLeave(leave.startDate, leave.endDate, leave.halfDay, leave.halfDayPart)}, {leave.days} {leave.days === 1 ? 'day' : 'days'}.
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Button disabled={busy} onClick={() => void run(() => send('POST', `/leave/${leave.id}/approve`))}>
            Approve
          </Button>
          <Button variant="outline" disabled={busy} aria-expanded={declining} onClick={() => setDeclining((v) => !v)}>
            Decline
          </Button>
        </div>
        {declining ? (
          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => send('POST', `/leave/${leave.id}/reject`, { note: note || null }));
            }}
          >
            <Input aria-label="Reason" className="min-w-40 flex-1" maxLength={300} placeholder={`Note to ${leave.userName} (optional)`} value={note} onChange={(e) => setNote(e.target.value)} />
            <Button type="submit" variant="destructive" disabled={busy}>
              Decline request
            </Button>
          </form>
        ) : null}
        {error ? <p className="mt-2 text-[13px] text-error">{error}</p> : null}
      </div>
    </li>
  );
}
