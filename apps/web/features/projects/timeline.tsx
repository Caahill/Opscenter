'use client';
// Client timeline (PRD 1.1): the PM picks how many days the project should take; the stages are
// spread over it week by week. The PM can also set the days per stage, and move a stage earlier or
// later (the order is the order the work is done in, 28 Dec 2026).
import { spread, TIMELINE_LENGTHS, timelineStages, type ProjectDetailView } from '@opshub/shared';
import { Button, Card, Chip, Input, Label, NativeSelect } from '@opshub/ui';
import { useState } from 'react';
import { send, useAction } from '@/lib/client';
import { formatDate } from '@/lib/format';
import { Icon } from '@/components/icons';

const short = (d: string) => formatDate(d).replace(/ \d{4}$/, '');

export function Timeline({ project, canEdit }: { project: ProjectDetailView; canEdit: boolean }) {
  const t = project.timeline ?? null;
  const stages = timelineStages(project.stages ?? []);
  const { run, error, busy } = useAction();
  const [editing, setEditing] = useState(false);
  const [length, setLength] = useState(String(project.timelineDays ?? 30));
  const [perStage, setPerStage] = useState<Record<string, string>>(() =>
    Object.fromEntries(stages.map((s) => [s.id, String(t?.stages.find((x) => x.stageId === s.id)?.days ?? s.slaDays ?? 0)])),
  );
  const [custom, setCustom] = useState(Boolean(t?.custom));
  // Order of work: the saved order when there is one, else the pipeline order.
  const pipelineOrder = stages.map((s) => s.id);
  const [order, setOrder] = useState<string[]>(() => {
    const saved = t?.custom ? t.stages.map((s) => s.stageId).filter((id) => pipelineOrder.includes(id)) : [];
    return [...saved, ...pipelineOrder.filter((id) => !saved.includes(id))];
  });
  const byId = new Map(stages.map((s) => [s.id, s]));
  const ordered = order.map((id) => byId.get(id)).filter((s): s is (typeof stages)[number] => Boolean(s));
  const reordered = order.some((id, i) => id !== pipelineOrder[i]);
  const move = (i: number, by: -1 | 1) =>
    setOrder((o) => {
      const j = i + by;
      if (j < 0 || j >= o.length) return o;
      const next = [...o];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  const arrows = (i: number, name: string) => (
    <span className="flex shrink-0 gap-1">
      <Button type="button" variant="ghost" size="icon" className="size-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${name} earlier`}>
        <Icon name="chevron" size={15} className="-rotate-90" />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="size-7" disabled={i === ordered.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${name} later`}>
        <Icon name="chevron" size={15} className="rotate-90" />
      </Button>
    </span>
  );
  const patch = async (body: Record<string, unknown>) => {
    const ok = await run(() => send('PATCH', `/projects/${project.id}`, body));
    if (ok) setEditing(false);
  };
  const customTotal = Object.values(perStage).reduce((n, v) => n + (Number(v) || 0), 0);

  if (!stages.length) return null;
  if (!t && !canEdit) return null;

  return (
    <Card data-testid="timeline">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>Timeline</Label>
        <span className="flex items-center gap-2 text-[14px] text-muted">
          {t ? (
            <>
              {t.days} days · {short(t.start)} to {formatDate(t.end)}
              {t.late ? <Chip tone="danger">Running late</Chip> : <Chip tone="success">On time</Chip>}
            </>
          ) : (
            'No timeline yet'
          )}
          {canEdit && !editing ? (
            <Button variant="tertiary" onClick={() => setEditing(true)}>
              {t ? 'Change' : 'Set timeline'}
            </Button>
          ) : null}
        </span>
      </div>

      {editing ? (
        <div className="mt-3 grid gap-3 rounded-lg border border-border p-3">
          <div className="flex flex-wrap gap-2">
            <Button variant={!custom ? 'primary' : 'tertiary'} onClick={() => setCustom(false)}>
              Pick a length
            </Button>
            <Button variant={custom ? 'primary' : 'tertiary'} onClick={() => setCustom(true)}>
              Set days per stage
            </Button>
          </div>
          {!custom ? (
            <label className="grid gap-1 text-[13px] text-muted">
              How long should this project take?
              <span className="flex gap-2">
                <NativeSelect aria-label="Timeline length" value={TIMELINE_LENGTHS.includes(Number(length) as never) ? length : 'other'} onChange={(e) => setLength(e.target.value === 'other' ? '45' : e.target.value)}>
                  {TIMELINE_LENGTHS.map((d) => (
                    <option key={d} value={d}>
                      {d} days
                    </option>
                  ))}
                  <option value="other">Other</option>
                </NativeSelect>
                {!TIMELINE_LENGTHS.includes(Number(length) as never) ? (
                  <Input aria-label="Days" type="number" min={1} max={365} value={length} onChange={(e) => setLength(e.target.value)} className="w-24" />
                ) : null}
              </span>
              <span>Stages are spread by their usual days (set in Pipelines).</span>
            </label>
          ) : null}
          {!custom ? (
            <div className="grid gap-1">
              <p className="text-[13px] text-muted">Order of work. Move a stage up to do it first.</p>
              <ol className="grid gap-1">
                {ordered.map((s, i) => (
                  <li key={s.id} className="flex items-center gap-2 text-[14px]">
                    {arrows(i, s.name)}
                    <span>
                      {i + 1}. {s.name}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <div className="grid gap-2">
              <p className="text-[13px] text-muted">Order of work. Move a stage up to do it first.</p>
              {ordered.map((s, i) => (
                <label key={s.id} className="flex items-center justify-between gap-2 text-[14px]">
                  <span className="flex items-center gap-2">
                    {arrows(i, s.name)}
                    {i + 1}. {s.name}
                  </span>
                  <span className="flex items-center gap-1 text-muted">
                    <Input aria-label={`Days for ${s.name}`} type="number" min={0} max={365} className="w-20" value={perStage[s.id] ?? '0'} onChange={(e) => setPerStage({ ...perStage, [s.id]: e.target.value })} />
                    days
                  </span>
                </label>
              ))}
              <p className="text-[13px] text-muted">Total: {customTotal} days. Use 0 for a stage this client does not need.</p>
            </div>
          )}
          <div className="flex gap-2">
            <Button
              disabled={busy || (custom ? customTotal < 1 : !(Number(length) >= 1))}
              onClick={() =>
                patch(
                  custom
                    ? { timelinePlan: ordered.map((s) => ({ stageId: s.id, days: Math.max(0, Math.floor(Number(perStage[s.id]) || 0)) })) }
                    : reordered
                      ? // A new order needs a plan: the length is spread by usual days, in that order.
                        { timelinePlan: ((d) => ordered.map((s, i) => ({ stageId: s.id, days: d[i]! })))(spread(Math.floor(Number(length)), ordered.map((x) => x.slaDays ?? 0))) }
                      : { timelineDays: Math.floor(Number(length)), timelinePlan: null },
                )
              }
            >
              Save timeline
            </Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            {t ? (
              <Button variant="ghost" disabled={busy} onClick={() => patch({ timelineDays: null, timelinePlan: null })}>
                Remove
              </Button>
            ) : null}
          </div>
          {error ? <p className="text-[14px] text-error">{error}</p> : null}
        </div>
      ) : null}

      {t ? (
        <>
          <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {t.weeks.map((w) => (
              <li key={w.week} className={`rounded-lg border p-3 ${w.isThisWeek ? 'border-accent bg-surface-alt' : 'border-border'}`}>
                <p className="text-[13px] text-muted">
                  Week {w.week} · {short(w.start)} to {short(w.end)}
                  {w.isThisWeek ? <span className="ml-1 font-semibold text-accent">This week</span> : null}
                </p>
                <p className="mt-1 font-medium">{w.stages.join(', ') || 'Nothing planned'}</p>
              </li>
            ))}
          </ol>
          <ul className="mt-3 divide-y divide-border text-[14px]">
            {t.stages
              .filter((s) => s.days > 0)
              .map((s) => (
                <li key={s.stageId} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span className={s.state === 'DONE' ? 'text-muted line-through' : s.state === 'CURRENT' ? 'font-semibold' : ''}>{s.name}</span>
                  <span className="flex items-center gap-2 text-muted">
                    {s.days} {s.days === 1 ? 'day' : 'days'} · {short(s.start!)} to {short(s.end!)}
                    {s.state === 'CURRENT' ? s.late ? <Chip tone="danger">Late</Chip> : <Chip tone="accent">Now</Chip> : null}
                    {s.state === 'DONE' ? <Chip tone="muted">Done</Chip> : null}
                  </span>
                </li>
              ))}
          </ul>
        </>
      ) : null}
    </Card>
  );
}
