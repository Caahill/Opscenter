'use client';
// Everything HR does to a candidate from any screen: copy the number, log a call, change the stage,
// set up an interview, work through reminders.
import {
  CALL_OUTCOME_LABELS,
  CALL_OUTCOMES,
  INTERVIEW_MODE_LABELS,
  INTERVIEW_MODES,
  INTERVIEW_RESULT_LABELS,
  INTERVIEW_RESULTS,
  INTERVIEW_ROUND_LABELS,
  INTERVIEW_ROUNDS,
  RECRUIT_NEEDS_REASON,
  RECRUIT_REMINDER_LABELS,
  RECRUIT_STAGE_LABELS,
  RECRUIT_STAGES,
  type InterviewMode,
  type InterviewResult,
  type RecruitInterviewView,
  type RecruitReminderView,
  type RecruitStage,
} from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FieldLabel, Input, NativeSelect, Textarea } from '@opshub/ui';
import Link from 'next/link';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { send, useAction } from '@/lib/client';
import { PodPicker } from '@/features/pods/pod-picker';
import { formatDay } from '@/lib/format';

export const ErrorLine = ({ children }: { children: ReactNode }) => (children ? <p role="alert" className="text-sm text-error">{children}</p> : null);

export function Labelled({ label, children, className = '' }: { label: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children(id)}
    </div>
  );
}

/** Form values as an object, without the empty ones. */
export function valuesOf(e: FormEvent<HTMLFormElement>): Record<string, string> {
  e.preventDefault();
  return Object.fromEntries([...new FormData(e.currentTarget)].flatMap(([k, v]) => (typeof v === 'string' && v.trim() ? [[k, v.trim()]] : [])));
}
/** Staff work in India, so times picked here are IST. */
export const istTime = (local: string) => `${local}:00+05:30`;
const amount = (s: string | undefined) => s?.replace(/,/g, '');

