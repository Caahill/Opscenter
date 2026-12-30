'use client';
import { Input } from '@opshub/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

/** Search box that updates the list as you type (after a short pause), keeping the other filters. */
export function ClientSearch({ defaultValue, keep }: { defaultValue: string; keep: Record<string, string> }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => (timer.current ? clearTimeout(timer.current) : undefined), []);

  function update(value: string) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const next = new URLSearchParams(keep);
      if (value.trim()) next.set('search', value.trim());
      else next.delete('search');
      const str = next.toString();
      router.replace(`/clients${str ? `?${str}` : ''}`, { scroll: false });
    }, 350);
  }

  return (
    <Input
      name="search"
      type="search"
      defaultValue={defaultValue}
      placeholder="Search clients..."
      aria-label="Search clients"
      className="w-full"
      onChange={(e) => update(e.target.value)}
    />
  );
}
