'use client';
// "Select a client" for the Overview and Runs tabs, as in SERP Console. Empty means every client you can see.
import { NativeSelect } from '@opshub/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export function ClientPicker({ clients, value }: { clients: Array<{ id: string; name: string }>; value: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <NativeSelect
      aria-label="Client"
      value={value}
      wrapperClassName="w-full max-w-xs"
      onChange={(e) => {
        const next = new URLSearchParams(params.toString());
        if (e.target.value) next.set('client', e.target.value);
        else next.delete('client');
        const qs = next.toString();
        router.push(`${path}${qs ? `?${qs}` : ''}`);
      }}
    >
      <option value="">All clients</option>
      {clients.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </NativeSelect>
  );
}
