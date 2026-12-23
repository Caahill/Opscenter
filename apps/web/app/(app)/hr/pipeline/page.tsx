// 25 stages do not fit side by side, so they are grouped into steps with a count each; picking a stage
// lists its candidates below, where the dropdown moves them.
import { RECRUIT_STAGE_LABELS, RECRUIT_STAGES, type RecruitListView, type RecruitMisView, type RecruitSettingsView, type RecruitStage } from '@opshub/shared';
import { Card, cn, Label, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { RecruitFilters } from '@/features/recruit/filters';
import { toQuery, type Search } from '@/features/recruit/period';
import { CandidateTable } from '@/features/recruit/table';
import { api } from '@/lib/api';

const STEPS: Array<[string, RecruitStage[]]> = [
  ['New', ['RESUME_RECEIVED', 'NEEDS_REVIEW', 'PENDING_CALL', 'CONTACTED']],
  ['HR round', ['HR_SCHEDULED', 'HR_COMPLETED', 'HR_SHORTLISTED']],
  ['Technical round', ['TECH_SCHEDULED', 'TECH_COMPLETED', 'TECH_SHORTLISTED']],
  ['Task', ['TASK_ASSIGNED', 'TASK_SUBMITTED', 'TASK_EVALUATION']],
  ['Offer', ['SELECTED', 'OFFER_RELEASED', 'NEGOTIATION', 'OFFER_ACCEPTED']],
  ['Joining', ['JOINING_SCHEDULED', 'JOINED']],
  ['Out or on hold', ['ON_HOLD', 'HR_REJECTED', 'TECH_REJECTED', 'REJECTED', 'OFFER_DECLINED', 'WITHDRAWN']],
];

export default async function PipelinePage({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams;
  const { openingId, departmentId, sourceId, page } = s;
  const filters = { openingId, departmentId, sourceId };
  const [settings, mis] = await Promise.all([api<RecruitSettingsView>('/recruit/settings'), api<RecruitMisView>(`/recruit/mis?${toQuery(filters)}`)]);
  const count = new Map(mis.byStage.map((x) => [x.stage, x.count]));
  const stage = RECRUIT_STAGES.find((x) => x === s.stage) ?? RECRUIT_STAGES.find((x) => count.get(x)) ?? 'RESUME_RECEIVED';
  const list = await api<RecruitListView>(`/recruit/applications?${toQuery({ ...filters, stage, page })}`);
  return (
    <>
      <PageHeader title="Pipeline" description="Pick a stage to see who is in it. Logging calls, interviews and offers moves people by itself." />
      <RecruitFilters settings={settings} show={['openingId', 'departmentId', 'sourceId']} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {STEPS.map(([title, stages]) => (
          <Card key={title} className="p-3">
            <Label className="px-1 pb-2">{title}</Label>
            <ul className="flex flex-col gap-0.5">
              {stages.map((x) => (
                <li key={x}>
                  <Link
                    href={`/hr/pipeline?${toQuery({ ...filters, stage: x })}`}
                    aria-current={x === stage ? 'true' : undefined}
                    className={cn('flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[13px]', x === stage ? 'bg-primary text-on-primary' : count.get(x) ? 'hover:bg-surface' : 'text-muted hover:bg-surface')}
                  >
                    <span>{RECRUIT_STAGE_LABELS[x]}</span>
                    <span className="font-semibold tabular-nums">{count.get(x) ?? 0}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
      <Label className="mb-3">{RECRUIT_STAGE_LABELS[stage]}</Label>
      <CandidateTable list={list} base="/hr/pipeline" search={{ ...s, stage }} empty={{ title: 'Nobody in this stage', hint: 'Pick another stage above.' }} />
    </>
  );
}
