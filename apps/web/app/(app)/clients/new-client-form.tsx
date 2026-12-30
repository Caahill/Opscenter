'use client';
import { MARKETS, type ClientView } from '@opshub/shared';
import { Button, Card, FieldLabel, Input, Label, NativeSelect, PageHeader } from '@opshub/ui';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { send, useAction } from '@/lib/client';

/** Personal mail providers: a whole provider cannot belong to one client, so these people are added as contacts. */
const WEBMAIL = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'aol.com', 'rediffmail.com', 'proton.me', 'protonmail.com', 'zoho.com', 'yandex.com', 'gmx.com']);
const DOMAIN = /^[a-z0-9.-]+\.[a-z]{2,}$/;

/** Plain-language problem with the domains box, or null when it is fine. */
export function domainProblem(raw: string): string | null {
  for (const d of raw
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean)) {
    const host = d.includes('@') ? d.split('@')[1]! : d;
    if (WEBMAIL.has(host)) return `${host} is a personal mail provider, so it cannot link to one client. Leave this empty, create the client, then add the person's email as a contact on the client page.`;
    if (d.includes('@')) return `Put only the part after the @, like ${host}. The person's full email goes in as a contact on the client page.`;
    if (!DOMAIN.test(d)) return `${d} is not a domain. Use the part after the @ in the client's work email, like democlient.com.`;
  }
  return null;
}

/** The Clients heading, with the New client button and its form under it for people who may add one. */
export function ClientsHeader({ canCreate, count, which }: { canCreate: boolean; count: string; which: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader
        title="Clients"
        count={count}
        description="Open work, this month's progress and time spent for each client. Click a client to see everything about it."
        actions={
          <>
            {which}
            {canCreate && !open ? (
              <Button onClick={() => setOpen(true)}>
                <Icon name="plus" size={16} /> New client
              </Button>
            ) : null}
          </>
        }
      />
      {canCreate && open ? <NewClientForm onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function NewClientForm({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { run, error, busy, setError } = useAction();
  const [form, setForm] = useState({ companyName: '', website: '', market: 'IN', emailDomains: '' });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = domainProblem(form.emailDomains);
    if (problem) return setError(problem);
    const created = await run(() =>
      send<ClientView>('POST', '/clients', {
        companyName: form.companyName,
        website: form.website || null,
        market: form.market,
        emailDomains: form.emailDomains
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean),
      }),
    );
    if (created) router.push(`/clients/${created.id}`);
  }

  return (
    <Card className="mb-2">
      <Label>New client</Label>
      <form onSubmit={submit} className="mt-3 grid gap-4 md:grid-cols-2" aria-label="New client">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="client-name">Company name</FieldLabel>
          <Input id="client-name" placeholder="e.g. Demo Co" required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="client-website">Website</FieldLabel>
          <Input id="client-website" placeholder="e.g. democlient.com" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="client-market">Market</FieldLabel>
          <NativeSelect id="client-market" value={form.market} onChange={(e) => setForm({ ...form, market: e.target.value })}>
            {MARKETS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="client-domains">Client email domain (optional)</FieldLabel>
          <Input
            id="client-domains"
            placeholder="e.g. democlient.com"
            value={form.emailDomains}
            onChange={(e) => {
              setForm({ ...form, emailDomains: e.target.value });
              setError(null);
            }}
          />
          <p className="text-[12px] text-muted">The part after the @ in their work email. Emails from it link to this client. Personal addresses like Gmail go in as contacts after you create the client.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <Button type="submit" disabled={busy}>
            Create client
          </Button>
          <Button type="button" variant="tertiary" onClick={onClose}>
            Cancel
          </Button>
          {error ? (
            <p role="alert" className="text-[14px] text-error">
              {error}
            </p>
          ) : null}
        </div>
      </form>
    </Card>
  );
}
