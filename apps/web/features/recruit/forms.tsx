'use client';
// Add a candidate (with the duplicate check), edit any set of fields, add a file, and the import.
import {
  IMPORT_FIELD_LABELS,
  IMPORT_FIELDS,
  RECRUIT_STAGE_LABELS,
  type AddCandidateView,
  type ImportField,
  type RecruitImportView,
  type RecruitSettingsView,
} from '@opshub/shared';
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea } from '@opshub/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { StatCard } from '@/components/stat-card';
import { send, sendForm, upload, useAction } from '@/lib/client';
import { formatDateTime } from '@/lib/format';
import { ErrorLine, Labelled, valuesOf } from './actions';

function Refs({ settings }: { settings: RecruitSettingsView }) {
  return (
    <>
      <Labelled label="Position">
        {(id) => (
          <NativeSelect id={id} name="openingId" required defaultValue="">
            <option value="" disabled>
              Pick a position
            </option>
            {settings.openings
              .filter((o) => o.status === 'OPEN')
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title} ({o.departmentName})
                </option>
              ))}
          </NativeSelect>
        )}
      </Labelled>
      <Labelled label="Source">
        {(id) => (
          <NativeSelect id={id} name="sourceId" required defaultValue="">
            <option value="" disabled>
              Pick a source
            </option>
            {settings.sources
              .filter((s) => s.active)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </NativeSelect>
        )}
      </Labelled>
      <Labelled label="Date received">{(id) => <Input id={id} name="receivedOn" type="date" />}</Labelled>
    </>
  );
}

