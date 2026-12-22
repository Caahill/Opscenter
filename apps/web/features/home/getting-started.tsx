'use client';
import { Button, Card, Label, Progress } from '@opshub/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import type { Tip } from '@/lib/guide';

const KEY = 'opshub.gettingStarted.hidden';
const DONE_KEY = 'opshub.gettingStarted.done';

function readDone(): string[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(DONE_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * First steps on Home, per role, as a short checklist with a progress bar (screen review, Dec 2026).
 * Ticks and hiding are remembered in this browser only; Help and tips always shows the full list.
 */
export function GettingStarted({ tips, className = '' }: { tips: Tip[]; className?: string }) {
  // Start hidden until we have read the browser setting, so it never flashes for people who closed it.
  const [hidden, setHidden] = useState(true);
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(KEY) === '1');
    } catch {
      setHidden(false);
    }
    setDone(readDone());
  }, []);

  const list = tips.slice(0, 6);
  if (hidden || list.length === 0) return null;
  const doneCount = list.filter((t) => done.includes(t.text)).length;

  const save = (key: string, value: string) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Private windows may block storage; it simply shows again next time.
    }
  };
  function hide() {
    setHidden(true);
    save(KEY, '1');
  }
  function toggle(text: string, on: boolean) {
    const next = on ? [...new Set([...done, text])] : done.filter((d) => d !== text);
    setDone(next);
    save(DONE_KEY, JSON.stringify(next));
  }

  return (
    <Card className={`py-4 ${className}`} aria-labelledby="getting-started" data-testid="getting-started">
      <div className="flex items-center justify-between gap-3">
        <Label id="getting-started" className="flex items-center gap-2">
          <Icon name="progress" size={16} />
          Getting started
        </Label>
        <span className="text-[13px] text-muted">
          {doneCount} of {list.length} done
        </span>
      </div>
      <Progress value={(doneCount / list.length) * 100} className="mt-3" aria-label={`${doneCount} of ${list.length} tips done`} />
      <ul className="mt-3 flex flex-col">
        {list.map((t) => {
          const on = done.includes(t.text);
          return (
            <li key={t.text} className="flex items-start gap-2.5 py-1.5">
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={on ? `Mark not done: ${t.text}` : `Mark done: ${t.text}`}
                onClick={() => toggle(t.text, !on)}
                className={`mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border ${on ? 'border-success bg-success/10 text-success' : 'border-border-strong hover:border-body'}`}
              >
                {on ? <Icon name="check" size={12} /> : null}
              </button>
              <Link href={t.href} onClick={() => toggle(t.text, true)} className={`text-[14px] hover:text-link ${on ? 'text-muted line-through' : ''}`}>
                {t.text}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex items-center justify-between gap-3">
        <Link href="/help" className="text-[13px] font-medium text-link hover:underline">
          See all tips →
        </Link>
        <Button type="button" variant="ghost" size="sm" onClick={hide} className="text-muted">
          Hide
        </Button>
      </div>
    </Card>
  );
}
