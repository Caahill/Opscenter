'use client';
// Ask Accounts for an invoice (PRD 4.4): Pre-Sales on any active client, a PM on their own. Accounts
// makes it, the person who asked approves it, then Accounts sends it. Extra work on a project is billed
// from the project page, where the PM lists the tasks.
import { CURRENCIES, DEPARTMENT_LABELS, INVOICE_TYPE_LABELS, INVOICE_TYPES, type InvoiceType, type BillingOptionsView, type BillingRequestDetailView, type ContractView } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FieldLabel, Input, NativeSelect, SearchSelect, Textarea } from '@opshub/ui';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';

export function RequestInvoice({ options, contract = null }: { options: BillingOptionsView; contract?: ContractView | null }) {
  const router = useRouter();
  const { run, error, busy } = useAction();
  const [open, setOpen] = useState(Boolean(contract));
  const [clientId, setClientId] = useState(contract?.clientId ?? '');
  const contractProjects = options.clients.find((c) => c.id === contract?.clientId)?.projects ?? [];
  const [projectId, setProjectId] = useState(contractProjects.length === 1 ? contractProjects[0]!.id : '');
  const [form, setForm] = useState({
    description: contract ? `Contract ${contract.number}: ${contract.services.join(', ')}${contract.gstPercent ? `. Amount is before GST (${contract.gstPercent}%).` : ''}` : '',
    amount: contract?.subtotal ?? '',
    currency: contract?.currency ?? '',
    invoiceType: 'TAX' as InvoiceType,
  });
  // Still for the contract it was opened from, unless another client is picked.
  const forContract = contract && contract.clientId === clientId ? contract : null;
  // The service's total amount (Clients > Invoice details) fills the amount, when the viewer may see it.
  const pickService = (id: string, projects: BillingOptionsView['clients'][number]['projects'] = []) => {
    setProjectId(id);
    const p = projects.find((x) => x.id === id);
    if (p?.value) setForm((f) => ({ ...f, amount: f.amount || p.value!, currency: f.currency || (p.currency ?? '') }));
  };
  const client = options.clients.find((c) => c.id === clientId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = await run(() =>
      send<BillingRequestDetailView>('POST', '/billing-requests', {
        projectId,
        reason: 'NEW_PACKAGE',
        description: form.description,
        amount: form.amount,
        ...(form.currency ? { currency: form.currency } : {}),
        invoiceType: form.invoiceType,
        taskIds: [],
        ...(forContract ? { contractId: forContract.id } : {}),
      }),
    );
    if (r) {
      setOpen(false);
      router.push(`/billing/${r.id}`);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button type="button" onClick={() => setOpen(true)}>
        Request invoice
      </Button>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Request an invoice</DialogTitle>
          <DialogDescription>Accounts makes the invoice and sends it to you to approve. Once you approve, Accounts sends it to the client.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={submit} id="request-invoice">
          <div className="grid gap-1">
            <FieldLabel>Client</FieldLabel>
            <SearchSelect
              aria-label="Client"
              options={options.clients.map((c) => ({ value: c.id, label: c.name }))}
              value={clientId}
              onChange={(id) => {
                setClientId(id);
                const c = options.clients.find((x) => x.id === id);
                pickService(c?.projects.length === 1 ? c.projects[0]!.id : '', c?.projects);
              }}
              placeholder="Choose a client"
              emptyText={options.clients.length ? 'No matches' : 'No clients with a project yet. A client shows here once it has a project.'}
            />
            {forContract && !client ? (
              <p className="text-[13px] text-warning" role="status">
                {forContract.clientName} has no project yet. The client PM or Admin adds it on the client page, then you can ask for the invoice.
              </p>
            ) : null}
          </div>
          <div className="grid gap-1">
            <FieldLabel>Service</FieldLabel>
            <NativeSelect aria-label="Service" value={projectId} onChange={(e) => pickService(e.target.value, client?.projects)} disabled={!client} required>
              <option value="">{client ? 'Choose a service' : 'Choose a client first'}</option>
              {client?.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {DEPARTMENT_LABELS[p.department]}
                  {p.packageName ? ` · ${p.packageName}` : ''}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <FieldLabel>What to bill</FieldLabel>
            <Textarea
              className="min-h-20"
              aria-label="What to bill"
              placeholder="e.g. SEO package, first month"
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="grid gap-1">
            <FieldLabel>Invoice type</FieldLabel>
            <NativeSelect aria-label="Invoice type" value={form.invoiceType} onChange={(e) => setForm({ ...form, invoiceType: e.target.value as InvoiceType })}>
              {INVOICE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {INVOICE_TYPE_LABELS[t]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid grid-cols-[1fr_100px] gap-2">
            <div className="grid gap-1">
              <FieldLabel>Amount before GST</FieldLabel>
              <Input aria-label="Amount" inputMode="decimal" placeholder="25000" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div className="grid gap-1">
              <FieldLabel>Currency</FieldLabel>
              <NativeSelect aria-label="Currency" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                <option value="">Client&apos;s</option>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
            </div>
          </div>
          {error ? (
            <p className="text-[14px] text-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
        <DialogFooter>
          <Button type="button" variant="tertiary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="request-invoice" disabled={busy || !projectId || !form.description.trim() || !form.amount.trim()}>
            Send to Accounts
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
