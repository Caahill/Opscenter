import type { RecruitListView, RecruitSettingsView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { RecruitFilters } from '@/features/recruit/filters';
import { toQuery, type Search } from '@/features/recruit/period';
import { CandidateTable } from '@/features/recruit/table';
import { api } from '@/lib/api';

export default async function CallingPage({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams;
  const { openingId, departmentId, sourceId, ownerId, page } = s;
  const [settings, list] = await Promise.all([
    api<RecruitSettingsView>('/recruit/settings'),
    api<RecruitListView>(`/recruit/applications?${toQuery({ view: 'calling', openingId, departmentId, sourceId, ownerId, page })}`),
  ]);
  return (
    <>
      <PageHeader title="Calling list" description="Who to call today: follow-ups that are due first, then people nobody has reached yet. Someone leaves the list once you log the call." />
      <RecruitFilters settings={settings} show={['openingId', 'departmentId', 'sourceId', 'ownerId']} />
      <CandidateTable list={list} base="/hr/calling" search={s} empty={{ title: 'No calls left for today', hint: 'New resumes and follow-ups show up here by themselves.' }} />
    </>
  );
}
