'use client';
// Drop every file at once. Preview shows what each file is and what it adds; staff rows can be
// corrected (email, role, team) before Import. Import runs in order on the server; this polls it.
import {
  CONTENT_SECTION_LABELS,
  IMPORT_KIND_LABELS,
  ROLES,
  type ClickUpImportChanges,
  type ImportFileView,
  type ImportJobView,
  type ImportPreviewView,
  type ImportStaffRowInput,
  type Role,
} from '@opshub/shared';
import { Button, Card, Chip, Input, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import { useEffect, useRef, useState } from 'react';
import { getJson, SendError } from '@/lib/client';
import { monthName } from '@/features/content/content-parts';

const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Admin',
  PM: 'Project Manager',
  TEAM_LEADER: 'Team Leader',
  TEAM_MEMBER: 'Team Member',
  ACCOUNTS: 'Accounts',
  HR: 'HR',
};
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

async function post<T>(path: string, files: File[], payload?: unknown): Promise<T> {
  const form = new FormData();
  if (payload !== undefined) form.append('payload', JSON.stringify(payload));
  for (const f of files) form.append('files', f);
  const res = await fetch(`/api/v1${path}`, { method: 'POST', body: form, credentials: 'same-origin' });
  const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
  if (!res.ok) throw new SendError(res.status, body?.error?.code ?? 'ERROR', body?.error?.message ?? `Request failed (${res.status})`);
  return body as T;
}

type StaffEdit = ImportStaffRowInput & { include: boolean; status: 'NEW' | 'EXISTS'; check: string | null; position: string };

