'use client';
// Recruitment settings: positions, sources (with other spellings for imports) and departments; and the
// daily resume count for CVs that are not added one by one.
import { OPENING_STATUS_LABELS, OPENING_STATUSES, RECRUIT_SOURCE_KIND_LABELS, RECRUIT_SOURCE_KINDS, type RecruitDepartmentView, type RecruitOpeningView, type RecruitSettingsView, type RecruitSourceView } from '@opshub/shared';
import { Button, Card, Input, Label, NativeSelect } from '@opshub/ui';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { send, useAction } from '@/lib/client';
import { ErrorLine, Labelled, Options, valuesOf } from './actions';

function AddForm({ path, body, button, children }: { path: string; body: (v: Record<string, string>) => object; button: string; children: ReactNode }) {
  const form = useRef<HTMLFormElement>(null);
  const [done, setDone] = useState(false);
  const { run, busy, error } = useAction();
  const save = async (e: FormEvent<HTMLFormElement>) => {
    const v = valuesOf(e);
    setDone(false);
    if (await run(() => send('POST', path, body(v)))) {
      form.current?.reset();
      setDone(true);
    }
  };
  return (
    <form ref={form} onSubmit={save} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        {children}
        <Button type="submit" disabled={busy}>
          {button}
        </Button>
        {done ? (
          <span role="status" className="pb-2 text-sm text-success">
            Saved
          </span>
        ) : null}
      </div>
      <ErrorLine>{error}</ErrorLine>
    </form>
  );
}

/** Saves a cell when you leave it. */
function CellInput({ path, field, value, label, type = 'text', toBody = (v) => v }: { path: string; field: string; value: string; label: string; type?: string; toBody?: (v: string) => unknown }) {
  const { run, error } = useAction();
  return (
    <div className="min-w-0">
      <Input key={value} type={type} aria-label={label} defaultValue={value} onBlur={(e) => (e.target.value !== value ? void run(() => send('PATCH', path, { [field]: toBody(e.target.value.trim()) })) : null)} />
      <ErrorLine>{error}</ErrorLine>
    </div>
  );
}

function CellSelect({ path, field, value, label, options, toBody = (v) => v }: { path: string; field: string; value: string; label: string; options: Array<[string, string]>; toBody?: (v: string) => unknown }) {
  const { run, busy, error } = useAction();
  return (
    <div className="min-w-0">
      <NativeSelect aria-label={label} value={value} disabled={busy} onChange={(e) => void run(() => send('PATCH', path, { [field]: toBody(e.target.value) }))}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </NativeSelect>
      <ErrorLine>{error}</ErrorLine>
    </div>
  );
}
const ACTIVE: Array<[string, string]> = [
  ['yes', 'In use'],
  ['no', 'Not used'],
];

