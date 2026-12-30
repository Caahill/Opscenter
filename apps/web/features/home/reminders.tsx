'use client';
// Reminders (PRD 1.5 reminders, Loop parity). Checked every minute while Ops Hub is open:
// - the first time you open it each day, a Good morning card: today's log, your last working day's MIS
//   if it is short, your Weekly Plan if you have none, and tasks overdue, due today and due tomorrow;
// - at 10 am, 2 pm and 6 pm, a card with your open tasks, soonest due first;
// - at 6 pm on a working day, a nudge if today's MIS is under 8 hours (4 on a half day);
// - once a day, tasks you gave that are 3 or more days overdue, and team queues waiting over a day;
// - on content request day (5th and 25th): SEO and Advanced SEO in the morning, Content from 2 pm.
// Each shows once a day per browser. Big cards stay until closed; small ones go after 10 seconds.
import type { MeView, MyNudgesView, NudgeTaskView } from '@opshub/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { getJson } from '@/lib/client';
import { hrs } from '@/features/daily-log/hrs';

interface Line {
  text: string;
  sub?: string;
  late?: boolean;
  href?: string;
}
interface Card {
  id: string;
  big: boolean;
  title: string;
  body?: string;
  lines?: Line[];
  actions?: Array<[string, string]>;
}

const SLOTS = [10, 14, 18];
const MIS_AT = 18;
const REVIEW_AT = 14;
const slotLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' });
const day = (d: string) => fmt.format(new Date(`${d}T00:00:00.000Z`));
const dayName = (d: string) => weekday.format(new Date(`${d}T00:00:00.000Z`));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function dueText(t: NudgeTaskView, today: string) {
  if (t.when === 'overdue' && t.dueDate) return `Overdue · ${day(t.dueDate)}`;
  if (t.when === 'today') return 'Due today';
  if (t.when === 'tomorrow') return 'Due tomorrow';
  return t.dueDate && t.dueDate > today ? `Due ${day(t.dueDate)}` : '';
}
const taskLines = (ts: NudgeTaskView[], today: string): Line[] =>
  ts.slice(0, 6).map((t) => ({ text: `${t.clientName ? `${t.clientName}: ` : ''}${t.title}`, sub: dueText(t, today), late: t.when === 'overdue' || t.when === 'today', href: `/tasks/${t.id}` }));

/** "Once a day" memory, per person and browser. */
function memory(userId: string, today: string) {
  const key = `opshub-remind:${userId}`;
  type Sent = { day: string; keys: string[] };
  const read = (): Sent | null => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null') as Sent | null;
    } catch {
      return null;
    }
  };
  const stored = read();
  const s: Sent = stored && stored.day === today && Array.isArray(stored.keys) ? stored : { day: today, keys: [] };
  return {
    once: (k: string) => (s.keys.includes(k) ? false : (s.keys.push(k), true)),
    mark: (k: string) => void (s.keys.includes(k) || s.keys.push(k)),
    save: () => {
      try {
        localStorage.setItem(key, JSON.stringify(s));
      } catch {
        /* private mode: reminders may repeat */
      }
    },
  };
}

