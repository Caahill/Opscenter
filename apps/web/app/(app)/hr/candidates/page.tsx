import type { PossibleDuplicateView, RecruitListView, RecruitSettingsView } from '@opshub/shared';
import { buttonVariants, Card, Label, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { RecruitFilters } from '@/features/recruit/filters';
import { StageChip } from '@/features/recruit/parts';
import { toQuery, type Search } from '@/features/recruit/period';
import { CandidateTable } from '@/features/recruit/table';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';

export default async function CandidatesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams;
  if (s.view === 'duplicates') return <Duplicates rows={await api<PossibleDuplicateView[]>('/recruit/duplicates')} />;
  const { q, openingId, departmentId, sourceId, stage, ownerId, page } = s;
  const [settings, list] = await Promise.all([
    api<RecruitSettingsView>('/recruit/settings'),
    api<RecruitListView>(`/recruit/applications?${toQuery({ q, openingId, departmentId, sourceId, stage, ownerId, page })}`),
  ]);
  return (
    <>
      <PageHeader
        title="Candidates"
        description="Everyone, one row for each position they applied for."
        actions={
          <Link href="/hr/candidates?view=duplicates" className={buttonVariants({ variant: 'tertiary' })}>
            Possible duplicates
          </Link>
        }
      />
      <RecruitFilters settings={settings} show={['openingId', 'departmentId', 'sourceId', 'stage', 'ownerId']} search />
      <CandidateTable list={list} base="/hr/candidates" search={s} empty={{ title: 'No candidates found', hint: 'Clear the filters, press Add candidate, or import a file.' }} />
    </>
  );
}

function Duplicates({ rows }: { rows: PossibleDuplicateView[] }) {
  return (
    <>
      <PageHeader title="Possible duplicates" description="Same name, different mobile number. Open them to see if it is one person with two phones." />
      {rows.length === 0 ? <Card className="text-sm text-muted">No two candidates share a name.</Card> : null}
      <div className="flex flex-col gap-3">
        {rows.map((r) => (
          <Card key={r.people[0]?.candidateId}>
            <Label>{r.name}</Label>
            <ul className="mt-2 divide-y divide-border">
              {r.people.map((p) => (
                <li key={p.candidateId} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <Link href={`/hr/candidates/${p.candidateId}`} className="font-medium text-link hover:underline">
                    {p.phoneLast4 ? `Mobile ending ${p.phoneLast4}` : 'No mobile number'}
                  </Link>
                  <span className="text-muted">
                    {p.position ?? 'No position'}, added {formatDate(p.addedOn)}
                  </span>
                  {p.stage ? <StageChip stage={p.stage} /> : null}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
