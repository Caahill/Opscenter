import { DEFAULT_TIMEZONE, todayIn, type RecruitMisView, type RecruitSettingsView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { StatCard } from '@/components/stat-card';
import { RecruitFilters } from '@/features/recruit/filters';
import { IntakeForm } from '@/features/recruit/settings-forms';
import { CountList } from '@/features/recruit/parts';
import { periodOf, toQuery, type Search } from '@/features/recruit/period';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/format';

const month = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function CvMisPage({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams;
  const period = periodOf(s);
  const [settings, m] = await Promise.all([
    api<RecruitSettingsView>('/recruit/settings'),
    api<RecruitMisView>(`/recruit/mis?${toQuery({ ...period, openingId: s.openingId, departmentId: s.departmentId, sourceId: s.sourceId })}`),
  ]);
  return (
    <>
      <PageHeader title="CV MIS" description="How many resumes came in, kept apart from how many people they are." />
      <RecruitFilters settings={settings} show={['openingId', 'departmentId', 'sourceId']} period={period} today={todayIn(DEFAULT_TIMEZONE)} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Resumes received" value={m.totals.resumes} icon="file" color="blue" />
        <StatCard label="Duplicate resumes" value={m.totals.duplicates} icon="note" color="orange" />
        <StatCard label="Unique candidates" value={m.totals.candidates} icon="users" color="green" />
      </div>
      <IntakeForm settings={settings} />
      <div className="mt-4 grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        <CountList title="By day" rows={[...m.resumesByDay].reverse()} label={formatDay} />
        <CountList title="By month" rows={[...m.resumesByMonth].reverse()} label={month} />
        <CountList title="By source" rows={m.resumesBySource} />
        <CountList title="By position" rows={m.resumesByPosition} />
        <CountList title="By department" rows={m.resumesByDepartment} />
      </div>
    </>
  );
}
