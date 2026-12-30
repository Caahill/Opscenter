'use client';
// "Ask Ops Hub" on Home. No AI: it knows a few everyday questions, answers them from live data, and
// sends anything else to the search at the top of the page. Text to log is handed to the Daily Log
// form through this tab's storage, never in the address.
import { Card } from '@opshub/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { ask } from '@/features/search/ask';

const CHIPS: Array<{ text: string; icon: IconName; needs?: 'capacity' }> = [
  { text: 'Log my last 2 hours', icon: 'clock' },
  { text: 'Who is free today?', icon: 'users', needs: 'capacity' },
  { text: 'What is overdue?', icon: 'alert' },
  { text: 'Plan my week', icon: 'week' },
  { text: 'Is a pod free now?', icon: 'calendar' },
];

export function AskBox({ capacity }: { capacity: boolean }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState<{ text: string; href: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(question: string) {
    const q = question.trim();
    if (!q) return;
    setAnswer(null);
    setBusy(true);
    const a = await ask(q, { capacity, log: true });
    setBusy(false);
    if (!a) window.dispatchEvent(new CustomEvent('opshub:search', { detail: q }));
    else if ('go' in a) router.push(a.go);
    else setAnswer(a);
  }

  return (
    <Card aria-labelledby="ask-title">
      <h2 id="ask-title" className="font-display text-[20px] font-semibold tracking-[-0.025em]">
        Ask Ops Hub
      </h2>
      <form
        className="mt-4 flex h-16 items-center gap-2 rounded-full bg-canvas pr-[5px] pl-6 focus-within:outline-2 focus-within:outline-ring"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(text);
        }}
      >
        <input aria-label="Ask Ops Hub" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Log 2h on Example Pty Ltd, on-page fixes" className="min-w-0 flex-1 bg-transparent text-[16.5px] placeholder:text-muted focus:outline-none" />
        <button type="submit" aria-label="Ask" disabled={busy} className="flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-on-primary hover:bg-accent-hover">
          <Icon name="send" size={19} />
        </button>
      </form>
      <div aria-live="polite">
        {busy ? <p className="mt-3 px-2 text-[15px] text-muted">Looking...</p> : null}
        {answer ? (
          <p className="mt-3 rounded-lg bg-leaf-soft px-4 py-3 text-[15px] text-leaf-ink">
            {answer.text}{' '}
            <a href={answer.href} className="font-semibold underline">
              Open
            </a>
          </p>
        ) : null}
      </div>
      <div className="mt-3.5 flex flex-wrap gap-1.5">
        {CHIPS.filter((c) => c.needs !== 'capacity' || capacity).map((c) => (
          <button key={c.text} type="button" onClick={() => void submit(c.text)} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-surface px-3.5 text-[15px] tracking-[-0.01em] hover:bg-surface-alt">
            <Icon name={c.icon} size={17} className="text-success-ink" />
            {c.text}
          </button>
        ))}
      </div>
    </Card>
  );
}
