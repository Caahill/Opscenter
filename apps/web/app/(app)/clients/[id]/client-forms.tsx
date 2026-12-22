'use client';
import {
  CLIENT_STATUS_LABELS,
  CLIENT_STATUSES,
  CONTACT_ROLE_LABELS,
  CONTACT_ROLES,
  DEPARTMENT_LABELS,
  DEPARTMENTS,
  DURATION_LABELS,
  DURATIONS,
  MARKETS,
  PAYMENT_TERMS,
  PAYMENT_TERMS_LABELS,
  type ClientStatus,
  type ClientView,
  type Department,
  type PackageView,
  type ProjectDetailView,
  type ProjectView,
  type TeamView,
  type UserView,
} from '@opshub/shared';
import { Button, Input, Label, NativeSelect, Textarea } from '@opshub/ui';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';

/** Edit the client's details and status. Deactivating keeps every project, task and report. */
export function EditClientForm({ client, users }: { client: ClientView; users: UserView[] }) {
  const { run, error, busy } = useAction();
  const [open, setOpen] = useState(false);
  const initial = {
    companyName: client.companyName ?? '',
    website: client.website ?? '',
    market: client.market ?? 'IN',
    status: client.status ?? 'ACTIVE',
    taxId: client.taxId ?? '',
    billingAddress: client.billingAddress ?? '',
    salesOwnerId: client.salesOwnerId ?? '',
  };
  const [form, setForm] = useState(initial);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (form.status !== 'ACTIVE' && initial.status === 'ACTIVE' && !window.confirm(`Set this client to ${CLIENT_STATUS_LABELS[form.status]}? Its projects, tasks and history stay. No new work can start until it is active again.`)) return;
    const ok = await run(() =>
      send('PATCH', `/clients/${client.id}`, {
        companyName: form.companyName,
        website: form.website || null,
        market: form.market,
        status: form.status,
        taxId: form.taxId.trim() || null,
        billingAddress: form.billingAddress.trim() || null,
        salesOwnerId: form.salesOwnerId || null,
      }),
    );
    if (ok) setOpen(false);
  }

  if (!open) {
    return (
      <Button variant="tertiary" onClick={() => setOpen(true)} data-testid="edit-client">
        Edit client
      </Button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-2 grid gap-2 sm:grid-cols-2" data-testid="edit-client-form">
      <Input aria-label="Company name" placeholder="Company name" required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
      <Input aria-label="Website" placeholder="Website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
      <NativeSelect value={form.market} onChange={(e) => setForm({ ...form, market: e.target.value })} aria-label="Market">
        {MARKETS.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </NativeSelect>
      <NativeSelect value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ClientStatus })} aria-label="Client status">
        {CLIENT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {CLIENT_STATUS_LABELS[s]}
          </option>
        ))}
      </NativeSelect>
      <Input aria-label="GST number" placeholder="GST number (domestic clients)" value={form.taxId} onChange={(e) => setForm({ ...form, taxId: e.target.value })} />
      <NativeSelect value={form.salesOwnerId} onChange={(e) => setForm({ ...form, salesOwnerId: e.target.value })} aria-label="Sales person">
        <option value="">No sales person</option>
        {users
          .filter((u) => u.active)
          .map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
      </NativeSelect>
      <Textarea
        className="min-h-16 sm:col-span-2"
        aria-label="Billing address"
        placeholder="Billing address, as it goes on the invoice"
        value={form.billingAddress}
        onChange={(e) => setForm({ ...form, billingAddress: e.target.value })}
      />
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={busy}>
          Save
        </Button>
        <Button type="button" variant="tertiary" onClick={() => { setForm(initial); setOpen(false); }}>
          Cancel
        </Button>
      </div>
      {error ? <p className="text-[14px] text-error sm:col-span-2">{error}</p> : null}
    </form>
  );
}

export function AddContactForm({ clientId }: { clientId: string }) {
  const { run, error, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ role: 'MARKETING', name: '', email: '', phone: '' });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() =>
      send('POST', `/clients/${clientId}/contacts`, {
        role: form.role,
        name: form.name,
        email: form.email || null,
        phone: form.phone || null,
      }),
    );
    if (ok) {
      setForm({ role: 'MARKETING', name: '', email: '', phone: '' });
      setOpen(false);
    }
  }

  if (!open) {
    return (
      <Button variant="tertiary" className="mt-4" onClick={() => setOpen(true)}>
        Add contact
      </Button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-4 grid gap-2">
      <NativeSelect value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} aria-label="Contact role">
        {CONTACT_ROLES.map((r) => (
          <option key={r} value={r}>
            {CONTACT_ROLE_LABELS[r]}
          </option>
        ))}
      </NativeSelect>
      <Input placeholder="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <Input placeholder="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      <Input placeholder="Phone with country code" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
      <p className="text-[12px] text-muted">Stored encrypted. Only you and the Admin see these details; everyone else sees the role label.</p>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          Save contact
        </Button>
        <Button type="button" variant="tertiary" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {error ? <p className="text-[14px] text-error">{error}</p> : null}
    </form>
  );
}

