'use client';
import { STOP_REASON_LABELS, STOP_REASONS, type StatusType, type StopReason } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, NativeSelect, useConfirm } from '@opshub/ui';
import { useState, type ReactNode } from 'react';
import { send, SendError, useAction } from '@/lib/client';

interface Target {
  stageId: string;
  name: string;
  statusType?: StatusType;
}

interface Reasons {
  holdReason?: string;
  stopReason?: StopReason;
  stopNote?: string | null;
}

type Ask = { target: Target; resolve: (r: Reasons | null) => void };

/** Asks for the hold reason (on-hold stage) or the stop reason (stopped stage) before a move. */
function ReasonDialog({ ask, onDone }: { ask: Ask | null; onDone: (r: Reasons | null) => void }) {
  const [holdReason, setHoldReason] = useState('');
  const [stopReason, setStopReason] = useState('');
  const [stopNote, setStopNote] = useState('');
  const stopping = ask?.target.statusType === 'STOPPED';
  const ready = stopping ? Boolean(stopReason) : Boolean(holdReason.trim());

  return (
    <Dialog open={ask !== null} onOpenChange={(o) => (o ? null : onDone(null))}>
      {ask ? (
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move to &quot;{ask.target.name}&quot;?</DialogTitle>
            <DialogDescription>
              {stopping ? 'This stops the project. Its open tasks close and the reason is logged.' : 'The project goes on hold and its SLA timers pause.'}
            </DialogDescription>
          </DialogHeader>
          {stopping ? (
            <div className="grid gap-2">
              <NativeSelect value={stopReason} onChange={(e) => setStopReason(e.target.value)} aria-label="Stop reason">
                <option value="">Reason (required)</option>
                {STOP_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {STOP_REASON_LABELS[r]}
                  </option>
                ))}
              </NativeSelect>
              <Input placeholder="Note (optional)" value={stopNote} onChange={(e) => setStopNote(e.target.value)} />
            </div>
          ) : (
            <Input placeholder="Hold reason (required)" aria-label="Hold reason" value={holdReason} onChange={(e) => setHoldReason(e.target.value)} />
          )}
          <DialogFooter>
            <Button variant="tertiary" onClick={() => onDone(null)}>
              Cancel
            </Button>
            <Button
              variant={stopping ? 'danger' : 'default'}
              disabled={!ready}
              onClick={() =>
                onDone(stopping ? { stopReason: stopReason as StopReason, stopNote: stopNote.trim() || null } : { holdReason: holdReason.trim() })
              }
            >
              {stopping ? 'Stop project' : 'Put on hold'}
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/**
 * Moves a project to a stage (TechSpec 9.2). On-hold and stopped stages ("Pending or On Hold",
 * "Stop Work") ask for a reason first; an incomplete checklist asks before overriding.
 */
export function useStageMove(): { move: (projectId: string, target: Target) => Promise<void>; error: string | null; dialogs: ReactNode } {
  const { run, error, setError } = useAction();
  const [confirm, confirmDialog] = useConfirm();
  const [ask, setAsk] = useState<Ask | null>(null);

  async function move(projectId: string, target: Target) {
    let reasons: Reasons = {};
    if (target.statusType === 'ON_HOLD' || target.statusType === 'STOPPED') {
      const answer = await new Promise<Reasons | null>((resolve) => setAsk({ target, resolve }));
      if (!answer) return;
      reasons = answer;
    }
    await run(async () => {
      const body = { stageId: target.stageId, ...reasons };
      try {
        return await send('POST', `/projects/${projectId}/move-stage`, body);
      } catch (e) {
        if (e instanceof SendError && e.code === 'CHECKLIST_INCOMPLETE') {
          if (await confirm({ title: `Move to "${target.name}" anyway?`, description: `${e.message}\n\nThe override is logged.`, confirmLabel: 'Move anyway' })) {
            return send('POST', `/projects/${projectId}/move-stage`, { ...body, override: true });
          }
          setError(null);
          return undefined;
        }
        throw e;
      }
    });
  }

  const dialogs = (
    <>
      {confirmDialog}
      <ReasonDialog
        key={ask ? ask.target.stageId : 'none'}
        ask={ask}
        onDone={(r) => {
          ask?.resolve(r);
          setAsk(null);
        }}
      />
    </>
  );
  return { move, error, dialogs };
}