export function ImportAll() {
  const [files, setFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<ImportPreviewView | null>(null);
  const [staff, setStaff] = useState<StaffEdit[]>([]);
  const [job, setJob] = useState<ImportJobView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const pick = (list: FileList | null) => {
    if (!list?.length) return;
    // Add to what is already picked; the same file name replaces the older one.
    const byName = new Map(files.map((f) => [f.name, f]));
    for (const f of list) byName.set(f.name, f);
    setFiles([...byName.values()]);
    setPreview(null);
    setJob(null);
  };

  const runPreview = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await post<ImportPreviewView>('/admin/import/preview', files);
      setPreview(p);
      setStaff(
        p.files.flatMap((f) =>
          (f.staff ?? []).map((s) => ({ name: s.name, email: s.email, role: s.role, teamId: s.teamId, include: s.status === 'NEW', status: s.status, check: s.check, position: s.position })),
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preview failed');
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    setBusy(true);
    setError(null);
    try {
      const rows = staff.filter((s) => s.include).map(({ name, email, role, teamId }) => ({ name, email, role, teamId }));
      setJob(await post<ImportJobView>('/admin/import', files, { staff: rows }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed');
      setBusy(false);
    }
  };

  // Poll the job until it ends.
  useEffect(() => {
    if (!job || job.state !== 'RUNNING') {
      if (job) setBusy(false);
      return;
    }
    const t = setTimeout(async () => {
      try {
        setJob(await getJson<ImportJobView>(`/admin/import/${job.id}`));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Lost track of the import. Check the pages it fills, then preview again.');
        setBusy(false);
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [job]);

  const edit = (i: number, patch: Partial<StaffEdit>) => setStaff((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const readable = preview?.files.filter((f) => f.kind && !f.error) ?? [];
  const clickupBlocked = readable.some((f) => f.clickup && (f.clickup.gaps > 0 || !f.clickup.canWrite));

  return (
    <div className="grid gap-4">
      <Card className="grid gap-3 p-4">
        <div
          className={`grid cursor-pointer place-items-center gap-1 rounded-md border-2 border-dashed p-6 text-center ${drag ? 'border-primary bg-primary/5' : 'border-border'}`}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            pick(e.dataTransfer.files);
          }}
          data-testid="import-drop"
        >
          <p className="font-semibold">Drop all your files here, or click to pick them</p>
          <p className="text-[13px] text-muted">Staff list (.xlsx), ClickUp export (.csv), Loop Content Tracker months (.xlsx). Many at once is fine.</p>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            aria-label="Files to import"
            accept=".xlsx,.csv"
            onChange={(e) => {
              pick(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
        {files.length ? (
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-muted">{n(files.length, 'file')}:</span>
            {files.map((f) => (
              <Chip key={f.name}>
                {f.name}
                <button
                  type="button"
                  className="ml-1 text-muted hover:text-error"
                  aria-label={`Remove ${f.name}`}
                  onClick={() => {
                    setFiles(files.filter((x) => x !== f));
                    setPreview(null);
                    setJob(null);
                  }}
                >
                  ×
                </button>
              </Chip>
            ))}
            <Button variant="ghost" size="sm" onClick={() => (setFiles([]), setPreview(null), setJob(null))}>
              Clear
            </Button>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!files.length || busy} onClick={runPreview}>
            {busy && !job ? 'Reading files…' : 'Preview'}
          </Button>
          <Button disabled={!preview || !readable.length || busy || job?.state === 'DONE'} onClick={runImport}>
            Import everything
          </Button>
        </div>
        {error ? <p className="text-[14px] text-error">{error}</p> : null}
        {clickupBlocked && !job ? (
          <p className="text-[13px] text-warning-ink">The ClickUp file will not save from here (see below). Everything else still imports.</p>
        ) : null}
      </Card>

      {job ? <JobCard job={job} /> : null}

      {preview && !job
        ? preview.files.map((f) => (
            <FileCard key={f.file} f={f}>
              {f.staff ? <StaffTable rows={staff} teams={preview.teams} onEdit={edit} /> : null}
            </FileCard>
          ))
        : null}
    </div>
  );
}

function FileCard({ f, children }: { f: ImportFileView; children?: React.ReactNode }) {
  return (
    <Card className="grid gap-2 p-4 text-[14px]" data-testid="import-file">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{f.file}</span>
        {f.kind ? <Chip tone="accent">{IMPORT_KIND_LABELS[f.kind]}</Chip> : <Chip tone="danger">Not recognised</Chip>}
      </div>
      {f.error ? <p className="text-error">{f.error}</p> : null}
      {f.clickup ? (
        <div className="grid gap-1">
          <p>
            {n(f.clickup.clients, 'client')}, {n(f.clickup.projects, 'project')}, {n(f.clickup.tasks, 'task')} and {n(f.clickup.subtasks, 'subtask')}.
            {f.clickup.sensitive ? ` ${n(f.clickup.sensitive, 'email, phone or login', 'emails, phones or logins')} in task text go to contacts and credentials.` : ''}
          </p>
          <ClickUpChanges c={f.clickup.changes} />
          {f.clickup.gaps ? <p className="text-error">{n(f.clickup.gaps, 'ClickUp list and status pair')} not mapped yet. The developer adds them to mapping.yaml first.</p> : null}
          {!f.clickup.canWrite ? <p className="text-warning-ink">This is not the live site, so the ClickUp part only previews here.</p> : null}
          {f.clickup.unmatchedAssignees.length ? (
            <p className="text-muted">No Ops Hub person yet for: {f.clickup.unmatchedAssignees.join(', ')}. Their tasks stay unassigned; importing again later assigns them.</p>
          ) : null}
        </div>
      ) : null}
      {f.content ? (
        <div className="grid gap-1">
          <p>
            <span className="font-medium">{monthName(f.content.month)}</span>: {n(f.content.toAdd, 'row')} to add
            {f.content.skipped ? `, ${f.content.skipped} already there` : ''}
            {f.content.bySection.length ? ` (${f.content.bySection.map((s) => `${CONTENT_SECTION_LABELS[s.section]} ${s.rows}`).join(', ')})` : ''}
          </p>
          {f.content.newClients.length ? <p className="text-muted">New clients added (name only, you as PM): {f.content.newClients.join(', ')}</p> : null}
          {f.content.unmatchedClients.length ? <p className="text-error">Clients not found (rows left out): {f.content.unmatchedClients.join(', ')}</p> : null}
          {f.content.unmatchedPeople.length ? <p className="text-muted">Names not matched (left empty): {f.content.unmatchedPeople.join(', ')}</p> : null}
          {f.content.problems.length ? <p className="text-warning-ink">Rows not read: {f.content.problems.join(' ')}</p> : null}
        </div>
      ) : null}
      {children}
    </Card>
  );
}

/** What Import would change in Ops Hub now. Work already there is only filled where it is blank. */
function ClickUpChanges({ c }: { c: ClickUpImportChanges }) {
  return (
    <div className="grid gap-1 rounded-md border border-border p-3" data-testid="clickup-changes">
      <p className="font-medium">What Import would change</p>
      <ul className="grid list-disc gap-1 pl-5">
        <li>
          New: {n(c.newClients, 'client')} and {n(c.newProjects, 'project')}.
        </li>
        <li>
          Due dates: {c.dueDates} filled in, {c.dueDatesOpen} of them on open tasks. {n(c.overdue, 'open task')} will show as overdue.
          {c.oldDueDates ? ` ${n(c.oldDueDates, 'open task')} with a date from before 2026 left blank.` : ''}
        </li>
        <li>
          Priorities: {c.priorities} filled in, {c.prioritiesOpen} of them on open tasks.
        </li>
        <li>Assignees: {n(c.assignees, 'unassigned task')} given to the person from ClickUp.</li>
        <li>Kept as they are: {n(c.kept, 'task')} where Ops Hub already has a different due date or priority.</li>
        <li>Moved from the SEO board to Advanced SEO: {n(c.moves.length, 'project')}.</li>
        {c.newSubtasksLeftOut ? <li>Not brought in: {n(c.newSubtasksLeftOut, 'subtask')} added in ClickUp after the first import.</li> : null}
      </ul>
      {c.moves.length ? (
        <details>
          <summary className="cursor-pointer text-muted">Advanced SEO moves</summary>
          <ul className="mt-1 grid gap-1">
            {c.moves.map((m, i) => (
              <li key={i}>
                {m.client}: {m.stage}
                {m.open ? '' : ' (closed)'}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {c.stays.length ? <p className="text-warning-ink">Stays on the SEO board: {c.stays.map((s) => `${s.client} (${s.reason})`).join(', ')}.</p> : null}
    </div>
  );
}

function StaffTable({ rows, teams, onEdit }: { rows: StaffEdit[]; teams: Array<{ id: string; name: string }>; onEdit: (i: number, p: Partial<StaffEdit>) => void }) {
  const adding = rows.filter((r) => r.include).length;
  return (
    <div className="grid gap-2">
      <p>
        {n(adding, 'person', 'people')} to add. Emails were filled in as firstname@ where the sheet had none: check them, people sign in with that Google address.
      </p>
      <div className="relative overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Add</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Team</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={`${r.name}-${i}`} className={r.include ? '' : 'opacity-60'}>
                <TableCell>
                  <input type="checkbox" aria-label={`Add ${r.name}`} checked={r.include} disabled={r.status === 'EXISTS'} onChange={(e) => onEdit(i, { include: e.target.checked })} />
                </TableCell>
                <TableCell>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-[12px] text-muted">
                    {r.position}
                    {r.status === 'EXISTS' ? ' · already in Ops Hub' : r.check ? ` · ${r.check}` : ''}
                  </div>
                </TableCell>
                <TableCell>
                  <Input aria-label={`Email for ${r.name}`} value={r.email} disabled={!r.include} onChange={(e) => onEdit(i, { email: e.target.value.trim().toLowerCase() })} className="min-w-56" />
                </TableCell>
                <TableCell>
                  <NativeSelect aria-label={`Role for ${r.name}`} value={r.role} disabled={!r.include} onChange={(e) => onEdit(i, { role: e.target.value as Role })}>
                    {ROLES.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </NativeSelect>
                </TableCell>
                <TableCell>
                  <NativeSelect aria-label={`Team for ${r.name}`} value={r.teamId ?? ''} disabled={!r.include} onChange={(e) => onEdit(i, { teamId: e.target.value || null })}>
                    <option value="">No team</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </NativeSelect>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function JobCard({ job }: { job: ImportJobView }) {
  const tone = { WAITING: 'neutral', RUNNING: 'accent', DONE: 'success', FAILED: 'danger' } as const;
  const label = { WAITING: 'Waiting', RUNNING: 'Working…', DONE: 'Done', FAILED: 'Failed' } as const;
  return (
    <Card className="grid gap-2 p-4 text-[14px]" data-testid="import-job">
      <p className="font-semibold">
        {job.state === 'RUNNING' ? 'Importing… you can stay on this page.' : job.state === 'DONE' ? 'Import finished.' : 'Import finished with problems.'}
      </p>
      <ul className="grid gap-2">
        {job.steps.map((s, i) => (
          <li key={`${s.file}-${i}`} className="flex flex-wrap items-center gap-2">
            <Chip tone={tone[s.state]}>{label[s.state]}</Chip>
            <span className="font-medium">{IMPORT_KIND_LABELS[s.kind]}</span>
            <span className="text-muted">{s.file}</span>
            {s.summary ? <span>· {s.summary}</span> : null}
            {s.error ? <span className="text-error">· {s.error}</span> : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
