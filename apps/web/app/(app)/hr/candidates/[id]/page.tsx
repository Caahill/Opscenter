// One candidate: who they are on top, then tabs for the position picked. The tab and position are in
// the address, so a refresh or a link lands on the same place.
import { CALL_OUTCOME_LABELS, type RecruitApplicationView, type RecruitCandidateView, type RecruitSettingsView } from '@opshub/shared';
import { Card, cn, Field, Label, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { CopyNumber, LogCall, ScheduleInterview, StageSelect } from '@/features/recruit/actions';
import { AddCandidate, AddFile, EditFields, type EditField } from '@/features/recruit/forms';
import { InterviewRowView } from '@/features/recruit/interview-row';
import type { Search } from '@/features/recruit/period';
import { api } from '@/lib/api';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';

const TABS = [
  ['basic', 'Basic details'],
  ['files', 'Resume and documents'],
  ['calls', 'Call history'],
  ['interviews', 'Interview history'],
  ['hr', 'HR feedback'],
  ['technical', 'Technical feedback'],
  ['task', 'Task details'],
  ['offer', 'Offer details'],
  ['joining', 'Joining details'],
  ['activity', 'Activity timeline'],
] as const;

const TASK: EditField[] = [
  { key: 'taskGivenOn', label: 'Task given on', type: 'date' },
  { key: 'taskDueOn', label: 'Task due on', type: 'date' },
  { key: 'taskSubmittedOn', label: 'Task submitted on', type: 'date' },
  { key: 'taskFeedback', label: 'Feedback after the task', type: 'long' },
];
const OFFER: EditField[] = [
  { key: 'decision', label: 'Decision', type: { none: 'Not decided', options: [{ value: 'SELECTED', label: 'Selected' }, { value: 'REJECTED', label: 'Rejected' }] } },
  { key: 'reason', label: 'Reason for the rejection', type: 'text', when: { key: 'decision', is: 'REJECTED' } },
  { key: 'decisionTakenOn', label: 'Decision taken on', type: 'date' },
  { key: 'decisionConveyedOn', label: 'Decision conveyed on', type: 'date' },
  { key: 'candidateConfirmed', label: 'Candidate confirmed', type: 'yesno' },
  { key: 'offerGivenOn', label: 'Offer given on', type: 'date' },
  { key: 'ctcOffered', label: 'CTC offered (INR a year)', type: 'money' },
  { key: 'offerConfirmedOn', label: 'Offer confirmed on', type: 'date' },
  { key: 'negotiation', label: 'Negotiation', type: 'long' },
];
const JOINING: EditField[] = [
  { key: 'joiningOn', label: 'Date of joining', type: 'date' },
  { key: 'agencyCharges', label: 'Agency charges (INR)', type: 'money' },
];

const initialOf = (a: RecruitApplicationView): Record<string, string | null> => ({
  openingId: a.openingId,
  sourceId: a.sourceId,
  ownerId: a.ownerId,
  nextFollowUpOn: a.nextFollowUpOn,
  taskGivenOn: a.taskGivenOn,
  taskDueOn: a.taskDueOn,
  taskSubmittedOn: a.taskSubmittedOn,
  taskFeedback: a.taskFeedback,
  decision: a.decision,
  reason: a.decision === 'REJECTED' ? a.stageReason : null,
  decisionTakenOn: a.decisionTakenOn,
  decisionConveyedOn: a.decisionConveyedOn,
  candidateConfirmed: a.candidateConfirmed === null ? null : a.candidateConfirmed ? 'yes' : 'no',
  offerGivenOn: a.offerGivenOn,
  ctcOffered: a.ctcOffered,
  offerConfirmedOn: a.offerConfirmedOn,
  negotiation: a.negotiation,
  joiningOn: a.joiningOn,
  agencyCharges: a.agencyCharges,
});

export default async function CandidatePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const [{ id }, s] = await Promise.all([params, searchParams]);
  const [c, settings] = await Promise.all([api<RecruitCandidateView>(`/recruit/candidates/${encodeURIComponent(id)}`), api<RecruitSettingsView>('/recruit/settings')]);
  const a = c.applications.find((x) => x.id === s.app) ?? c.applications[0];
  const tab = TABS.find(([k]) => k === s.tab)?.[0] ?? 'basic';
  const link = (app: string | undefined, t: string) => `/hr/candidates/${c.id}?${app ? `app=${app}&` : ''}tab=${t}`;
  // A saved change elsewhere (a logged call, a stage) must show in the open form too.
  const form = (fields: EditField[]) => (a ? <EditFields key={JSON.stringify([a.id, tab, fields.map((f) => initialOf(a)[f.key])])} path={`/recruit/applications/${a.id}`} fields={fields} initial={initialOf(a)} /> : null);

  return (
    <>
      <PageHeader
        title={c.name}
        description={<CopyNumber phone={c.phone} large />}
        actions={
          a ? (
            <>
              <LogCall applicationId={a.id} name={c.name} phone={c.phone} />
              <ScheduleInterview applicationId={a.id} name={c.name} />
              <AddCandidate settings={settings} candidateId={c.id} />
            </>
          ) : (
            <AddCandidate settings={settings} candidateId={c.id} />
          )
        }
      />
      {c.applications.length > 1 ? (
        <nav className="mb-3 flex flex-wrap gap-2 text-sm" aria-label="Positions">
          {c.applications.map((x) => (
            <Link key={x.id} href={link(x.id, tab)} aria-current={x.id === a?.id ? 'true' : undefined} className={`rounded-full border px-3 py-1 ${x.id === a?.id ? 'border-accent font-semibold' : 'border-border text-muted'}`}>
              {x.position}
            </Link>
          ))}
        </nav>
      ) : null}
      {a ? (
        <Card className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm">
            <p className="font-semibold">
              {a.position} · {a.department}
            </p>
            <p className="text-muted">
              From {a.source}, received {formatDate(a.receivedOn)}
              {a.nextFollowUpOn ? ` · follow up on ${formatDate(a.nextFollowUpOn)}` : ''}
            </p>
            {a.stageReason ? <p className="mt-1">Reason: {a.stageReason}</p> : null}
          </div>
          <StageSelect applicationId={a.id} stage={a.stage} name={c.name} className="w-full sm:w-60" />
        </Card>
      ) : null}
      <nav className="mb-4 flex flex-wrap gap-1" aria-label="Candidate">
        {TABS.map(([k, l]) => (
          <Link key={k} href={link(a?.id, k)} scroll={false} aria-current={k === tab ? 'page' : undefined} className={cn('rounded-md px-3 py-2 text-sm whitespace-nowrap', k === tab ? 'bg-surface-alt font-semibold text-body' : 'text-muted hover:text-body')}>
            {l}
          </Link>
        ))}
      </nav>

      {tab === 'basic' ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card>
            <Label className="mb-4">Candidate</Label>
            <EditFields
              key={JSON.stringify([c.name, c.phone, c.email, c.expectedCtc, c.noticePeriod])}
              path={`/recruit/candidates/${c.id}`}
              initial={{ name: c.name, phone: c.phone, email: c.email, location: c.location, currentCtc: c.currentCtc, expectedCtc: c.expectedCtc, noticePeriod: c.noticePeriod }}
              fields={[
                { key: 'name', label: 'Name', type: 'text' },
                { key: 'phone', label: 'Mobile number', type: 'text' },
                { key: 'email', label: 'Email', type: 'text' },
                { key: 'location', label: 'Location', type: 'text' },
                { key: 'currentCtc', label: 'Current CTC (INR a year)', type: 'money' },
                { key: 'expectedCtc', label: 'Expected CTC (INR a year)', type: 'money' },
                { key: 'noticePeriod', label: 'Notice period', type: 'text' },
              ]}
            />
          </Card>
          {a ? (
            <Card>
              <Label className="mb-4">Application</Label>
              {form([
                { key: 'openingId', label: 'Position', type: { options: settings.openings.map((o) => ({ value: o.id, label: o.title })) } },
                { key: 'sourceId', label: 'Source', type: { options: settings.sources.map((x) => ({ value: x.id, label: x.name })) } },
                { key: 'ownerId', label: 'HR person', type: { none: 'Nobody', options: settings.owners.map((o) => ({ value: o.id, label: o.name })) } },
                { key: 'nextFollowUpOn', label: 'Next follow-up', type: 'date' },
              ])}
              <dl className="mt-4">
                <Field label="Position open since">{a.openSince ? formatDate(a.openSince) : 'Not set'}</Field>
                {a.consultancy ? <Field label="Consultancy">{a.consultancy}</Field> : null}
              </dl>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === 'files' ? (
        <Card className="flex flex-col gap-4">
          {c.files.length === 0 ? <p className="text-sm text-muted">No resume or documents yet.</p> : null}
          <ul className="divide-y divide-border">
            {c.files.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <a href={`/api/v1/recruit/files/${f.id}`} className="font-medium text-link hover:underline">
                  {f.name}
                </a>
                <span className="text-muted">
                  {Math.max(1, Math.round(f.size / 1024))} KB, added {formatDate(f.at)}
                </span>
              </li>
            ))}
          </ul>
          <AddFile candidateId={c.id} />
        </Card>
      ) : null}

      {a && tab === 'calls' ? (
        <Card>
          {a.calls.length === 0 ? <p className="text-sm text-muted">No calls yet. Press Log call after the first one.</p> : null}
          <ul className="divide-y divide-border">
            {a.calls.map((x) => (
              <li key={x.id} className="py-3 text-sm" data-testid="call">
                <p>
                  <span className="font-semibold">{CALL_OUTCOME_LABELS[x.outcome]}</span>
                  <span className="text-muted">
                    {' '}
                    · {formatDateTime(x.calledAt)}
                    {x.byName ? ` · ${x.byName}` : ''}
                  </span>
                </p>
                <p className="text-[13px] text-muted">
                  {[
                    x.interest ? `Interest: ${x.interest.toLowerCase()}` : '',
                    x.expectedCtc ? `Expects ${formatMoney(x.expectedCtc, a.currency)}` : '',
                    x.noticePeriod ? `Notice: ${x.noticePeriod}` : '',
                    x.nextFollowUpOn ? `Follow up ${formatDate(x.nextFollowUpOn)}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {x.notes ? <p className="mt-1 whitespace-pre-wrap">{x.notes}</p> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {a && (tab === 'interviews' || tab === 'hr' || tab === 'technical') ? <Interviews rows={a.interviews.filter((i) => tab === 'interviews' || i.round === (tab === 'hr' ? 'HR' : 'TECHNICAL'))} /> : null}
      {a && tab === 'task' ? <Card>{form(TASK)}</Card> : null}
      {a && tab === 'offer' ? <Card>{form(OFFER)}</Card> : null}
      {a && tab === 'joining' ? <Card>{form(JOINING)}</Card> : null}

      {a && tab === 'activity' ? (
        <Card>
          <ul className="divide-y divide-border">
            {a.events.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>{e.text}</span>
                <span className="text-muted">
                  {formatDateTime(e.at)}
                  {e.byName ? ` · ${e.byName}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}

function Interviews({ rows }: { rows: RecruitApplicationView['interviews'] }) {
  return (
    <Card>
      {rows.length === 0 ? <p className="text-sm text-muted">No interviews here yet. Press Schedule interview to add one.</p> : null}
      <ul className="divide-y divide-border">
        {rows.map((i) => (
          <InterviewRowView key={i.id} i={i} />
        ))}
      </ul>
    </Card>
  );
}
