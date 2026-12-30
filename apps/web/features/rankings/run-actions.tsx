'use client';
// New run (PRD 6.4, like SERP Console's "New Ranking Run"): upload the keyword Excel for a client,
// and Start all for a run slot. The file is read first; the run starts from its own page.
import type { RankingDepartment, RankingFileCheckView, RankingRunCreatedView, RankingSlotStartView } from '@opshub/shared';
import { Button, Card, Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Field, NativeSelect, SearchSelect } from '@opshub/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { send, SendError, upload, useAction } from '@/lib/client';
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
  const [found, setFound] = useState<RankingFileCheckView | null>(null);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const { run, busy, error, setError } = useAction();

  const submit = async () => {
    if (!clientId) return setError('Pick a client');
    if (!file) return setError('Add the keyword Excel (.xlsx)');
    const out = await run(() => uploadRun(clientId, department, file));
    if (out) router.push(`/rankings/new/${out.run.id}`);
  };

  const choose = async (next: File | null) => {
    setFile(next);
    setFound(null);
    setError(null);
    if (!next) return;
    const r = await run(() => upload<RankingFileCheckView>('/rankings/queue/check', next));
    if (r) setFound(r);
    else {
      // A file that cannot be read is not kept.
      setFile(null);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <Card className="grid gap-4">
      <div>
        <h2 className="text-[17px] font-semibold tracking-[-0.02em]">New ranking run</h2>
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
      <label className="grid cursor-pointer place-items-center gap-1 rounded-xl border border-dashed border-border-strong px-4 py-6 text-center hover:bg-surface-alt">
        <span className="text-[14px] font-medium">{file ? file.name : 'Choose the keyword Excel'}</span>
        <span className="text-[12px] text-muted">{file ? `${Math.max(1, Math.round(file.size / 1024))} KB` : '.xlsx only'}</span>
        <input
          ref={input}
          type="file"
          aria-label="Keyword Excel"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => choose(e.target.files?.[0] ?? null)}
        />
      </label>
      {error ? <p className="text-[13px] text-error" role="alert">{error.replace(/^file: /, '')}</p> : null}
      {found ? (
        <div className="rounded-xl bg-surface-alt px-4 py-3 text-[14px]" role="status">
          <p>
            <strong>{found.rows}</strong> {found.rows === 1 ? 'keyword' : 'keywords'} ready. Columns found: {found.columns.join(', ')}.
          </p>
          {found.problemCount ? (
            <div className="mt-2">
              <p className="font-medium">
                {found.problemCount} {found.problemCount === 1 ? 'row is' : 'rows are'} left out:
              </p>
              <ul className="mt-1 list-disc pl-5 text-muted">
                {found.problems.map((p) => (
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
        <Button variant="primary" disabled={busy || !found?.rows} onClick={submit}>
          {busy ? (found ? 'Uploading…' : 'Reading the file…') : 'Upload and create run'}
        </Button>
        <Button variant="outline" className="ml-2" asChild>
          <Link href="/rankings/runs">Cancel</Link>
        </Button>
      </div>
    </Card>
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
              <Link href="/rankings/runs">See the runs</Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
