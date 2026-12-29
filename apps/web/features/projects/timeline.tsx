'use client';
// Client timeline (PRD 1.1): the PM picks how many days the project should take; the stages are
// spread over it week by week. The PM can also set the days per stage, and drag a stage to change the
// order the work is done in (28 Dec 2026).
import { TIMELINE_LENGTHS, timelineStages, type ProjectDetailView } from '@opshub/shared';
import { Button, Card, Chip, Input, Label, NativeSelect } from '@opshub/ui';
import { useState } from 'react';
import { send, useAction } from '@/lib/client';
import { formatDate } from '@/lib/format';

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
  const patch = async (body: Record<string, unknown>) => {
    const ok = await run(() => send('PATCH', `/projects/${project.id}`, body));
    if (ok) setEditing(false);
  };
  const customTotal = Object.values(perStage).reduce((n, v) => n + (Number(v) || 0), 0);
  // Keep the saved order of work when days are changed.
  const rank = new Map((t?.stages ?? []).map((s, i) => [s.stageId, i]));
  const inOrder = [...stages].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
  // Drag a stage onto another to put it in that place; saved straight away.
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const drop = (targetId: string | null) => {
    const from = dragId;
    setDragId(null);
    setOverId(null);
    if (!t || !from || !targetId || from === targetId) return;
    const list = t.stages.filter((s) => s.stageId !== from);
    const moved = t.stages.find((s) => s.stageId === from)!;
    const fromIdx = t.stages.findIndex((s) => s.stageId === from);
    const toIdx = t.stages.findIndex((s) => s.stageId === targetId);
    // Dropping on a row below puts it after that row; on a row above, before it.
    const at = list.findIndex((s) => s.stageId === targetId) + (toIdx > fromIdx ? 1 : 0);
    list.splice(at, 0, moved);
    void run(() => send('PATCH', `/projects/${project.id}`, { timelinePlan: list.map((s) => ({ stageId: s.stageId, days: s.days })) }));
  };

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
          ) : (
            <div className="grid gap-2">
              {stages.map((s) => (
                <label key={s.id} className="flex items-center justify-between gap-2 text-[14px]">
                  <span>{s.name}</span>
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
                    ? { timelinePlan: inOrder.map((s) => ({ stageId: s.id, days: Math.max(0, Math.floor(Number(perStage[s.id]) || 0)) })) }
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
          {canEdit ? <p className="mt-3 text-[13px] text-muted">Drag a stage up or down to change the order of work.</p> : null}
          <ul className="mt-1 divide-y divide-border text-[14px]">
            {t.stages
              .filter((s) => s.days > 0)
              .map((s) => (
                <li
                  key={s.stageId}
                  data-stage={s.stageId}
                  // Pointer events (not HTML drag and drop) so it works with a mouse, a touchpad and touch.
                  onPointerDown={(e) => {
                    if (!canEdit || busy || e.button !== 0) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDragId(s.stageId);
                    setOverId(s.stageId);
                  }}
                  onPointerMove={(e) => {
                    if (!dragId) return;
                    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-stage]');
                    if (row?.dataset.stage) setOverId(row.dataset.stage);
                  }}
                  onPointerUp={() => drop(overId)}
                  onPointerCancel={() => {
                    setDragId(null);
                    setOverId(null);
                  }}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded py-1.5 ${canEdit ? `touch-none select-none ${dragId ? 'cursor-grabbing' : 'cursor-grab'}` : ''} ${dragId === s.stageId ? 'opacity-40' : ''} ${dragId && overId === s.stageId && dragId !== s.stageId ? 'bg-surface-alt ring-1 ring-accent' : ''}`}
                >
                  <span className="flex items-center gap-2">
                    {canEdit ? (
                      <span aria-hidden className="select-none text-muted">
                        ⋮⋮
                      </span>
                    ) : null}
                    <span className={s.state === 'DONE' ? 'text-muted line-through' : s.state === 'CURRENT' ? 'font-semibold' : ''}>{s.name}</span>
                  </span>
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
