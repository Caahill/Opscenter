import type { RecruitSettingsView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { DepartmentSettings, OpeningSettings, SourceSettings } from '@/features/recruit/settings-forms';
import { api } from '@/lib/api';

export default async function RecruitSettingsPage() {
  const s = await api<RecruitSettingsView>('/recruit/settings');
  return (
    <>
      <PageHeader title="Recruitment settings" description="Changes save when you leave a field." />
      <div className="flex flex-col gap-4">
        <OpeningSettings openings={s.openings} departments={s.departments} />
        <SourceSettings sources={s.sources} />
        <DepartmentSettings departments={s.departments} />
      </div>
    </>
  );
}
