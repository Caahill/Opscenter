'use client';
// "Select a client" for the Overview, Runs and Reports tabs, as in SERP Console: type to search.
// Empty means every client you can see.
import { SearchSelect } from '@opshub/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export function ClientPicker({ clients, value }: { clients: Array<{ id: string; name: string }>; value: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <SearchSelect
      aria-label="Client"
      className="max-w-xs"
      options={[{ value: '', label: 'All clients' }, ...clients.map((c) => ({ value: c.id, label: c.name }))]}
      value={value}
      emptyText="No client with ranking runs matches"
      limit={500}
      onChange={(id) => {
        const next = new URLSearchParams(params.toString());
        if (id) next.set('client', id);
        else next.delete('client');
        const qs = next.toString();
        router.push(`${path}${qs ? `?${qs}` : ''}`);
      }}
    />
  );
}
