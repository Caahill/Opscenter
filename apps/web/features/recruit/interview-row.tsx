import { INTERVIEW_MODE_LABELS, INTERVIEW_RESULT_LABELS, INTERVIEW_ROUND_LABELS, INTERVIEW_STATUS_LABELS, type RecruitInterviewView } from '@opshub/shared';
import { Chip } from '@opshub/ui';
import Link from 'next/link';
import { formatDateTime } from '@/lib/format';
import { InterviewActions } from './actions';

const TONE = { SCHEDULED: 'neutral', CONFIRMED: 'success', RESCHEDULED: 'warning', COMPLETED: 'muted', CANCELLED: 'muted', NO_SHOW: 'danger' } as const;

export function InterviewRowView({ i, withName = false }: { i: RecruitInterviewView; withName?: boolean }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm" data-testid="interview-row">
      <div className="min-w-0 max-w-2xl">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-semibold tabular-nums">{withName ? formatDateTime(i.at).split(', ')[1] : formatDateTime(i.at)}</span>
          {withName ? (
            <Link href={`/hr/candidates/${i.candidateId}?app=${i.applicationId}`} className="font-semibold hover:text-link">
              {i.candidateName}
            </Link>
          ) : null}
          <Chip tone={TONE[i.status]}>{INTERVIEW_STATUS_LABELS[i.status]}</Chip>
          {i.result ? <Chip tone={i.result === 'SHORTLISTED' ? 'success' : i.result === 'REJECTED' ? 'danger' : 'warning'}>{INTERVIEW_RESULT_LABELS[i.result]}</Chip> : null}
        </p>
        <p className="mt-0.5 text-[13px] text-muted">
          {INTERVIEW_ROUND_LABELS[i.round]} with {i.interviewer} · {INTERVIEW_MODE_LABELS[i.mode]} · {i.durationMinutes} min{i.podName ? ` · ${i.podName}` : ''}
          {withName ? ` · ${i.position}` : ''}
        </p>
        {i.rejectionReason ? <p className="mt-1">Reason: {i.rejectionReason}</p> : null}
        {i.feedback ? <p className="mt-1 whitespace-pre-wrap">{i.feedback}</p> : null}
      </div>
      <InterviewActions interview={i} />
    </li>
  );
}
