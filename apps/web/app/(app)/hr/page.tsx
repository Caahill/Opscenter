import { DEFAULT_TIMEZONE, RECRUIT_TOTAL_LABELS, todayIn, type RecruitMisView, type RecruitReminderView, type RecruitSettingsView, type RecruitTotal } from '@opshub/shared';
import { Card, Label, PageHeader } from '@opshub/ui';
import type { IconName } from '@/components/icons';
import { StatCard, type StatColor } from '@/components/stat-card';
import { ReminderList } from '@/features/recruit/actions';
import { RecruitFilters } from '@/features/recruit/filters';
import { CountList, FunnelTable } from '@/features/recruit/parts';
import { periodOf, toQuery, type Search } from '@/features/recruit/period';
import { api } from '@/lib/api';

const CARDS: Array<[RecruitTotal, IconName, StatColor, string?]> = [
  ['resumes', 'file', 'blue', '/hr/cv-mis'],
  ['candidates', 'users', 'blue', '/hr/candidates'],
  ['contacted', 'chat', 'purple'],
  ['callsPending', 'clock', 'orange', '/hr/calling'],
  ['hrScheduled', 'calendar', 'purple', '/hr/interviews'],
  ['hrShortlisted', 'check', 'green'],
  ['techScheduled', 'calendar', 'purple', '/hr/interviews'],
  ['techShortlisted', 'check', 'green'],
  ['tasksAssigned', 'tasks', 'blue'],
  ['offers', 'mail', 'green'],
  ['joined', 'users', 'green'],
  ['rejected', 'alert', 'grey'],
];

export default async function RecruitDashboard({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams;
  const period = periodOf(s);
  const [settings, mis, reminders] = await Promise.all([
    api<RecruitSettingsView>('/recruit/settings'),
    api<RecruitMisView>(`/recruit/mis?${toQuery({ ...period, openingId: s.openingId, departmentId: s.departmentId, sourceId: s.sourceId, stage: s.stage })}`),
    api<RecruitReminderView[]>('/recruit/reminders'),
  ]);
  return (
    <>
      <PageHeader title="Recruitment" description="What needs doing today, and how hiring is going." />
      <Card className="mb-6">
        <Label className="mb-3">Reminders</Label>
        <ReminderList rows={reminders} />
      </Card>
      <RecruitFilters settings={settings} show={['openingId', 'departmentId', 'sourceId', 'stage']} period={period} today={todayIn(DEFAULT_TIMEZONE)} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {CARDS.map(([key, icon, color, href]) => (
          <StatCard key={key} label={RECRUIT_TOTAL_LABELS[key]} value={mis.totals[key]} icon={icon} color={mis.totals[key] ? color : 'grey'} href={href} testId={`total-${key}`} />
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_2fr]">
        <CountList title="Resumes by source" rows={mis.resumesBySource} limit={10} />
        <FunnelTable title="Progress by position" rows={mis.byPosition} hint="Candidates received in this period, and how far they are now." />
      </div>
    </>
  );
}
