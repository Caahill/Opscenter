'use client';
import type { AttachmentView, ProjectDetailView, StageView, TaskView } from '@opshub/shared';
import { Button, Card, Label } from '@opshub/ui';
import Link from 'next/link';
import { useState } from 'react';
import { StatusChip } from '@/components/chips';
import { AttachmentList, UploadButton } from '@/features/attachments/attachments';

/** Stages a project can file work under: every stage but the closing ones ("Stop Work", "Contract ended"). */
const workStages = (stages: StageView[]) => stages.filter((s) => s.statusType !== 'STOPPED' && s.statusType !== 'DONE');

/**
 * PRD 1.1 Phases: the client's work and files grouped by the phase they were done in, like the
 * ClickUp client task. Opens on the current phase; anyone working on the project adds files to a phase.
 */
export function Phases({ project, canUpload }: { project: ProjectDetailView; canUpload: boolean }) {
  const stages = project.stages ?? [];
  const tasks = project.tasks ?? [];
  const files = project.attachments ?? [];
  const known = new Set(stages.map((s) => s.id));
  const count = (id: string) => tasks.filter((t) => t.stageId === id).length + files.filter((f) => f.stageId === id).length;

  // Closing stages appear only when something was filed there; rows with no phase go under "Other".
  const tabs = stages.filter((s) => workStages(stages).includes(s) || count(s.id) > 0 || s.id === project.stageId);
  const otherTasks = tasks.filter((t) => !t.stageId || !known.has(t.stageId));
  const otherFiles = files.filter((f) => !f.stageId || !known.has(f.stageId));
  const hasOther = otherTasks.length + otherFiles.length > 0;

  const [selected, setSelected] = useState<string>(project.stageId ?? tabs[0]?.id ?? 'other');
  const isOther = selected === 'other';
  const stage = stages.find((s) => s.id === selected);
  const shownTasks: TaskView[] = isOther ? otherTasks : tasks.filter((t) => t.stageId === selected);
  const shownFiles: AttachmentView[] = isOther ? otherFiles : files.filter((f) => f.stageId === selected);

  return (
    <Card className="min-w-0" data-testid="phases">
      <Label>Phases</Label>
      <div className="mt-3 flex flex-wrap gap-1" role="tablist" aria-label="Phases">
        {tabs.map((s) => {
          const n = count(s.id);
          return (
            <Button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={selected === s.id}
              size="sm"
              variant={selected === s.id ? 'default' : 'outline'}
              className="rounded-full"
              onClick={() => setSelected(s.id)}
            >
              {s.name}
              {s.id === project.stageId ? ' (now)' : ''}
              {n ? <span className="ml-1 font-mono text-[11px] opacity-80">{n}</span> : null}
            </Button>
          );
        })}
        {hasOther ? (
          <Button type="button" role="tab" aria-selected={isOther} size="sm" variant={isOther ? 'default' : 'outline'} className="rounded-full" onClick={() => setSelected('other')}>
            Other
            <span className="ml-1 font-mono text-[11px] opacity-80">{otherTasks.length + otherFiles.length}</span>
          </Button>
        ) : null}
      </div>

      <div className="mt-4 grid min-w-0 gap-4 md:grid-cols-2" role="tabpanel" aria-label={isOther ? 'Other' : stage?.name}>
        <section className="min-w-0">
          <h3 className="text-[14px] font-semibold">Work</h3>
          {shownTasks.length === 0 ? (
            <p className="mt-2 text-[14px] text-muted">No tasks in this phase.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-[14px]">
              {shownTasks.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-2">
                  <Link href={`/tasks/${t.id}`} className={`hover:text-link ${t.statusType === 'DONE' ? 'text-muted line-through' : ''}`}>
                    {t.title}
                  </Link>
                  {t.statusType !== 'DONE' && t.statusType !== 'NOT_STARTED' ? <StatusChip status={t.statusType} /> : null}
                  {t.assigneeName ? <span className="text-[12px] text-muted">{t.assigneeName}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="min-w-0">
          <h3 className="text-[14px] font-semibold">Files</h3>
          <AttachmentList attachments={shownFiles} />
          {canUpload && !isOther && stage ? (
            <UploadButton path={`/projects/${project.id}/attachments`} fields={{ stageId: stage.id }} label={`Add a file to ${stage.name}`} />
          ) : null}
        </section>
      </div>
    </Card>
  );
}
