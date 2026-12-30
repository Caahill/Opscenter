'use client';
import type { BoardView, ProjectView } from '@opshub/shared';
import { DotNumber, Ticks } from '@opshub/ui';
import Link from 'next/link';
import { useState } from 'react';
import { HealthChip, StatusChip } from '@/components/chips';
import { useStageMove } from '@/features/projects/stage-move';
import { siteLabel } from '@/lib/format';
import { ScrollRow } from './scroll-row';

/** Ticks under each stage's number: dark for the projects in it, light up to this many. */
const TICKS = 24;

function ProjectCard({ p, canMove, onDragStart }: { p: ProjectView; canMove: boolean; onDragStart: () => void }) {
  // PRD 1.1 Phases: cards lead with the client's website; the card opens the client's phase dashboard.
  const site = siteLabel(p.clientWebsite);
  return (
    <Link
      href={`/projects/${p.id}`}
      draggable={canMove}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', p.id);
        onDragStart();
      }}
      data-testid="board-card"
      className="block rounded-xl bg-canvas p-3.5 transition-shadow hover:shadow-md"
    >
      {site ? (
        <>
          <p className="font-semibold leading-tight [overflow-wrap:anywhere]">{site}</p>
          <p className="mt-0.5 text-[13px] leading-tight">{p.clientName}</p>
        </>
      ) : (
        <p className="font-semibold leading-tight">{p.clientName}</p>
      )}
      <p className="mt-0.5 text-[13.5px] text-muted">{p.packageName ?? 'No package'}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {p.statusType !== 'ACTIVE' ? <StatusChip status={p.statusType} /> : null}
        <HealthChip health={p.health} />
        {p.overdueTaskCount ? <span className="self-center text-[13.5px] font-semibold text-error">{p.overdueTaskCount} overdue</span> : null}
      </div>
      <p className="mt-2 text-[13px] text-muted">
        {p.pmName ?? ''}
        {p.openTaskCount ? ` · ${p.openTaskCount} open tasks` : ''}
      </p>
    </Link>
  );
}

/** Board view. PMs and Admin drag a card to another column to move its stage (logged by the API). */
export function BoardColumns({ board, canMove }: { board: BoardView; canMove: boolean }) {
  const { move, error, dialogs } = useStageMove();
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  return (
    <>
      {dialogs}
      {error ? <p className="mb-3 text-[14px] text-error">{error}</p> : null}
      <ScrollRow className="gap-2">
        {board.columns.map((c, i) => (
          <section
            key={c.stageId}
            aria-label={c.stageName}
            data-testid="board-column"
            onDragOver={(e) => {
              if (!canMove || !dragging) return;
              e.preventDefault();
              setOver(c.stageId);
            }}
            onDragLeave={() => setOver((o) => (o === c.stageId ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData('text/plain');
              setOver(null);
              setDragging(null);
              const card = board.columns.flatMap((col) => col.projects).find((p) => p.id === id);
              if (id && card && card.stageId !== c.stageId) void move(id, { stageId: c.stageId, name: c.stageName, statusType: c.statusType });
            }}
            className={`flex min-h-[414px] w-[257px] shrink-0 flex-col rounded-section p-[18px] ${over === c.stageId ? 'bg-leaf-soft' : 'bg-surface'}`}
          >
            <h2 className="mt-1.5 flex min-w-0 items-start gap-3 text-[15.5px] leading-snug font-semibold">
              <span aria-hidden className="text-muted">
                {i + 1}
              </span>
              <span className="min-w-0">{c.stageName}</span>
            </h2>
            {c.phase === 'CYCLE' ? <p className="mt-1 text-[13.5px] text-muted">Monthly cycle</p> : null}
            <DotNumber value={c.projects.length} height={30} className="mt-6" />
            <Ticks
              className="mt-[18px] mb-4"
              height={22}
              width={2}
              gap={5}
              groups={[
                { count: Math.min(c.projects.length, TICKS), className: 'bg-body' },
                { count: Math.max(0, TICKS - c.projects.length), className: 'bg-border-strong/40' },
              ]}
            />
            <div className="flex flex-1 flex-col gap-2">
              {c.projects.map((p) => (
                <ProjectCard key={p.id} p={p} canMove={canMove} onDragStart={() => setDragging(p.id)} />
              ))}
              {c.projects.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-1 px-3 pb-10 text-center text-[15.5px] text-muted">
                  No projects
                  {c.statusType === 'STOPPED' ? <span className="text-[14px]">Turn on Show closed to see stopped clients.</span> : null}
                </div>
              ) : null}
            </div>
          </section>
        ))}
      </ScrollRow>
    </>
  );
}
