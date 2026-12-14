'use client';
// "Add this to your MIS?" (PRD 1.5 daily log, Loop parity): when you move your own task to In progress
// or Done, offer to log the time, once per task per day. The host sits above the task list so the
// pop-up stays open when the task leaves To do.
import type { MisOptionsView, WorkLogView } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@opshub/ui';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { getJson } from '@/lib/client';
import { LogWorkForm, type LogStatus } from '@/features/daily-log/log-work-form';

interface Ask {
  taskId: string;
  title: string;
  clientName: string | null;
  projectId: string;
  status: Exclude<LogStatus, 'NOT_STARTED'>;
}
type AskFn = (a: Ask) => void;

const Ctx = createContext<AskFn>(() => undefined);
export const useMisPrompt = () => useContext(Ctx);

export function MisPromptHost({ today, children }: { today: string; children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [options, setOptions] = useState<MisOptionsView | null>(null);

  const open = useCallback<AskFn>(
    (a) => {
      void (async () => {
        try {
          // Once per task per day, like Loop.
          const todays = await getJson<WorkLogView[]>(`/me/worklog?from=${today}&to=${today}`);
          if (todays.some((l) => l.taskId === a.taskId)) return;
          const opts = options ?? (await getJson<MisOptionsView>('/me/mis/options'));
          setOptions(opts);
          setAsk(a);
        } catch {
          // No Daily Log for this role, or offline: skip the prompt.
        }
      })();
    },
    [options, today],
  );

  return (
    <Ctx.Provider value={open}>
      {children}
      <Dialog open={!!ask} onOpenChange={(v) => (v ? null : setAsk(null))}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Add this to your MIS?</DialogTitle>
            <DialogDescription>
              {ask ? `${ask.title} · ${ask.clientName ?? 'No client'} · now ${ask.status === 'DONE' ? 'Done' : 'In progress'}` : ''}
            </DialogDescription>
          </DialogHeader>
          {ask && options ? (
            <LogWorkForm
              key={`${ask.taskId}-${ask.status}`}
              options={{ ...options, projects: options.projects ?? [] }}
              defaults={{ date: today, title: ask.title, projectId: ask.projectId, taskId: ask.taskId, statusType: ask.status }}
              today={today}
              lockTask
              submitLabel="Add to my MIS"
              onSaved={() => setAsk(null)}
            />
          ) : null}
          <Button type="button" variant="ghost" onClick={() => setAsk(null)}>
            Skip
          </Button>
        </DialogContent>
      </Dialog>
    </Ctx.Provider>
  );
}
