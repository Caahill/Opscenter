'use client';
// New run (PRD 6.4, like SERP Console's "New Ranking Run"): upload the keyword Excel for a client,
// take a run out of line, and Start all for a run slot.
import type { RankingDepartment, RankingRunCreatedView, RankingSlotStartView } from '@opshub/shared';
import { Button, Card, Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Field, NativeSelect, SearchSelect, useConfirm } from '@opshub/ui';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { send, SendError, useAction } from '@/lib/client';
import { teamLabel } from './parts';

type Team = { department: RankingDepartment; clients: Array<{ id: string; name: string }> };

async function uploadRun(clientId: string, department: RankingDepartment, file: File) {
  const form = new FormData();
  form.append('clientId', clientId);
  form.append('department', department);
  form.append('file', file);
  const res = await fetch('/api/v1/rankings/queue', { method: 'POST', body: form, credentials: 'same-origin' });
  const body = (await res.json().catch(() => null)) as (RankingRunCreatedView & { error?: { code: string; message: string } }) | null;
  if (!res.ok) throw new SendError(res.status, body?.error?.code ?? 'ERROR', (body?.error?.message ?? `Upload failed (${res.status})`).replace(/^file: /, ''));
  return body as RankingRunCreatedView;
}

/**
 * `startTeam` and `startClient` come from a "Start a run" link; ones the viewer does not have are ignored.
 * `withRuns` holds "DEPARTMENT:clientId" of clients with a ranking run: the picker lists only those until
 * "Show clients with no run yet" is ticked (for a client's first run).
 */
