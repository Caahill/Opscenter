'use client';
import type { NotificationPreferenceView } from '@opshub/shared';
import { Button, Card, Label } from '@opshub/ui';
import { useEffect, useState, type ReactNode } from 'react';
import { getJson, send, useAction } from '@/lib/client';
import { Icon, type IconName } from '@/components/icons';

/** What each alert is about, in a few words. */
const ABOUT: Record<NotificationPreferenceView['category'], string> = {
  MENTION: 'Someone types @ and your name',
  ASSIGNMENT: 'A new task lands on your list',
  DUE: 'Work that needs finishing',
  CLIENT_MESSAGE: 'New client email or WhatsApp',
  BILLING: 'Payment and renewal updates',
  TEAM: 'Who is out and when',
  OTHER: 'All other alerts',
};

/** An on/off switch (screen review), read by screen readers as a switch. */
function Toggle({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-[30px] w-[52px] shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${on ? 'bg-success' : 'bg-subtle'}`}
    >
      <span aria-hidden className={`inline-block size-6 rounded-full bg-white transition-transform ${on ? 'translate-x-[25px]' : 'translate-x-[3px]'}`} />
    </button>
  );
}

/** One way an alert reaches you: its icon, its name and how much of it is on. */
function Way({ icon, tint, title, state, children }: { icon: IconName; tint: string; title: string; state: string; children?: ReactNode }) {
  return (
    <Card>
      <div className="flex items-center gap-3">
        <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-md ${tint}`}>
          <Icon name={icon} size={18} />
        </span>
        <div>
          <p className="text-[16px] leading-snug font-semibold tracking-[-0.01em]">{title}</p>
          <p className="text-[15px] leading-snug text-muted">{state}</p>
        </div>
      </div>
      {children ? <div className="mt-3 text-[15.5px] leading-[1.4] text-muted">{children}</div> : null}
    </Card>
  );
}