export function StartProjectForm({ clientId, packages, teams }: { clientId: string; packages: PackageView[]; teams: TeamView[] }) {
  const router = useRouter();
  const { run, error, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [department, setDepartment] = useState<Department>('SEO');
  const [packageId, setPackageId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [value, setValue] = useState('');
  const deptPackages = packages.filter((p) => p.department === department);
  const deptTeams = teams.filter((t) => t.department === department);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const created = await run(() =>
      send<ProjectDetailView>('POST', '/projects', {
        clientId,
        department,
        packageId: packageId || null,
        teamId: teamId || undefined,
        startDate,
        endDate: endDate || null,
        renewalDate: endDate || null,
        value: value || null,
      }),
    );
    if (created) router.push(`/projects/${created.id}`);
  }

  if (!open) {
    return (
      <Button className="mt-4" onClick={() => setOpen(true)}>
        Start a project
      </Button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-4 grid gap-3 rounded-lg border border-border p-3 md:grid-cols-2">
      <Label className="md:col-span-2">Start a project</Label>
      <NativeSelect
        value={department}
        onChange={(e) => {
          setDepartment(e.target.value as Department);
          setPackageId('');
          setTeamId('');
        }}
        aria-label="Department">
        {DEPARTMENTS.map((d) => (
          <option key={d} value={d}>
            {DEPARTMENT_LABELS[d]}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect value={packageId} onChange={(e) => setPackageId(e.target.value)} aria-label="Package">
        <option value="">No package</option>
        {deptPackages.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </NativeSelect>
      <NativeSelect value={teamId} onChange={(e) => setTeamId(e.target.value)} aria-label="Team">
        <option value="">Default team</option>
        {deptTeams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </NativeSelect>
      <label className="text-[13px] text-muted">
        Start date
        <Input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
      </label>
      <label className="text-[13px] text-muted">
        End or renewal date (retainers and AMC)
        <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
      </label>
      <label className="text-[13px] text-muted">
        Project value (INR, PM and Admin only)
        <Input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
      <div className="flex items-center gap-2 md:col-span-2">
        <Button type="submit" disabled={busy}>
          Create project
        </Button>
        <Button type="button" variant="tertiary" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        {error ? <p className="text-[14px] text-error">{error}</p> : null}
      </div>
    </form>
  );
}

/** What Accounts puts on the invoice for one service: amount, package details, duration and payment terms. */
export function ServiceInvoiceForm({ project }: { project: ProjectView }) {
  const { run, error, busy } = useAction();
  const [open, setOpen] = useState(false);
  const initial = {
    value: project.value ?? '',
    packageDetails: project.packageDetails ?? '',
    duration: project.duration ?? '',
    billingCycle: project.billingCycle ?? '',
  };
  const [form, setForm] = useState(initial);
  const closed = project.statusType === 'DONE' || project.statusType === 'STOPPED';
  if (closed) return null;
  if (!open) {
    return (
      <Button variant="tertiary" onClick={() => setOpen(true)} aria-label={`Invoice details for ${project.department ? DEPARTMENT_LABELS[project.department] : 'this service'}`}>
        Invoice details
      </Button>
    );
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() =>
      send('PATCH', `/projects/${project.id}`, {
        value: form.value.trim() || null,
        packageDetails: form.packageDetails.trim() || null,
        duration: form.duration || null,
        billingCycle: form.billingCycle || null,
      }),
    );
    if (ok) setOpen(false);
  }
  return (
    <form onSubmit={submit} className="mt-2 grid w-full gap-2 rounded-lg border border-border bg-canvas p-3 sm:grid-cols-3" aria-label="Invoice details">
      <label className="text-[13px] text-muted">
        Total amount
        <Input inputMode="decimal" placeholder="e.g. 50000" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
      </label>
      <label className="text-[13px] text-muted">
        Duration
        <NativeSelect value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })}>
          <option value="">Not set</option>
          {DURATIONS.map((d) => (
            <option key={d} value={d}>
              {DURATION_LABELS[d]}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="text-[13px] text-muted">
        Payment terms
        <NativeSelect value={form.billingCycle} onChange={(e) => setForm({ ...form, billingCycle: e.target.value })}>
          <option value="">Not set</option>
          {PAYMENT_TERMS.map((t) => (
            <option key={t} value={t}>
              {PAYMENT_TERMS_LABELS[t]}
            </option>
          ))}
          {form.billingCycle && !(PAYMENT_TERMS as readonly string[]).includes(form.billingCycle) ? <option value={form.billingCycle}>{form.billingCycle}</option> : null}
        </NativeSelect>
      </label>
      <label className="text-[13px] text-muted sm:col-span-3">
        Package details
        <Textarea
          className="min-h-24"
          placeholder={'Keywords: 100, Backlinks: 200 (per month)\nComplete on-page and off-page optimization\nSEO blogs: 2 per month'}
          value={form.packageDetails}
          onChange={(e) => setForm({ ...form, packageDetails: e.target.value })}
        />
      </label>
      <div className="flex gap-2 sm:col-span-3">
        <Button type="submit" disabled={busy}>
          Save
        </Button>
        <Button type="button" variant="tertiary" onClick={() => { setForm(initial); setOpen(false); }}>
          Cancel
        </Button>
      </div>
      {error ? <p className="text-[14px] text-error sm:col-span-3">{error}</p> : null}
    </form>
  );
}