export function NewRunForm({ teams, withRuns, startTeam, startClient }: { teams: Team[]; withRuns: string[]; startTeam?: string; startClient?: string }) {
  const first = teams.find((t) => t.department === startTeam) ?? teams[0]!;
  const [department, setDepartment] = useState<RankingDepartment>(first.department);
  const team = teams.find((t) => t.department === department) ?? teams[0]!;
  const [clientId, setClientId] = useState(first.clients.some((c) => c.id === startClient) ? startClient! : '');
  const hasRun = (d: RankingDepartment, id: string) => withRuns.includes(`${d}:${id}`);
  const [showNew, setShowNew] = useState(!!clientId && !hasRun(department, clientId));
  const ranked = team.clients.filter((c) => hasRun(department, c.id));
  // A team with no runs at all has nothing to narrow to.
  const canNarrow = ranked.length > 0 && ranked.length < team.clients.length;
  const choices = canNarrow && !showNew ? ranked : team.clients;
  const [file, setFile] = useState<File | null>(null);
  const [done, setDone] = useState<RankingRunCreatedView | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { run, busy, error, setError } = useAction();

  const submit = async () => {
    if (!clientId) return setError('Pick a client');
    if (!file) return setError('Add the keyword Excel (.xlsx)');
    const out = await run(() => uploadRun(clientId, department, file));
    if (out) {
      setDone(out);
      setFile(null);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <Card className="grid gap-4">
      <div>
        <h2 className="text-[16px] font-semibold">New ranking run</h2>
        <p className="mt-1 text-[13px] text-muted">
          Upload the client&apos;s keyword Excel. It needs the columns Keywords, Full URL, URL, Location, Domain and Language in the first row, like the SERP Console template.
        </p>
      </div>
      <div className="grid max-w-md gap-3">
        {teams.length > 1 ? (
          <Field label="Team">
            <NativeSelect
              aria-label="Team"
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value as RankingDepartment);
                setClientId('');
              }}
            >
              {teams.map((t) => (
                <option key={t.department} value={t.department}>
                  {teamLabel(t.department)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        ) : null}
        <Field label="Client">
          <SearchSelect
            aria-label="Client"
            options={choices.map((c) => ({ value: c.id, label: c.name, hint: hasRun(department, c.id) ? undefined : 'No run yet' }))}
            value={clientId}
            onChange={setClientId}
            placeholder="Pick a client"
            emptyText="No client matches"
            limit={500}
          />
        </Field>
        {canNarrow ? (
          <label className="flex items-center gap-2 text-[13px]">
            <Checkbox
              checked={showNew}
              onCheckedChange={(v) => {
                setShowNew(v === true);
                if (v !== true && clientId && !hasRun(department, clientId)) setClientId('');
              }}
              aria-label="Show clients with no run yet"
            />
            Show clients with no run yet
          </label>
        ) : null}
      </div>
      <label className="grid cursor-pointer place-items-center gap-1 rounded-md border border-dashed border-border px-4 py-6 text-center hover:bg-surface-2">
        <span className="text-[14px] font-medium">{file ? file.name : 'Choose the keyword Excel'}</span>
        <span className="text-[12px] text-muted">{file ? `${Math.max(1, Math.round(file.size / 1024))} KB` : '.xlsx only'}</span>
        <input
          ref={input}
          type="file"
          aria-label="Keyword Excel"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setDone(null);
            setError(null);
          }}
        />
      </label>
      {error ? <p className="text-[13px] text-error" role="alert">{error}</p> : null}
      {done ? (
        <div className="rounded-md bg-surface-2 px-3 py-2 text-[13px]" role="status">
          <p>
            Run added for <strong>{done.run.clientName}</strong> with {done.run.totalRows} {done.run.totalRows === 1 ? 'keyword' : 'keywords'}. It runs in the order it was added; you get a notification when it is done.
          </p>
          {done.problems.length ? (
            <div className="mt-2">
              <p className="font-medium">{done.problems.length} {done.problems.length === 1 ? 'row was' : 'rows were'} left out:</p>
              <ul className="mt-1 list-disc pl-5 text-muted">
                {done.problems.slice(0, 10).map((p) => (
                  <li key={p.rowNumber}>
                    Row {p.rowNumber}: {p.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      <div>
        <Button variant="primary" disabled={busy} onClick={submit}>
          {busy ? 'Uploading…' : 'Upload and start run'}
        </Button>
      </div>
    </Card>
  );
}

export function CancelRunButton({ id }: { id: string }) {
  const { run, busy } = useAction();
  const [confirm, dialog] = useConfirm();
  return (
    <>
      <Button
        size="inline"
        variant="link"
        disabled={busy}
        onClick={async () => {
          if (await confirm({ title: 'Take this run out of line?', description: 'No keyword has been checked yet. You can upload it again later.', confirmLabel: 'Remove', destructive: true })) {
            await run(() => send('DELETE', `/rankings/queue/${id}`));
          }
        }}
      >
        Remove
      </Button>
      {dialog}
    </>
  );
}

export function StartAllButton({ slotId }: { slotId: string }) {
  const [result, setResult] = useState<RankingSlotStartView | null>(null);
  const { run, busy, error } = useAction();
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          const out = await run(() => send<RankingSlotStartView>('POST', `/rankings/slots/${slotId}/start`));
          if (out) setResult(out);
        }}
      >
        {busy ? 'Starting…' : 'Start all'}
      </Button>
      {error ? <span className="block text-[12px] text-error">{error}</span> : null}
      <Dialog open={!!result} onOpenChange={(o) => !o && setResult(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{result?.started.length ? `${result.started.length} ${result.started.length === 1 ? 'run' : 'runs'} started` : 'No run started'}</DialogTitle>
            <DialogDescription>Each client runs again with the keywords of its last run.</DialogDescription>
          </DialogHeader>
          {result?.started.length ? (
            <ul className="grid gap-1 text-[14px]">
              {result.started.map((s) => (
                <li key={s.runId}>
                  {s.clientName} <span className="text-muted">({s.keywords} keywords)</span>
                </li>
              ))}
            </ul>
          ) : null}
          {result?.skipped.length ? (
            <div className="text-[14px]">
              <p className="font-medium">Not started</p>
              <ul className="mt-1 grid gap-1 text-muted">
                {result.skipped.map((s) => (
                  <li key={s.clientId}>
                    {s.clientName}: {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setResult(null)}>
              Close
            </Button>
            <Button variant="primary" asChild>
              <Link href="/rankings/new">See the runs</Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