/** Works out which reminders are due now; exported for tests. */
export function dueCards(n: MyNudgesView, firstName: string, hour: number, mem: ReturnType<typeof memory>, canDash: boolean): Card[] {
  const out: Card[] = [];
  if (n.onLeave) return out;
  const late = n.tasks.filter((t) => t.when === 'overdue');
  const dueToday = n.tasks.filter((t) => t.when === 'today');
  const tomorrow = n.tasks.filter((t) => t.when === 'tomorrow');
  const slot = [...SLOTS].reverse().find((h) => hour >= h);

  if (mem.once('summary')) {
    const bits = [dueToday.length && `${dueToday.length} due today`, tomorrow.length && `${tomorrow.length} due tomorrow`, late.length && `${late.length} overdue`].filter(Boolean);
    const prev = dayName(n.prevDay);
    const lines: Line[] = [];
    if (n.workingDay) lines.push({ text: hour < 12 ? "It's time for today's log: add each piece of work as you finish it." : "Keep today's Daily Log up to date as you go.", sub: 'Daily Log', href: '/daily-log' });
    if (n.prevGoal && n.prevMinutes < n.prevGoal)
      lines.push({ text: `${prev}'s MIS ${n.prevMinutes ? `has ${hrs(n.prevMinutes)} of ${hrs(n.prevGoal)}` : "isn't filled"}. Please complete it.`, sub: 'Missing', late: true, href: `/daily-log?day=${n.prevDay}` });
    if (!n.hasPlan) lines.push({ text: "You don't have a plan for this week yet. Add your main priorities.", sub: 'Weekly Plan', href: '/weekly-plan' });
    lines.push(...taskLines([...late, ...dueToday, ...tomorrow], n.today));
    const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    out.push({
      id: 'summary',
      big: true,
      title: `${hello}, ${firstName}`,
      body: `${hour < 12 ? "Here's your day. Start with your log and today's work." : "Here's where your day stands."} ${
        bits.length ? bits.join(' · ') : n.openCount ? `${plural(n.openCount, 'open task')}, nothing due soon.` : 'No open tasks.'
      }`,
      lines,
      actions: [
        ['Open Daily Log', '/daily-log'],
        [n.hasPlan ? 'Weekly Plan' : 'Make my plan', '/weekly-plan'],
        ['My tasks', '/my-tasks'],
      ],
    });
    // The hello covers the reminder for the hour it opened at.
    SLOTS.filter((h) => hour >= h).forEach((h) => mem.mark(`slot:${h}`));
  }

  if (slot && (n.openCount || n.workingDay) && mem.once(`slot:${slot}`)) {
    const counts = [late.length && `${late.length} overdue`, dueToday.length && `${dueToday.length} due today`, tomorrow.length && `${tomorrow.length} due tomorrow`].filter(Boolean);
    out.push({
      id: `slot:${slot}`,
      big: true,
      title: `Task reminder · ${slotLabel(slot)}`,
      body: !n.openCount ? "No open tasks right now. Keep today's Daily Log up to date." : `${plural(n.openCount, 'open task')}${counts.length ? ` · ${counts.join(' · ')}` : ', nothing due today or tomorrow'}`,
      lines: taskLines(n.tasks, n.today),
      actions: [...(n.openCount ? ([['Open my tasks', '/my-tasks']] as Array<[string, string]>) : []), ['Daily Log', '/daily-log'], ...(canDash ? ([['Team dashboard', '/team-dashboard']] as Array<[string, string]>) : [])],
    });
  }

  // Left out for roles that do not see task titles (HR).
  const stuck = n.stuck ?? [];
  if (stuck.length && mem.once('stuck')) {
    const t = stuck[0]!;
    out.push(
      stuck.length === 1
        ? { id: 'stuck', big: false, title: `${t.assigneeName}'s task is ${t.daysLate} days overdue`, body: `"${t.title}", which you gave, was due ${day(t.dueDate)}.`, actions: [['Open task', `/tasks/${t.id}`]] }
        : {
            id: 'stuck',
            big: false,
            title: `${stuck.length} tasks you gave are 3+ days overdue`,
            body: `${stuck
              .slice(0, 3)
              .map((x) => `${x.title} (${x.assigneeName})`)
              .join(', ')}${stuck.length > 3 ? '…' : ''}`,
            actions: [['I assigned', '/my-tasks?tab=assigned']],
          },
    );
  }

  const mine = n.staleQueues.find((q) => q.mine);
  if (mine && mem.once('queue')) out.push({ id: 'queue', big: false, title: `${plural(mine.count, 'task')} waiting in the ${mine.teamName} queue`, body: 'Nobody has taken them for over a day.', actions: [['Team queue', '/my-tasks?tab=queue']] });
  const others = n.staleQueues.filter((q) => !q.mine);
  if (others.length && mem.once('queue-all')) {
    const total = others.reduce((s, q) => s + q.count, 0);
    out.push({ id: 'queue-all', big: false, title: `${plural(total, 'team-queue task')} unclaimed for over a day`, body: others.map((q) => `${q.teamName}: ${q.count}`).join(' · '), actions: canDash ? [['Team dashboard', '/team-dashboard']] : [] });
  }

  if (n.workingDay && n.todayGoal && hour >= MIS_AT && n.todayMinutes < n.todayGoal && mem.once('mis')) {
    out.push({
      id: 'mis',
      big: false,
      title: n.todayMinutes ? `${hrs(n.todayGoal - n.todayMinutes)} left in today's MIS` : "Today's MIS isn't filled yet",
      body: n.todayMinutes ? `You've logged ${hrs(n.todayMinutes)} of ${hrs(n.todayGoal)} today.` : 'Add what you worked on today before you leave.',
      actions: [['Open Daily Log', '/daily-log']],
    });
  }
  const cd = n.contentDay;
  if (cd?.role === 'ask' && hour < REVIEW_AT && mem.once('content-ask'))
    out.push({
      id: 'content-ask',
      big: false,
      title: "It's content request day",
      body: 'Add what you need from the Content team (blogs, pages, changes) to the Content Tracker before 2 pm.',
      actions: [['Open Content Tracker', '/content']],
    });
  if (cd?.role === 'review' && hour >= REVIEW_AT && mem.once('content-review'))
    out.push({
      id: 'content-review',
      big: true,
      title: 'Review the content requests from SEO and Advanced SEO',
      body: cd.requests
        ? `It's content request day. ${plural(cd.requests, 'request')} came in today. Review them and pick a writer for each.`
        : "It's content request day. No requests have come in yet today. Check the Content Tracker.",
      actions: [['Open Content Tracker', '/content']],
    });
  return out;
}

