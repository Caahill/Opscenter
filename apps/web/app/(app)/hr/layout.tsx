// HR Recruitment (PRD 8). HR and Admin only; the API refuses everyone else regardless.
import type { RecruitSettingsView } from '@opshub/shared';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { api, getMe } from '@/lib/api';
import { AddCandidate } from '@/features/recruit/forms';
import { RecruitTabs } from '@/features/recruit/tabs';

export default async function RecruitLayout({ children }: { children: ReactNode }) {
  const me = await getMe();
  if (!me.permissions.includes('recruit.read')) redirect('/no-access');
  const settings = await api<RecruitSettingsView>('/recruit/settings');
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <RecruitTabs />
        <AddCandidate settings={settings} />
      </div>
      {children}
    </>
  );
}
