// Rankings section (PRD 6.4): one header and the tabs for Admin, PMs and the SEO teams. Others see
// only the page's own "no access" message (the API refuses them anyway).
import { PageHeader } from '@opshub/ui';
import type { ReactNode } from 'react';
import { getMe } from '@/lib/api';
import { RankingTabs } from '@/features/rankings/tabs';

export default async function RankingsLayout({ children }: { children: ReactNode }) {
  const me = await getMe();
  if (!me.permissions.includes('rankings.read')) return <div className="mx-auto max-w-7xl">{children}</div>;
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Rankings" description="Google positions of each SEO client's keywords, from SERP Console." />
      <RankingTabs permissions={me.permissions} />
      {children}
    </div>
  );
}
