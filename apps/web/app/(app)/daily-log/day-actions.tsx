'use client';
// Small actions on the Daily Log: remove an entry, mark an empty day as leave or half day, undo it.
import { Button } from '@opshub/ui';
import { send, useAction } from '@/lib/client';

export function DeleteEntry({ id, title }: { id: string; title: string }) {
  const { run, busy, error } = useAction();
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={busy}
        aria-label={`Remove "${title}"`}
        onClick={() => {
          if (window.confirm(`Remove "${title}" from your log?`)) void run(() => send('DELETE', `/worklog/${id}`));
        }}
      >
        Remove
      </Button>
      {error ? <span className="text-[13px] text-error">{error}</span> : null}
    </span>
  );
}

export function LeaveButtons({ date, label, state, canMark, canUndo }: { date: string; label: string; state: string; canMark: boolean; canUndo: boolean }) {
  const { run, busy, error } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canMark && state === 'missing' ? (
        <>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => run(() => send('POST', '/me/mis/leave', { date }))}>
            Mark {label} as leave
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => run(() => send('POST', '/me/mis/leave', { date, half: true }))}>
            Half day
          </Button>
        </>
      ) : null}
      {canMark && state === 'short' ? (
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => run(() => send('POST', '/me/mis/leave', { date, half: true }))}>
          Mark as half day
        </Button>
      ) : null}
      {canUndo ? (
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => run(() => send('DELETE', `/me/mis/leave/${date}`))}>
          Undo leave
        </Button>
      ) : null}
      {error ? <span className="text-[13px] text-error">{error}</span> : null}
    </div>
  );
}
