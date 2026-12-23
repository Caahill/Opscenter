import type { RecruitSettingsView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { ImportCandidates } from '@/features/recruit/forms';
import { api } from '@/lib/api';

export default async function ImportPage() {
  const settings = await api<RecruitSettingsView>('/recruit/settings');
  return (
    <>
      <PageHeader title="Import resumes" description="Add a whole list at once. People already in Ops Hub are found by mobile number and left as they are." />
      <ImportCandidates settings={settings} />
    </>
  );
}