/** The number, large, with Copy: calls are made from the phone or the dialer app. */
export function CopyNumber({ phone, large = false }: { phone: string | null; large?: boolean }) {
  const [said, setSaid] = useState<'Copy' | 'Copied' | 'Select it'>('Copy');
  if (!phone) return <span className="text-sm text-muted">No mobile number</span>;
  const shown = phone.startsWith('+91') ? `${phone.slice(3, 8)} ${phone.slice(8)}` : phone;
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className={`font-semibold text-body tabular-nums select-all ${large ? 'text-xl' : 'text-[15px]'}`}>{shown}</span>
      <Button
        variant="tertiary"
        size="sm"
        aria-label={`Copy number ${shown}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(phone.startsWith('+91') ? phone.slice(3) : phone);
            setSaid('Copied');
          } catch {
            setSaid('Select it');
          }
          setTimeout(() => setSaid('Copy'), 1500);
        }}
      >
        {said}
      </Button>
    </span>
  );
}

export function LogCall({ applicationId, name, phone, small = false }: { applicationId: string; name: string; phone: string | null; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState('');
  const { run, busy, error, setError } = useAction();
  const save = async (e: FormEvent<HTMLFormElement>) => {
    const v = valuesOf(e);
    if (!outcome) return setError('Pick what happened on the call');
    if (outcome === 'CALL_BACK' && !v.nextFollowUpOn) return setError('Pick the day to call back');
    const done = await run(() => send('POST', `/recruit/applications/${applicationId}/calls`, { ...v, expectedCtc: amount(v.expectedCtc), outcome }));
    if (done) setOpen(false);
  };
  return (
    <>
      <Button
        size={small ? 'sm' : 'default'}
        onClick={() => {
          setOutcome('');
          setError(null);
          setOpen(true);
        }}
      >
        Log call
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Call with {name}</DialogTitle>
            <DialogDescription asChild>
              <div>
                <CopyNumber phone={phone} large />
              </div>
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="flex flex-col gap-4">
            <div role="group" aria-label="What happened" className="flex flex-wrap gap-2">
              {CALL_OUTCOMES.filter((o) => o !== 'NOT_CALLED').map((o) => (
                <Button key={o} type="button" size="sm" variant={outcome === o ? 'primary' : 'tertiary'} aria-pressed={outcome === o} onClick={() => setOutcome(o)}>
                  {CALL_OUTCOME_LABELS[o]}
                </Button>
              ))}
            </div>
            <Labelled label={outcome === 'CALL_BACK' ? 'Call back on' : 'Next follow-up (optional)'}>{(id) => <Input id={id} name="nextFollowUpOn" type="date" />}</Labelled>
            <Labelled label="Notes (optional)">{(id) => <Textarea id={id} name="notes" maxLength={4000} />}</Labelled>
            <div className="grid gap-3 sm:grid-cols-3">
              <Labelled label="Interest">
                {(id) => (
                  <NativeSelect id={id} name="interest" defaultValue="">
                    <option value="">Not asked</option>
                    <option value="HIGH">High</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="LOW">Low</option>
                  </NativeSelect>
                )}
              </Labelled>
              <Labelled label="Expected CTC (INR)">{(id) => <Input id={id} name="expectedCtc" inputMode="decimal" placeholder="450000" />}</Labelled>
              <Labelled label="Notice period">{(id) => <Input id={id} name="noticePeriod" maxLength={200} placeholder="30 days" />}</Labelled>
            </div>
            <ErrorLine>{error}</ErrorLine>
            <DialogFooter>
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving...' : 'Save call'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The stage as a dropdown; asks why when someone is rejected, withdrawn or put on hold. */
export function StageSelect({ applicationId, stage, name, className }: { applicationId: string; stage: RecruitStage; name: string; className?: string }) {
  const [asking, setAsking] = useState<RecruitStage | null>(null);
  const { run, busy, error, setError } = useAction();
  const set = (to: RecruitStage, reason?: string) => run(() => send('POST', `/recruit/applications/${applicationId}/stage`, { stage: to, reason }));
  return (
    <div className={className}>
      <NativeSelect
        aria-label={`Stage of ${name}`}
        value={stage}
        disabled={busy}
        onChange={(e) => {
          const to = e.target.value as RecruitStage;
          setError(null);
          if (RECRUIT_NEEDS_REASON.includes(to)) setAsking(to);
          else void set(to);
        }}
      >
        {RECRUIT_STAGES.map((s) => (
          <option key={s} value={s}>
            {RECRUIT_STAGE_LABELS[s]}
          </option>
        ))}
      </NativeSelect>
      {asking ? null : <ErrorLine>{error}</ErrorLine>}
      <Dialog open={asking !== null} onOpenChange={(o) => (o ? null : setAsking(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{asking ? RECRUIT_STAGE_LABELS[asking] : ''}</DialogTitle>
            <DialogDescription>Why is {name} moving to this stage?</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              const { reason } = valuesOf(e);
              if (!reason) return setError('Give a reason');
              if (asking && (await set(asking, reason))) setAsking(null);
            }}
          >
            <Textarea name="reason" aria-label="Reason" maxLength={500} autoFocus />
            <ErrorLine>{error}</ErrorLine>
            <DialogFooter>
              <Button type="submit" disabled={busy}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Interview lengths offered; the pod is booked for this long (PRD 9). */
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240] as const;
const lengthLabel = (m: number) => (m < 60 ? `${m} minutes` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m === 60 ? '1 hour' : `${m / 60} hours`);

function LengthSelect({ id, value, onChange }: { id: string; value: number; onChange: (m: number) => void }) {
  return (
    <NativeSelect id={id} name="durationMinutes" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {LENGTHS.map((m) => (
        <option key={m} value={m}>
          {lengthLabel(m)}
        </option>
      ))}
    </NativeSelect>
  );
}

export function ScheduleInterview({ applicationId, name }: { applicationId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const { run, busy, error, setError } = useAction();
  const [at, setAt] = useState('');
  const [mode, setMode] = useState<InterviewMode>(INTERVIEW_MODES[0]);
  const [minutes, setMinutes] = useState(60);
  const [pod, setPod] = useState('');
  return (
    <>
      <Button
        variant="tertiary"
        size="default"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        Schedule interview
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Interview with {name}</DialogTitle>
            <DialogDescription>The stage moves by itself for the HR and technical rounds.</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              const v = valuesOf(e);
              if (!v.at || !v.interviewer) return setError('Pick the date and time, and who takes the interview');
              const body = { ...v, at: istTime(v.at!), durationMinutes: minutes, podSpaceId: mode === 'IN_OFFICE' && pod ? pod : null };
              if (await run(() => send('POST', `/recruit/applications/${applicationId}/interviews`, body))) setOpen(false);
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Labelled label="Round">{(id) => <Options id={id} name="round" values={INTERVIEW_ROUNDS} labels={INTERVIEW_ROUND_LABELS} />}</Labelled>
              <Labelled label="Date and time (IST)">{(id) => <Input id={id} name="at" type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} />}</Labelled>
              <Labelled label="Interviewer">{(id) => <Input id={id} name="interviewer" maxLength={120} required />}</Labelled>
              <Labelled label="How">
                {(id) => (
                  <NativeSelect id={id} name="mode" value={mode} onChange={(e) => setMode(e.target.value as InterviewMode)}>
                    {INTERVIEW_MODES.map((m) => (
                      <option key={m} value={m}>
                        {INTERVIEW_MODE_LABELS[m]}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </Labelled>
              <Labelled label="Length">{(id) => <LengthSelect id={id} value={minutes} onChange={setMinutes} />}</Labelled>
              {mode === 'IN_OFFICE' ? <Labelled label="Pod">{(id) => <PodPicker id={id} at={at} minutes={minutes} value={pod} onChange={setPod} />}</Labelled> : null}
            </div>
            <ErrorLine>{error}</ErrorLine>
            <DialogFooter>
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving...' : 'Schedule'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Options<T extends string>({ id, name, values, labels, defaultValue }: { id: string; name: string; values: readonly T[]; labels: Record<T, string>; defaultValue?: string }) {
  return (
    <NativeSelect id={id} name={name} defaultValue={defaultValue}>
      {values.map((v) => (
        <option key={v} value={v}>
          {labels[v]}
        </option>
      ))}
    </NativeSelect>
  );
}

/** Confirm, enter the result, move it, or mark a no show. */
export function InterviewActions({ interview: i }: { interview: RecruitInterviewView }) {
  const [open, setOpen] = useState<'result' | 'move' | null>(null);
  const [result, setResult] = useState<InterviewResult | ''>('');
  const { run, busy, error, setError } = useAction();
  const [at, setAt] = useState('');
  const [minutes, setMinutes] = useState(i.durationMinutes);
  const [pod, setPod] = useState(i.podSpaceId ?? '');
  const save = (body: object) => run(() => send('PATCH', `/recruit/interviews/${i.id}`, body));
  const show = (what: 'result' | 'move') => {
    setError(null);
    setResult(i.result ?? '');
    setAt('');
    setMinutes(i.durationMinutes);
    setPod(i.podSpaceId ?? '');
    setOpen(what);
  };
  const waiting = i.status === 'SCHEDULED' || i.status === 'RESCHEDULED' || i.status === 'CONFIRMED';
  return (
    <div className="flex flex-wrap items-center gap-2">
      {waiting && i.status !== 'CONFIRMED' ? (
        <Button variant="tertiary" disabled={busy} onClick={() => save({ status: 'CONFIRMED' })}>
          Confirm
        </Button>
      ) : null}
      <Button size="sm" variant={waiting ? 'primary' : 'tertiary'} onClick={() => show('result')}>
        {i.status === 'COMPLETED' && (i.result || i.feedback) ? 'Edit feedback' : 'Add feedback'}
      </Button>
      {i.status === 'COMPLETED' ? null : (
        <Button variant="tertiary" onClick={() => show('move')}>
          {waiting ? 'Move' : 'Schedule again'}
        </Button>
      )}
      {waiting ? (
        <>
          <Button variant="tertiary" disabled={busy} onClick={() => save({ status: 'NO_SHOW' })}>
            No show
          </Button>
          <Button variant="tertiary" disabled={busy} onClick={() => save({ status: 'CANCELLED' })}>
            Cancel interview
          </Button>
        </>
      ) : null}
      {open ? null : <ErrorLine>{error}</ErrorLine>}
      <Dialog open={open !== null} onOpenChange={(o) => (o ? null : setOpen(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{open === 'move' ? 'New time' : `${INTERVIEW_ROUND_LABELS[i.round]} feedback`}</DialogTitle>
            <DialogDescription>
              {i.candidateName}, with {i.interviewer}
            </DialogDescription>
          </DialogHeader>
          {open === 'move' ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={async (e) => {
                const v = valuesOf(e);
                if (!v.at) return setError('Pick the date and time');
                const podChange = i.mode === 'IN_OFFICE' ? { podSpaceId: pod || null } : {};
                if (await save({ at: istTime(v.at), durationMinutes: minutes, status: 'RESCHEDULED', ...podChange, ...(v.interviewer ? { interviewer: v.interviewer } : {}) })) setOpen(null);
              }}
            >
              <Labelled label="Date and time (IST)">{(id) => <Input id={id} name="at" type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} />}</Labelled>
              <Labelled label="Length">{(id) => <LengthSelect id={id} value={minutes} onChange={setMinutes} />}</Labelled>
              {i.mode === 'IN_OFFICE' ? <Labelled label="Pod">{(id) => <PodPicker id={id} at={at} minutes={minutes} value={pod} onChange={setPod} except={i.id} />}</Labelled> : null}
              <Labelled label="Interviewer">{(id) => <Input id={id} name="interviewer" defaultValue={i.interviewer} maxLength={120} />}</Labelled>
              <ErrorLine>{error}</ErrorLine>
              <DialogFooter>
                <Button type="submit" disabled={busy}>
                  Save
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={async (e) => {
                const v = valuesOf(e);
                const needsReason = result === 'REJECTED' || result === 'ON_HOLD';
                if (needsReason && !v.rejectionReason) return setError('Give a reason');
                if (await save({ status: 'COMPLETED', feedback: v.feedback ?? null, result: result || null, ...(needsReason ? { rejectionReason: v.rejectionReason } : {}) })) setOpen(null);
              }}
            >
              <div role="group" aria-label="Result" className="flex flex-wrap gap-2">
                {INTERVIEW_RESULTS.map((r) => (
                  <Button key={r} type="button" size="sm" variant={result === r ? 'primary' : 'tertiary'} aria-pressed={result === r} onClick={() => setResult(result === r ? '' : r)}>
                    {INTERVIEW_RESULT_LABELS[r]}
                  </Button>
                ))}
              </div>
              {result === 'REJECTED' || result === 'ON_HOLD' ? (
                <Labelled label="Reason">{(id) => <Input id={id} name="rejectionReason" defaultValue={i.rejectionReason ?? ''} maxLength={500} />}</Labelled>
              ) : null}
              <Labelled label="Feedback">{(id) => <Textarea id={id} name="feedback" defaultValue={i.feedback ?? ''} maxLength={4000} />}</Labelled>
              <ErrorLine>{error}</ErrorLine>
              <DialogFooter>
                <Button type="submit" disabled={busy}>
                  Save feedback
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const WHEN = [
  ['OVERDUE', 'Overdue'],
  ['TODAY', 'Today'],
  ['UPCOMING', 'Upcoming'],
] as const;

export function ReminderList({ rows }: { rows: RecruitReminderView[] }) {
  const [when, setWhen] = useState<RecruitReminderView['when']>(rows.some((r) => r.when === 'TODAY') || !rows.some((r) => r.when === 'OVERDUE') ? 'TODAY' : 'OVERDUE');
  const [moving, setMoving] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const { run, busy, error } = useAction();
  const mine = rows.filter((r) => r.when === when);
  const act = async (r: RecruitReminderView, until?: string) => {
    if (await run(() => send('POST', '/recruit/reminders', { applicationId: r.applicationId, kind: r.kind, anchor: r.anchor, until }))) setMoving(null);
  };
  return (
    <div>
      <div role="group" aria-label="Reminders" className="mb-3 flex flex-wrap gap-2">
        {WHEN.map(([k, l]) => (
          <Button key={k} size="sm" variant={when === k ? 'primary' : 'tertiary'} aria-pressed={when === k} onClick={() => setWhen(k)}>
            {l} ({rows.filter((r) => r.when === k).length})
          </Button>
        ))}
      </div>
      <ErrorLine>{error}</ErrorLine>
      {mine.length === 0 ? <p className="py-3 text-sm text-muted">Nothing here.</p> : null}
      <ul className="divide-y divide-border">
        {mine.slice(0, all ? undefined : 10).map((r) => {
          const key = `${r.applicationId}:${r.kind}:${r.anchor}`;
          return (
            <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm" data-testid="reminder">
              <div className="min-w-0">
                <Link href={`/hr/candidates/${r.candidateId}?app=${r.applicationId}`} className="font-semibold hover:text-link">
                  {r.candidateName}
                </Link>
                <span className="text-muted"> · {r.position}</span>
                <p className="text-[13px] text-muted">
                  {RECRUIT_REMINDER_LABELS[r.kind]}, {formatDay(r.dueOn)}
                  {r.ownerName ? ` · ${r.ownerName}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {moving === key ? (
                  <Input type="date" autoFocus aria-label="Move to" className="w-auto" onChange={(e) => (e.target.value.length === 10 && e.target.value >= '2020' ? void act(r, e.target.value) : null)} />
                ) : (
                  <Button variant="tertiary" onClick={() => setMoving(key)}>
                    Move
                  </Button>
                )}
                <Button variant="tertiary" disabled={busy} onClick={() => act(r)}>
                  <Icon name="check" size={14} /> Done
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {mine.length > 10 ? (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${mine.length}`}
        </Button>
      ) : null}
    </div>
  );
}