/** Without `candidateId`: a new person. With it: another position for the same person. */
export function AddCandidate({ settings, candidateId }: { settings: RecruitSettingsView; candidateId?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ view: AddCandidateView; body: Record<string, string> } | null>(null);
  const { run, busy, error, setError } = useAction();
  const openProfile = (id: string) => {
    setOpen(false);
    router.push(`/hr/candidates/${id}`);
  };
  const addTo = (id: string, v: Record<string, string>) => run(() => send('POST', `/recruit/candidates/${id}/applications`, { openingId: v.openingId, sourceId: v.sourceId, receivedOn: v.receivedOn }));
  const save = async (e: FormEvent<HTMLFormElement>) => {
    const v = valuesOf(e);
    if (candidateId) {
      if (await addTo(candidateId, v)) openProfile(candidateId);
      return;
    }
    const res = await run(() => send<AddCandidateView>('POST', '/recruit/candidates', { ...v, expectedCtc: v.expectedCtc?.replace(/,/g, '') }));
    if (res?.created) openProfile(res.candidateId);
    else if (res) setFound({ view: res, body: v });
  };
  const known = found?.view.existing;
  return (
    <>
      <Button
        variant={candidateId ? 'tertiary' : 'primary'}
        size="default"
        onClick={() => {
          setFound(null);
          setError(null);
          setOpen(true);
        }}
      >
        {candidateId ? 'Add another position' : 'Add candidate'}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{known ? 'This candidate already exists.' : candidateId ? 'Another position' : 'Add candidate'}</DialogTitle>
            <DialogDescription>{known ? 'Same mobile number, so nothing was added.' : 'Only the fields marked optional can be left empty. No date means today.'}</DialogDescription>
          </DialogHeader>
          {known && found ? (
            <div className="flex flex-col gap-4">
              <dl className="grid grid-cols-[130px_1fr] gap-y-2 text-sm">
                {[
                  ['Name', known.name],
                  ['Position', known.position ?? 'None'],
                  ['Source', known.source ?? 'None'],
                  ['Last contacted', known.lastContactedAt ? formatDateTime(known.lastContactedAt) : 'Not yet'],
                  ['Stage', known.stage ? RECRUIT_STAGE_LABELS[known.stage] : 'None'],
                ].map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{k}</dt>
                    <dd className="font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
              <ErrorLine>{error}</ErrorLine>
              <DialogFooter>
                <Button variant="tertiary" size="default" disabled={busy} onClick={async () => ((await addTo(known.candidateId, found.body)) ? openProfile(known.candidateId) : null)}>
                  Add this position to them
                </Button>
                <Button onClick={() => openProfile(known.candidateId)}>Open candidate</Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={save} className="flex flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {candidateId ? null : (
                  <>
                    <Labelled label="Name">{(id) => <Input id={id} name="name" required maxLength={120} />}</Labelled>
                    <Labelled label="Mobile number">{(id) => <Input id={id} name="phone" type="tel" required maxLength={40} />}</Labelled>
                  </>
                )}
                <Refs settings={settings} />
                {candidateId ? null : (
                  <>
                    <Labelled label="Email (optional)">{(id) => <Input id={id} name="email" type="email" maxLength={254} />}</Labelled>
                    <Labelled label="Location (optional)">{(id) => <Input id={id} name="location" maxLength={200} />}</Labelled>
                    <Labelled label="Expected CTC, INR (optional)">{(id) => <Input id={id} name="expectedCtc" inputMode="decimal" />}</Labelled>
                  </>
                )}
              </div>
              {settings.openings.some((o) => o.status === 'OPEN') ? null : (
                <p className="text-sm text-muted">
                  There are no open positions yet.{' '}
                  <Link href="/hr/settings" className="text-link underline" onClick={() => setOpen(false)}>
                    Add one in Settings
                  </Link>{' '}
                  first.
                </p>
              )}
              <ErrorLine>{error}</ErrorLine>
              <DialogFooter>
                <Button type="submit" disabled={busy}>
                  {busy ? 'Saving...' : 'Save'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export interface EditField {
  key: string;
  label: string;
  type: 'text' | 'date' | 'money' | 'long' | 'yesno' | { options: Array<{ value: string; label: string }>; none?: string };
  /** Shown only while this other field has this value. */
  when?: { key: string; is: string };
}

/** Edits a set of fields; sends only what changed. */
export function EditFields({ path, fields, initial }: { path: string; fields: EditField[]; initial: Record<string, string | null> }) {
  const start = () => Object.fromEntries(fields.map((f) => [f.key, (f.type === 'money' ? initial[f.key]?.replace(/\.00$/, '') : initial[f.key]) ?? '']));
  const [saved, setSaved] = useState(start);
  const [values, setValues] = useState(start);
  const [done, setDone] = useState(false);
  const { run, busy, error, setError } = useAction();
  const changed = fields.filter((f) => values[f.key] !== saved[f.key]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const missing = fields.find((f) => f.when && values[f.when.key] === f.when.is && saved[f.when.key] !== f.when.is && !values[f.key]);
    if (missing) return setError(`Fill in: ${missing.label}`);
    const body = Object.fromEntries(
      changed.flatMap((f) => {
        const v = values[f.key]!.trim();
        if (f.when && !v) return [];
        return [[f.key, v === '' ? null : f.type === 'yesno' ? v === 'yes' : f.type === 'money' ? v.replace(/,/g, '') : v]];
      }),
    );
    if (await run(() => send('PATCH', path, body))) {
      setSaved(values);
      setDone(true);
    }
  };
  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {fields
          .filter((f) => !f.when || values[f.when.key] === f.when.is)
          .map((f) => (
            <Labelled key={f.key} label={f.label} className={f.type === 'long' ? 'sm:col-span-2' : ''}>
              {(id) => {
                const common = {
                  id,
                  value: values[f.key],
                  onChange: (e: { target: { value: string } }) => {
                    setDone(false);
                    setValues({ ...values, [f.key]: e.target.value });
                  },
                };
                if (f.type === 'long') return <Textarea {...common} maxLength={4000} />;
                if (f.type === 'yesno' || typeof f.type === 'object') {
                  const options = f.type === 'yesno' ? [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] : f.type.options;
                  const none = f.type === 'yesno' ? 'Not yet' : f.type.none;
                  return (
                    <NativeSelect {...common}>
                      {none ? <option value="">{none}</option> : null}
                      {options.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </NativeSelect>
                  );
                }
                return <Input {...common} type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type === 'money' ? 'decimal' : undefined} />;
              }}
            </Labelled>
          ))}
      </div>
      <ErrorLine>{error}</ErrorLine>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy || changed.length === 0}>
          {busy ? 'Saving...' : 'Save'}
        </Button>
        {done && !changed.length ? (
          <span role="status" className="text-sm text-success">
            Saved
          </span>
        ) : null}
      </div>
    </form>
  );
}

export function AddFile({ candidateId }: { candidateId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const { run, busy, error } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        className="sr-only"
        aria-label="Resume or document"
        accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) await run(() => upload(`/recruit/candidates/${candidateId}/files`, file));
          e.target.value = '';
        }}
      />
      <Button variant="tertiary" size="default" className="w-fit" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Adding...' : 'Add resume or document'}
      </Button>
      <ErrorLine>{error}</ErrorLine>
    </div>
  );
}

