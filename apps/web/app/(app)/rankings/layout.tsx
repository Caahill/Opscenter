// Rankings section (PRD 6.4): one header and the tabs for Admin, PMs and the SEO teams. Others see
// only the page's own "no access" message (the API refuses them anyway).
import type { RankingSummaryView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import type { ReactNode } from 'react';
import { apiIfAllowed, getMe } from '@/lib/api';
import { plural } from '@/lib/format';
import { HeaderClientPicker } from '@/features/rankings/client-picker';
import { clientOptions } from '@/features/rankings/parts';
import { RankingTabs } from '@/features/rankings/tabs';

export default async function RankingsLayout({ children }: { children: ReactNode }) {
  const me = await getMe();
  if (!me.permissions.includes('rankings.read')) return <>{children}</>;
  const clients = clientOptions((await apiIfAllowed<RankingSummaryView[]>('/rankings')) ?? []);
  return (
    <>
      <PageHeader
        title="Rankings"
        count={plural(clients.length, 'client')}
        description="Google positions of each SEO client's keywords. Latest run against the one before."
        actions={<HeaderClientPicker clients={clients} />}
      />
      <RankingTabs permissions={me.permissions} />
      {children}
    </>
  );
}
