'use client';
// Client report reminders: the PM sets a weekly or monthly report and its day; the PM and the
// project's team are reminded the day before and on the day until someone marks it sent.
import { REPORT_FREQUENCIES, REPORT_FREQUENCY_LABELS, WEEKDAY_LABELS, type ProjectDetailView, type ReportFrequency } from '@opshub/shared';
import { Button, Card, Chip, Label, NativeSelect } from '@opshub/ui';
import { useState } from 'react';
import { send, useAction } from '@/lib/client';
import { formatDate } from '@/lib/format';

const dayLabel = (freq: ReportFrequency, day: number) => (freq === 'WEEKLY' ? `every ${WEEKDAY_LABELS[day - 1]}` : `on day ${day} of each month`);

export function ReportsCard({ project, canEdit, canMarkSent }: { project: ProjectDetailView; canEdit: boolean; canMarkSent: boolean }) {
  const { run, error, busy } = useAction();
  const [editing, setEditing] = useState(false);
  const [freq, setFreq] = useState<ReportFrequency | ''>(project.reportFrequency ?? '');
  const [day, setDay] = useState(String(project.reportDay ?? 1));
  const r = project.report ?? null;
  if (!project.reportFrequency && !canEdit) return null;

  const save = async () => {
    const ok = await run(() => send('PATCH', `/projects/${project.id}`, freq ? { reportFrequency: freq, reportDay: Number(day) } : { reportFrequency: null, reportDay: null }));
    if (ok) setEditing(false);
  };
  const days = freq === 'WEEKLY' ? WEEKDAY_LABELS.map((w, i) => ({ v: i + 1, l: w })) : Array.from({ length: 31 }, (_, i) => ({ v: i + 1, l: `Day ${i + 1}` }));

  return (
    <Card id="reports" data-testid="reports-card">
      <div className="flex items-center justify-between gap-2">
        <Label>Client reports</Label>
        {canEdit && !editing ? (
          <Button variant="tertiary" onClick={() => setEditing(true)}>
            {project.reportFrequency ? 'Change' : 'Set up'}
          </Button>
        ) : null}
      </div>
      {project.reportFrequency && project.reportDay ? (
        <p className="mt-2 text-[14px]">
          {REPORT_FREQUENCY_LABELS[project.reportFrequency]}, {dayLabel(project.reportFrequency, project.reportDay)}
        </p>
      ) : (
        <p className="mt-2 text-[14px] text-muted">No regular report for this client.</p>
      )}
      {r ? (
        <div className="mt-2 grid gap-2 text-[14px]">
          <p className="flex flex-wrap items-center gap-2">
            Next due {formatDate(r.due)}
            {r.daysLeft === 0 ? <Chip tone="warning">Due today</Chip> : r.daysLeft === 1 ? <Chip tone="warning">Due tomorrow</Chip> : <Chip tone="muted">In {r.daysLeft} days</Chip>}
          </p>
          {r.missed ? (
            <p className="flex flex-wrap items-center gap-2 text-error">
              The report due {formatDate(r.missed)} is not marked sent.
              {canMarkSent ? (
                <Button variant="tertiary" disabled={busy} onClick={() => run(() => send('POST', `/projects/${project.id}/report-sent`, { due: r.missed }))}>
                  It was sent
                </Button>
              ) : null}
            </p>
          ) : null}
          {canMarkSent ? (
            <Button disabled={busy} onClick={() => run(() => send('POST', `/projects/${project.id}/report-sent`, { due: r.due }))}>
              Mark report sent
            </Button>
          ) : null}
        </div>
      ) : null}
      {editing ? (
        <div className="mt-3 grid gap-2 rounded-lg border border-border p-3">
          <label className="text-[13px] text-muted">
            Report
            <NativeSelect aria-label="Report frequency" value={freq} onChange={(e) => { setFreq(e.target.value as ReportFrequency | ''); setDay('1'); }}>
              <option value="">No regular report</option>
              {REPORT_FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {REPORT_FREQUENCY_LABELS[f]}
                </option>
              ))}
            </NativeSelect>
          </label>
          {freq ? (
            <label className="text-[13px] text-muted">
              Due
              <NativeSelect aria-label="Report day" value={day} onChange={(e) => setDay(e.target.value)}>
                {days.map((d) => (
                  <option key={d.v} value={d.v}>
                    {d.l}
                  </option>
                ))}
              </NativeSelect>
            </label>
          ) : null}
          <p className="text-[13px] text-muted">The PM and the project&apos;s team are reminded the day before and on the day.</p>
          <div className="flex gap-2">
            <Button disabled={busy} onClick={save}>
              Save
            </Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
    </Card>
  );
}
