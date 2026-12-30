// The sign-in pages' frame (screen review, Dec 2026): on wide screens a dark panel on the left says
// what Ops Hub does; the form sits on the right. Black and white like the rest of Ops Hub, with a
// soft glow in the SySpree logo colours.
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

const FEATURES: Array<[IconName, string]> = [
  ['tasks', 'Tasks and boards'],
  ['chat', 'Team chat'],
  ['inbox', 'Client inbox'],
  ['log', 'Daily Log'],
];

export function AuthFrame({ badge, icon = 'lock', title, intro, children }: { badge?: string; icon?: IconName; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <main className="min-h-screen lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="relative hidden overflow-hidden bg-primary px-12 py-10 text-white lg:flex lg:flex-col">
        <span aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-80 rounded-full bg-leaf/30 blur-3xl" />
        <span aria-hidden className="pointer-events-none absolute -bottom-32 -left-16 size-96 rounded-full bg-leaf/20 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-leaf font-display text-[13px] font-bold text-leaf-ink">
            OH
          </span>
          <span>
            <span className="block font-display text-[16px] font-semibold leading-tight">Ops Hub</span>
            <span className="block text-[11.5px] text-white/60">SySpree Digital</span>
          </span>
        </div>
        <div className="relative my-auto max-w-md">
          {badge ? <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[12px] font-medium text-white/85">● {badge}</span> : null}
          <p className="mt-4 font-display text-[40px] font-semibold leading-[1.08] tracking-[-0.035em]">All your client work in one place.</p>
          <p className="mt-4 text-[15px] leading-relaxed text-white/70">
            Tasks, chat, client messages, leave and your Daily Log, together, so nobody has to chase anybody.
          </p>
          <ul className="mt-8 grid grid-cols-2 gap-3">
            {FEATURES.map(([icon, label]) => (
              <li key={label} className="flex items-center gap-2.5 rounded-xl bg-white/[0.07] px-3.5 py-3 text-[14px] font-medium">
                <Icon name={icon} size={17} className="text-white/80" />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </aside>
      <section className="flex min-h-screen items-center justify-center bg-canvas px-5 py-12">
        <div className="w-full max-w-[400px]">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary font-display text-[13px] font-bold text-on-primary">
              OH
            </span>
            <span className="font-display text-[17px] font-semibold">Ops Hub</span>
          </div>
          <span aria-hidden className="flex size-11 items-center justify-center rounded-xl bg-surface-alt text-body">
            <Icon name={icon} size={20} />
          </span>
          <h1 className="mt-4 font-display text-[26px] font-semibold leading-tight tracking-[-0.03em]">{title}</h1>
          {intro ? <div className="mt-2 text-[14.5px] text-muted">{intro}</div> : null}
          <div className="mt-6">{children}</div>
        </div>
      </section>
    </main>
  );
}

/** The grey help box under a sign-in form: who to ask. */
export function AuthHelp({ children }: { children: ReactNode }) {
  return (
    <p className="mt-4 flex gap-2.5 rounded-lg bg-surface-alt px-3.5 py-3 text-[13px] text-muted">
      <Icon name="help" size={16} className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  );
}
