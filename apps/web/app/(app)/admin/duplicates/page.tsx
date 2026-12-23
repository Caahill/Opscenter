// Admin > Duplicate clients: two records of one business become one. Admin only.
import type { ClientView, DuplicateGroupView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { NoAccess } from '@/components/no-access';
import { api, getMe } from '@/lib/api';
import { MergeClients } from './merge-clients';

export default async function DuplicatesPage() {
  const me = await getMe();
  if (!me.permissions.includes('client.merge')) return <NoAccess title="Duplicate clients" />;
  const [found, clients] = await Promise.all([api<{ groups: DuplicateGroupView[] }>('/admin/client-duplicates'), api<ClientView[]>('/clients')]);
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <PageHeader title="Duplicate clients" description="Merge two records of the same client. Check what will move first; nothing changes until you press Merge." />
      <MergeClients groups={found.groups} clients={clients} />
    </div>
  );
}