/** Excel runs text starting with these as a formula, so it gets a quote mark in front. */
const csvCell = (v: string | number) => `"${String(v).replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;

export function ImportCandidates({ settings }: { settings: RecruitSettingsView }) {
  const [file, setFile] = useState<File | null>(null);
  const [view, setView] = useState<RecruitImportView | null>(null);
  const [defaults, setDefaults] = useState({ openingId: '', sourceId: '' });
  const { run, busy, error, setError } = useAction();
  const go = async (save: boolean, f = file, mapping: RecruitImportView['mapping'] | undefined = view?.mapping, d = defaults) => {
    if (!f) return;
    const res = await run(() => sendForm<RecruitImportView>(save ? '/recruit/import' : '/recruit/import/preview', { mapping, openingId: d.openingId || null, sourceId: d.sourceId || null }, [f], 'file'));
    if (res) setView(res);
  };
  const setDefault = (d: typeof defaults) => {
    setDefaults(d);
    if (file) void go(false, file, view?.mapping, d);
  };
  const report = () => {
    if (!view) return;
    const text = [['Row', 'Name', 'Kind', 'Why'], ...view.problems.map((p) => [p.row, p.name, p.kind === 'DUPLICATE' ? 'Duplicate' : 'Not valid', p.why])].map((r) => r.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'import-problems.csv';
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Labelled label="Excel or CSV file">
            {(id) => (
              <Input
                id={id}
                type="file"
                accept=".xlsx,.csv"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setFile(f);
                  setView(null);
                  setError(null);
                  if (f) void go(false, f, undefined);
                }}
              />
            )}
          </Labelled>
          <Labelled label="Position for rows without one">
            {(id) => (
              <NativeSelect id={id} value={defaults.openingId} onChange={(e) => setDefault({ ...defaults, openingId: e.target.value })}>
                <option value="">None</option>
                {settings.openings.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Labelled>
          <Labelled label="Source for rows without one">
            {(id) => (
              <NativeSelect id={id} value={defaults.sourceId} onChange={(e) => setDefault({ ...defaults, sourceId: e.target.value })}>
                <option value="">None</option>
                {settings.sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Labelled>
        </div>
        <p className="text-sm text-muted">The first row names the columns, like Name, Mobile, Position, Source and Date. Nothing is saved until you press Import.</p>
        {busy ? <p role="status" className="text-sm text-muted">Reading the file...</p> : null}
        <ErrorLine>{error}</ErrorLine>
      </Card>

      {view ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Rows in the file" value={view.rows} icon="file" />
            <StatCard label={view.imported ? 'Added' : 'New candidates'} value={view.fresh} icon="users" color="green" />
            <StatCard label="Duplicates, left out" value={view.duplicates} icon="note" color="orange" />
            <StatCard label="Not valid, left out" value={view.invalid} icon="alert" color="red" />
          </div>
          {view.imported ? (
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <p role="status" className="font-medium">
                {view.fresh} added. They are on the calling list now.
              </p>
              <Link href="/hr/calling" className="text-link underline">
                Open the calling list
              </Link>
            </Card>
          ) : (
            <Card className="flex flex-col gap-4">
              <Label>Which column is what</Label>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {IMPORT_FIELDS.map((f) => (
                  <Labelled key={f} label={`${IMPORT_FIELD_LABELS[f]}${f === 'name' || f === 'phone' ? ' (needed)' : ''}`}>
                    {(id) => (
                      <NativeSelect
                        id={id}
                        disabled={busy}
                        value={view.mapping[f] ?? ''}
                        onChange={(e) => {
                          const { [f]: _old, ...rest } = view.mapping;
                          const mapping: Partial<Record<ImportField, number>> = e.target.value === '' ? rest : { ...rest, [f]: Number(e.target.value) };
                          void go(false, file, mapping);
                        }}
                      >
                        <option value="">Not in the file</option>
                        {view.headers.map((h, i) => (h ? <option key={i} value={i}>{h}</option> : null))}
                      </NativeSelect>
                    )}
                  </Labelled>
                ))}
              </div>
              <Button className="w-fit" disabled={busy || view.fresh === 0} onClick={() => go(true)}>
                {view.fresh ? `Import ${view.fresh} new` : 'Nobody new to import'}
              </Button>
            </Card>
          )}
          {view.problems.length ? (
            <Card className="p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
                <Label>Rows left out</Label>
                <Button variant="tertiary" onClick={report}>
                  Download this list
                </Button>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Row</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Why</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.problems.slice(0, 100).map((p) => (
                    <TableRow key={p.row}>
                      <TableCell className="pl-5 tabular-nums">{p.row}</TableCell>
                      <TableCell>{p.name || 'No name'}</TableCell>
                      <TableCell>{p.why}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {view.problems.length > 100 ? <p className="px-5 py-3 text-sm text-muted">First 100 shown. The download has all {view.problems.length}.</p> : null}
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
