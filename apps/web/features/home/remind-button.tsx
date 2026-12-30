'use client';
import type { MisRemindView } from '@opshub/shared';
import { Button } from '@opshub/ui';
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { send, useAction } from '@/lib/client';

/** Sends the alert "Please fill your Daily Log" to one person, or to everyone behind on that day. */
export function RemindButton({ date, userId, name, count }: { date: string; userId?: string; name?: string; count?: number }) {
  const { run, busy, error } = useAction();
  const [told, setTold] = useState<number | null>(null);
  async function remind() {
    const r = await run(() => send<MisRemindView>('POST', '/mis/remind', { date, ...(userId ? { userId } : {}) }));
    if (r) setTold(r.reminded.length);
  }
  const done = told !== null;
  if (userId)
    return (
      <Button size="sm" variant="outline" className="w-full" disabled={busy || done} onClick={() => void remind()} aria-label={done ? `${name} reminded` : `Remind ${name}`} title={error ?? undefined}>
        {error ? 'Try again' : done ? 'Reminded' : 'Remind'}
      </Button>
    );
  return (
    <span className="flex flex-col items-end gap-1">
      <Button size="lg" disabled={busy || done} onClick={() => void remind()}>
        <Icon name="send" size={17} />
        {done ? `${told} reminded` : `Remind ${count} ${count === 1 ? 'person' : 'people'}`}
      </Button>
      {error ? <span className="text-[13px] text-error">{error}</span> : null}
    </span>
  );
}
