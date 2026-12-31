'use client';
import type { BoardColumnView, BoardView, ProjectView } from '@opshub/shared';
import { BigNumber, Button, NativeSelect } from '@opshub/ui';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { HealthChip, StatusChip } from '@/components/chips';
import { useStageMove } from '@/features/projects/stage-move';
import { siteLabel } from '@/lib/format';
import { ScrollRow } from './scroll-row';

interface CardProps {
  p: ProjectView;
  /** Edit is on and the viewer may move this card. */
  editing: boolean;
  /** Stages this card can go to, for the "Move to" list (keyboard and phone; drag works with a mouse). */
  targets: BoardColumnView[];
  onDragStart: () => void;
  onDragEnd: () => void;
  onMove: (stageId: string) => void;
}

function ProjectCard({ p, editing, targets, onDragStart, onDragEnd, onMove }: CardProps) {
  // PRD 1.1 Phases: cards lead with the client's website; the card opens the client's phase dashboard.
  const site = siteLabel(p.clientWebsite);
  const card = (
    <Link
      href={`/projects/${p.id}`}
      draggable={editing}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', p.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      data-testid="board-card"
      className={`block rounded-xl bg-canvas p-3.5 transition-shadow hover:shadow-md ${editing ? 'cursor-grab ring-1 ring-border-strong active:cursor-grabbing' : ''}`}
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
  if (!editing) return card;
  return (
    <div>
      {card}
      <NativeSelect value="" onChange={(e) => onMove(e.target.value)} aria-label={`Move ${p.clientName ?? 'this client'} to`} wrapperClassName="mt-1.5">
        <option value="">Move to...</option>
        {targets.map((t) => (
          <option key={t.stageId} value={t.stageId}>
            {t.stageName}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

/**
 * Board view. Edit turns on dragging a card to another column (logged by the API); `movableIds` says
 * which cards the viewer may move. Stopped columns only take cards from the PM and Admin (`canStop`).
 */
export function BoardColumns({ board, canStop }: { board: BoardView; canStop: boolean }) {
  const { move, error, dialogs } = useStageMove();
  // A ref, not state: a quick drop can arrive before React has drawn again.
  const dragging = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const movable = new Set(board.movableIds);
  const takes = (c: BoardColumnView) => canStop || c.statusType !== 'STOPPED';

  function moveTo(id: string, c: BoardColumnView | undefined) {
    const card = board.columns.flatMap((col) => col.projects).find((p) => p.id === id);
    if (c && card && movable.has(id) && takes(c) && !c.projects.includes(card)) void move(id, { stageId: c.stageId, name: c.stageName, statusType: c.statusType });
  }

  return (
    <>
      {dialogs}
      {movable.size ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[14.5px] text-muted">{editing ? 'Drag a client to another column, or pick the column under the card. Each move is saved with your name.' : ''}</p>
          <Button variant={editing ? 'default' : 'outline'} size="sm" aria-pressed={editing} onClick={() => setEditing((e) => !e)}>
            {editing ? 'Done' : 'Edit board'}
          </Button>
        </div>
      ) : null}
      {error ? <p className="mb-3 text-[14px] text-error">{error}</p> : null}
      <ScrollRow className="gap-2">
        {board.columns.map((c, i) => (
          <section
            key={c.stageId}
            aria-label={c.stageName}
            data-testid="board-column"
            onDragOver={(e) => {
              if (!dragging.current || !takes(c)) return;
              e.preventDefault();
              setOver(c.stageId);
            }}
            onDragLeave={() => setOver((o) => (o === c.stageId ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              const id = dragging.current;
              setOver(null);
              dragging.current = null;
              if (id) moveTo(id, c);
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
            <BigNumber value={c.projects.length} height={30} className="mt-6 mb-4" />
            <div className="flex flex-1 flex-col gap-2">
              {c.projects.map((p) => (
                <ProjectCard
                  key={p.id}
                  p={p}
                  editing={editing && movable.has(p.id)}
                  targets={board.columns.filter((t) => t.stageId !== c.stageId && takes(t))}
                  onDragStart={() => {
                    dragging.current = p.id;
                  }}
                  onDragEnd={() => {
                    dragging.current = null;
                    setOver(null);
                  }}
                  onMove={(stageId) => moveTo(p.id, board.columns.find((t) => t.stageId === stageId))}
                />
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