export function OpeningSettings({ openings, departments }: { openings: RecruitOpeningView[]; departments: RecruitDepartmentView[] }) {
  const deps = departments.filter((d) => d.active);
  return (
    <Card className="flex flex-col gap-4">
      <Label>Positions</Label>
      <AddForm path="/recruit/openings" button="Add position" body={(v) => v}>
        <Labelled label="Position" className="w-full sm:w-64">{(id) => <Input id={id} name="title" required maxLength={120} />}</Labelled>
        <Labelled label="Department" className="w-full sm:w-52">
          {(id) => (
            <NativeSelect id={id} name="departmentId">
              {deps.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Labelled>
        <Labelled label="Open since">{(id) => <Input id={id} name="openSince" type="date" />}</Labelled>
      </AddForm>
      {openings.length === 0 ? <p className="text-sm text-muted">No positions yet. Add the ones you are hiring for.</p> : null}
      <ul className="flex flex-col divide-y divide-border">
        {openings.map((o) => (
          <li key={o.id} className="grid gap-2 py-2 sm:grid-cols-[2fr_1.5fr_1fr_1fr]" data-testid="opening-row">
            <CellInput path={`/recruit/openings/${o.id}`} field="title" value={o.title} label="Position name" />
            <CellSelect path={`/recruit/openings/${o.id}`} field="departmentId" value={o.departmentId} label={`Department of ${o.title}`} options={departments.map((d) => [d.id, d.name])} />
            <CellInput path={`/recruit/openings/${o.id}`} field="openSince" type="date" value={o.openSince ?? ''} label={`${o.title} open since`} toBody={(v) => v || null} />
            <CellSelect path={`/recruit/openings/${o.id}`} field="status" value={o.status} label={`Status of ${o.title}`} options={OPENING_STATUSES.map((s) => [s, OPENING_STATUS_LABELS[s]])} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

const names = (s: string | undefined) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean);

export function SourceSettings({ sources }: { sources: RecruitSourceView[] }) {
  return (
    <Card className="flex flex-col gap-4">
      <div>
        <Label>Sources and consultancies</Label>
        <p className="mt-1 text-sm text-muted">Other spellings are matched when you import a file, like Naukari for Naukri. Separate them with commas.</p>
      </div>
      <AddForm path="/recruit/sources" button="Add source" body={(v) => ({ ...v, aliases: names(v.aliases) })}>
        <Labelled label="Name" className="w-full sm:w-52">{(id) => <Input id={id} name="name" required maxLength={80} />}</Labelled>
        <Labelled label="Kind" className="w-full sm:w-44">{(id) => <Options id={id} name="kind" values={RECRUIT_SOURCE_KINDS} labels={RECRUIT_SOURCE_KIND_LABELS} />}</Labelled>
        <Labelled label="Other spellings (optional)" className="w-full sm:w-64">{(id) => <Input id={id} name="aliases" />}</Labelled>
      </AddForm>
      <ul className="flex flex-col divide-y divide-border">
        {sources.map((s) => (
          <li key={s.id} className="grid gap-2 py-2 sm:grid-cols-[1.5fr_1fr_2fr_1fr]">
            <CellInput path={`/recruit/sources/${s.id}`} field="name" value={s.name} label="Source name" />
            <CellSelect path={`/recruit/sources/${s.id}`} field="kind" value={s.kind} label={`Kind of ${s.name}`} options={RECRUIT_SOURCE_KINDS.map((k) => [k, RECRUIT_SOURCE_KIND_LABELS[k]])} />
            <CellInput path={`/recruit/sources/${s.id}`} field="aliases" value={s.aliases.join(', ')} label={`Other spellings of ${s.name}`} toBody={names} />
            <CellSelect path={`/recruit/sources/${s.id}`} field="active" value={s.active ? 'yes' : 'no'} label={`${s.name} in use`} options={ACTIVE} toBody={(v) => v === 'yes'} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function DepartmentSettings({ departments }: { departments: RecruitDepartmentView[] }) {
  return (
    <Card className="flex flex-col gap-4">
      <Label>Hiring departments</Label>
      <AddForm path="/recruit/departments" button="Add department" body={(v) => v}>
        <Labelled label="Name" className="w-full sm:w-64">{(id) => <Input id={id} name="name" required maxLength={80} />}</Labelled>
      </AddForm>
      <ul className="grid gap-x-6 sm:grid-cols-2">
        {departments.map((d) => (
          <li key={d.id} className="grid grid-cols-[2fr_1fr] gap-2 py-1.5">
            <CellInput path={`/recruit/departments/${d.id}`} field="name" value={d.name} label="Department name" />
            <CellSelect path={`/recruit/departments/${d.id}`} field="active" value={d.active ? 'yes' : 'no'} label={`${d.name} in use`} options={ACTIVE} toBody={(v) => v === 'yes'} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function IntakeForm({ settings }: { settings: RecruitSettingsView }) {
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <Label>Add a resume count</Label>
        <p className="mt-1 text-sm text-muted">For resumes you did not add one by one, like a job board&apos;s daily total. Added and imported candidates are counted already.</p>
      </div>
      <AddForm path="/recruit/intakes" button="Add count" body={(v) => ({ ...v, count: Number(v.count) })}>
        <Labelled label="Date">{(id) => <Input id={id} name="date" type="date" required />}</Labelled>
        <Labelled label="Position" className="w-full sm:w-52">
          {(id) => (
            <NativeSelect id={id} name="openingId" required>
              {settings.openings.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </NativeSelect>
          )}
        </Labelled>
        <Labelled label="Source" className="w-full sm:w-44">
          {(id) => (
            <NativeSelect id={id} name="sourceId" required>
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
        <Labelled label="Resumes" className="w-28">{(id) => <Input id={id} name="count" type="number" min={1} max={5000} required />}</Labelled>
      </AddForm>
    </Card>
  );
}