export function NotificationPreferences({ initial, digestTime, children }: { initial: NotificationPreferenceView[]; digestTime: string; children?: ReactNode }) {
  const [prefs, setPrefs] = useState(initial);
  const [saved, setSaved] = useState(false);
  const { run, busy, error } = useAction();
  const toggle = (category: string, key: 'email' | 'push') => {
    setSaved(false);
    setPrefs((list) => list.map((p) => (p.category === category ? { ...p, [key]: !p[key] } : p)));
  };
  async function save() {
    const out = await run(() => send('PUT', '/notifications/settings', { preferences: prefs.map(({ category, email, push }) => ({ category, email, push })) }));
    if (out) setSaved(true);
  }
  const on = (key: 'email' | 'push') => `${prefs.filter((p) => p[key]).length} of ${prefs.length} alerts on`;
  return (
    <div className="grid gap-2 lg:grid-cols-[minmax(0,752fr)_minmax(0,396fr)]">
      <Card className="self-start overflow-hidden p-0">
        <div className="flex min-h-[60px] items-center border-b border-border bg-canvas pr-[22px] pl-[22px] sm:pr-[30px]">
          <Label className="flex-1">What reaches you</Label>
          <span aria-hidden className="w-[52px] text-center text-[14.5px] font-semibold text-muted">
            Email
          </span>
          <span aria-hidden className="ml-4 w-[52px] text-center text-[14.5px] font-semibold text-muted sm:ml-7">
            Pop-up
          </span>
        </div>
        <ul>
          {prefs.map((p) => (
            <li key={p.category} data-testid={`pref-${p.category}`} className="flex min-h-[68px] items-center border-b border-border py-2.5 pr-[22px] pl-5 sm:pr-[30px]">
              <div className="min-w-0 flex-1 pr-3">
                <p className="text-[16px] leading-snug font-semibold tracking-[-0.01em]">{p.label}</p>
                <p className="text-[15px] leading-snug text-muted">{ABOUT[p.category]}</p>
                <span className="sr-only" aria-label={`${p.label}: in app (always on)`}>
                  Always in Ops Hub
                </span>
              </div>
              <Toggle on={p.email} onChange={() => toggle(p.category, 'email')} label={`${p.label}: email`} />
              <span className="ml-4 inline-flex sm:ml-7">
                <Toggle on={p.push} onChange={() => toggle(p.category, 'push')} label={`${p.label}: push`} />
              </span>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-3 px-5 py-4">
          <Button onClick={save} disabled={busy} className="min-w-[90px]">
            Save
          </Button>
          {saved ? <span className="text-[15px] text-success-ink">Saved</span> : null}
          {error ? <span className="text-[15px] text-error">{error}</span> : null}
        </div>
      </Card>
      <div className="grid min-w-0 content-start gap-2">
        <Way icon="bell" tint="bg-primary text-on-primary" title="In Ops Hub" state="Always on for every alert" />
        <Way icon="mail" tint="bg-primary text-on-primary" title="Email" state={on('email')}>
          One digest a day at {digestTime}, not one email per alert.
        </Way>
        <Way icon="chat" tint="bg-warning-soft text-warning-ink" title="Pop-up" state={on('push')}>
          Shows right away on your phone or computer.
        </Way>
        {children}
      </div>
    </div>
  );
}

const keyBytes = (base64url: string) => {
  const b64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

type PushState = 'unsupported' | 'blocked' | 'off' | 'on' | 'checking';

export function PushDevice({ publicKey, devices }: { publicKey: string | null; devices: number }) {
  const [state, setState] = useState<PushState>('checking');
  const [note, setNote] = useState<string | null>(null);
  const { run, busy, error } = useAction();

  useEffect(() => {
    (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !publicKey) return setState('unsupported');
      if (Notification.permission === 'denied') return setState('blocked');
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      setState((await reg?.pushManager.getSubscription()) ? 'on' : 'off');
    })().catch(() => setState('unsupported'));
  }, [publicKey]);

  async function turnOn() {
    await run(async () => {
      const reg = await navigator.serviceWorker.register('/sw.js');
      if ((await Notification.requestPermission()) !== 'granted') {
        setState('blocked');
        return;
      }
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!) });
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await send('POST', '/notifications/push-subscriptions', { endpoint: json.endpoint, keys: json.keys });
      setState('on');
    });
  }

  async function turnOff() {
    await run(async () => {
      const sub = await (await navigator.serviceWorker.getRegistration('/sw.js'))?.pushManager.getSubscription();
      if (sub) {
        await send('DELETE', '/notifications/push-subscriptions', { endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setState('off');
    });
  }

  async function test() {
    const out = await run(() => send('POST', '/notifications/test'));
    if (out) setNote('Test sent. It shows in Alerts now, and as a pop-up on every device that has pop-ups turned on.');
  }

  return (
    <Card>
      <Label>Pop-ups on this device</Label>
      <p className="mt-1.5 text-[15.5px]">
        {state === 'checking' && 'Checking this browser...'}
        {state === 'unsupported' && 'This browser cannot show pop-ups from Ops Hub.'}
        {state === 'blocked' && 'Notifications are blocked for Ops Hub in this browser. Allow them in the browser settings, then come back.'}
        {state === 'off' && 'Pop-ups are off on this device.'}
        {state === 'on' && 'Pop-ups are on for this device.'}
      </p>
      <p className="mt-1 text-[15px] text-muted">
        {devices} {devices === 1 ? 'device has' : 'devices have'} pop-ups turned on for you.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {state === 'off' ? (
          <Button onClick={turnOn} disabled={busy}>
            Turn on pop-ups
          </Button>
        ) : null}
        {state === 'on' ? (
          <Button variant="secondary" onClick={turnOff} disabled={busy}>
            Turn off on this device
          </Button>
        ) : null}
        <Button variant="tertiary" onClick={test} disabled={busy}>
          Send me a test
        </Button>
      </div>
      {note ? <p className="mt-2 text-[14px] text-success">{note}</p> : null}
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
    </Card>
  );
}

interface Outbox {
  mode: string;
  items: Array<{ subject: string; text: string; sentAt: string }>;
  sent: number | null;
}

/** Dev only: the digest emails written to .local-mail, so they can be read without SMTP. */
export function DevOutbox() {
  const [box, setBox] = useState<Outbox | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getJson<Outbox>('/dev/mail').then(setBox, (e: Error) => setError(e.message));
  }, []);
  async function digest() {
    setError(null);
    try {
      setBox(await send<Outbox>('POST', '/dev/mail/digest'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the digest');
    }
  }
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>Local outbox</Label>
        <Button variant="secondary" onClick={digest}>
          Send the digest now
        </Button>
      </div>
      <p className="mt-2 text-[13px] text-muted">Digest emails written to .local-mail for you. On the live site they go out by email at 6:30 pm India time.</p>
      {box?.sent !== null && box?.sent !== undefined ? <p className="mt-2 text-[14px]">Digest sent to {box.sent} {box.sent === 1 ? 'person' : 'people'}.</p> : null}
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
      {box && box.items.length === 0 ? <p className="mt-3 text-[14px] text-muted">No emails for you yet.</p> : null}
      <ul className="mt-3 space-y-3">
        {box?.items.map((m) => (
          <li key={m.sentAt + m.subject} className="rounded-xl bg-surface p-4" data-testid="outbox-mail">
            <p className="font-semibold">{m.subject}</p>
            <pre className="mt-2 whitespace-pre-wrap font-sans text-[14px] text-muted">{m.text}</pre>
          </li>
        ))}
      </ul>
    </Card>
  );
}
