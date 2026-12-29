// Admin > Sales levels (PRD 4.8): who is an executive, Team Leader or management in Pre-Sales.
import type { MeView, SalesPersonView } from '@opshub/shared';
import { EmptyState, PageHeader } from '@opshub/ui';
import { NoAccess } from '@/components/no-access';
import { api } from '@/lib/api';
import { SalesLevels } from './sales-levels';

export default async function SalesLevelsPage() {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('user.manage')) return <NoAccess title="Sales levels" />;
  const people = await api<SalesPersonView[]>('/sales-team');
  return (
    <>
      <PageHeader
        title="Sales levels"
        description="Executives see their own leads and quotations. A Team Leader also sees those of the people who report to them. Management sees all of them."
      />
      {people.length ? <SalesLevels people={people} /> : <EmptyState title="Nobody is in the Pre-Sales team yet" hint="Add people to Pre-Sales under Teams. They can be in another team too." />}
    </>
  );
}
