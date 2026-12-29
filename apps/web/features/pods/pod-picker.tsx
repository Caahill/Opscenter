'use client';
// Pods (PRD 9): the Pod choice in HR Recruitment's interview form. Lists only the spaces free for the
// interview's whole length; the API checks again when it saves, inside the same transaction.
import { type PodFreeView } from '@opshub/shared';
import { NativeSelect } from '@opshub/ui';
import { useEffect, useState } from 'react';
import { getJson } from '@/lib/client';

/** "2027-01-04T10:00" from a datetime-local input, split into the India date and time. */
const split = (local: string) => ({ date: local.slice(0, 10), start: local.slice(11, 16) });

export function PodPicker({
  id,
  at,
  minutes,
  value,
  onChange,
  except,
}: {
  id: string;
  /** datetime-local value, India time. */
  at: string;
  minutes: number;
  value: string;
  onChange: (spaceId: string) => void;
  /** The interview being moved, so its own pod still shows as free. */
  except?: string;
}) {
  const [free, setFree] = useState<PodFreeView | null>(null);
  const [failed, setFailed] = useState(false);
  const ready = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at);

  useEffect(() => {
    if (!ready) return setFree(null);
    let live = true;
    const { date, start } = split(at);
    const q = new URLSearchParams({ date, start, minutes: String(minutes), ...(except ? { except } : {}) });
    getJson<PodFreeView>(`/pods/free?${q}`)
      .then((f) => {
        if (!live) return;
        setFailed(false);
        setFree(f);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [at, minutes, except, ready]);

  // A pod that is no longer free at the new time is dropped from the choice.
  useEffect(() => {
    if (free && value && !free.spaces.some((s) => s.id === value)) onChange('');
  }, [free, value, onChange]);

  return (
    <div className="flex flex-col gap-1">
      <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={!ready || !free || free.spaces.length === 0}>
        <option value="">No pod</option>
        {free?.spaces.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </NativeSelect>
      <p className="text-xs text-muted">
        {!ready
          ? 'Pick the date and time to see the free pods.'
          : failed
            ? 'Could not load the free pods. Try again.'
            : free?.closedReason
              ? free.closedReason
              : free && free.spaces.length === 0
                ? 'No pod is free for this time.'
                : 'Only pods free for the whole interview are listed.'}
      </p>
    </div>
  );
}