function desktop(c: Card) {
  if (typeof document === 'undefined' || document.visibilityState !== 'hidden' || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(c.title, { body: c.body ?? c.lines?.map((l) => l.text).join('\n') ?? '', tag: c.id });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    /* some browsers only allow this from a service worker */
  }
}

export function Reminders({ me }: { me: MeView }) {
  const [cards, setCards] = useState<Card[]>([]);
  // While something is dragged (a board or plan card) the reminders let it drop on what is behind them.
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    // At once: a quick drag is already over the reminders by the next frame.
    const start = () => flushSync(() => setDragging(true));
    const end = () => setDragging(false);
    window.addEventListener('dragstart', start);
    window.addEventListener('dragend', end);
    window.addEventListener('drop', end);
    return () => {
      window.removeEventListener('dragstart', start);
      window.removeEventListener('dragend', end);
      window.removeEventListener('drop', end);
    };
  }, []);
  const firstName = me.name.split(/\s+/)[0] ?? me.name;
  const canDash = me.permissions.includes('mis.read');

  const check = useCallback(async () => {
    const n = await getJson<MyNudgesView>('/me/nudges').catch(() => null);
    if (!n) return;
    const mem = memory(me.id, n.today);
    const fresh = dueCards(n, firstName, new Date().getHours(), mem, canDash);
    mem.save();
    if (!fresh.length) return;
    fresh.forEach(desktop);
    setCards((old) => {
      // One big card at a time (the newest); at most four small ones.
      const big = fresh.filter((c) => c.big).pop();
      const smalls = [...old.filter((c) => !c.big), ...fresh.filter((c) => !c.big)].slice(-4);
      return [...smalls, ...(big ? [big] : old.filter((c) => c.big))];
    });
    for (const c of fresh.filter((x) => !x.big)) setTimeout(() => setCards((old) => old.filter((x) => x !== c)), 10_000);
  }, [me.id, firstName, canDash]);

  useEffect(() => {
    if (me.roles.includes('ADMIN')) return;
    if (!me.permissions.includes('worklog.write')) return;
    const first = setTimeout(() => void check(), 3000);
    const every = setInterval(() => void check(), 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [check, me.permissions]);

  if (!cards.length) return null;
  const close = (c: Card) => setCards((old) => old.filter((x) => x !== c));
  return (
    <div className={`fixed right-4 bottom-4 z-30 flex w-[min(400px,calc(100vw-32px))] flex-col gap-2 ${dragging ? 'pointer-events-none opacity-30' : ''}`} aria-live="polite">
      {cards.map((c) => (
        <div key={c.id} role={c.big ? 'dialog' : 'status'} aria-label={c.title} className="rounded-xl border border-border bg-canvas p-4 shadow-lg" data-testid={c.big ? 'reminder-card' : 'reminder-toast'}>
          <div className="flex items-start justify-between gap-3">
            <b className="text-[15px]">{c.title}</b>
            <button type="button" onClick={() => close(c)} className="-mt-1 rounded px-1.5 text-[18px] leading-none text-muted hover:bg-surface-alt" aria-label="Close">
              ×
            </button>
          </div>
          {c.body ? <p className="mt-1 text-[14px] text-muted">{c.body}</p> : null}
          {c.lines?.length ? (
            <ul className="mt-3 flex max-h-72 flex-col gap-1 overflow-auto">
              {c.lines.map((l, i) => {
                const inner = (
                  <>
                    <span className="text-[14px]">{l.text}</span>
                    {l.sub ? <small className={`shrink-0 text-[12px] ${l.late ? 'font-medium text-error' : 'text-muted'}`}>{l.sub}</small> : null}
                  </>
                );
                return (
                  <li key={i}>
                    {l.href ? (
                      <Link href={l.href} onClick={() => close(c)} className="flex items-baseline justify-between gap-3 rounded-md px-2 py-1 hover:bg-surface-alt">
                        {inner}
                      </Link>
                    ) : (
                      <span className="flex items-baseline justify-between gap-3 px-2 py-1">{inner}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {c.actions?.length ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {c.actions.map(([label, href], i) => (
                <Link
                  key={href}
                  href={href}
                  onClick={() => close(c)}
                  className={`rounded-md px-3 py-1.5 text-[13px] font-medium ${i === 0 ? 'bg-primary text-on-primary hover:opacity-90' : 'border border-border hover:bg-surface-alt'}`}
                >
                  {label}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
