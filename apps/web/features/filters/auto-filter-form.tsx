'use client';
// A plain GET filter form that applies itself: a select, checkbox or date sends the form at once,
// a text box sends it a moment after typing stops (or on Enter). Without JavaScript it is still a
// normal GET form, so the server page works and every filtered URL can be shared.
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useTransition, type ComponentProps, type FormEvent } from 'react';

const TYPED = new Set(['text', 'search', 'email', 'tel', 'url', 'number']);

export function AutoFilterForm({
  action,
  debounceMs = 400,
  className,
  children,
  ...rest
}: Omit<ComponentProps<'form'>, 'action' | 'method' | 'onSubmit' | 'onChange' | 'onInput'> & { action: string; debounceMs?: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const ref = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const submitNow = () => {
    if (timer.current) clearTimeout(timer.current);
    ref.current?.requestSubmit();
  };

  const isTyped = (el: EventTarget) => el instanceof HTMLInputElement && TYPED.has(el.type);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (timer.current) clearTimeout(timer.current);
    const qs = new URLSearchParams();
    for (const [k, v] of new FormData(e.currentTarget)) {
      if (typeof v === 'string' && v.trim() !== '') qs.append(k, v.trim());
    }
    const path = action || pathname;
    const s = qs.toString();
    startTransition(() => router.replace(s ? `${path}?${s}` : path, { scroll: false }));
  };

  return (
    <form
      ref={ref}
      method="get"
      action={action}
      className={className}
      aria-busy={pending || undefined}
      onSubmit={onSubmit}
      onInput={(e) => {
        if (!isTyped(e.target)) return;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(submitNow, debounceMs);
      }}
      onChange={(e) => {
        // Text boxes fire change on blur; the debounce above already handles them.
        if (isTyped(e.target)) return;
        submitNow();
      }}
      {...rest}
    >
      {children}
    </form>
  );
}
