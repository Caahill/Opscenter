'use client';
// "Select a client" in the header of the Overview, Runs and Reports tabs, as in SERP Console: type to
// search. "All clients" means every client you can see.
import { SearchSelect } from '@opshub/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

const WITH_PICKER = ['/rankings', '/rankings/runs', '/rankings/reports'];

export function HeaderClientPicker({ clients }: { clients: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  if (!WITH_PICKER.includes(path)) return null;
  const wanted = params.get('client') ?? '';
  return (
    <SearchSelect
      aria-label="Client"
      className="w-[240px]"
      options={[{ value: '', label: 'All clients' }, ...clients.map((c) => ({ value: c.id, label: c.name }))]}
      value={clients.some((c) => c.id === wanted) ? wanted : ''}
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
