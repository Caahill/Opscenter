'use client';
// Quotations (PRD 4.6): the form (lead or client, services from the price list with price and timeline
// that can be changed), the actions on a quotation, and Admin's price list.
import {
  type AddOnView,
  CURRENCIES,
  MARKETS,
  MARKET_CURRENCY,
  QUOTE_STATUS_LABELS,
  QUOTE_UNITS,
  QUOTE_UNIT_LABELS,
  previewTotals,
  scopeFromTemplate,
  type QuoteClientOption,
  type QuotePriceView,
  type QuoteScope,
  type QuoteStatus,
  type QuoteTemplateView,
  type QuoteUnit,
  type QuoteView,
  type TimelinePhase,
  type UserView,
} from '@opshub/shared';
import { Button, Card, Chip, Input, Label, NativeSelect, SearchSelect, Textarea, useConfirm } from '@opshub/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';
import { formatMoney } from '@/lib/format';
import { ScopeEditor, TemplatePicker, scopeNeedsPlan } from './quote-templates';

const TONE: Record<QuoteStatus, 'neutral' | 'accent' | 'success' | 'warning' | 'muted' | 'danger'> = {
  DRAFT: 'neutral',
  SENT: 'warning',
  REPLIED: 'accent',
  WON: 'success',
  LOST: 'danger',
  CANCELLED: 'muted',
};
export const QuoteStatusChip = ({ status }: { status: QuoteStatus }) => <Chip tone={TONE[status]}>{QUOTE_STATUS_LABELS[status]}</Chip>;

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const COUNTRY: Record<(typeof MARKETS)[number], string> = {
  IN: 'India',
  AE: 'UAE',
  SA: 'Saudi Arabia',
  AU: 'Australia',
  UK: 'United Kingdom',
  CA: 'Canada',
  US: 'United States',
  NZ: 'New Zealand',
};
const weeksOf = (t: TimelinePhase[]) => t.reduce((s, p) => s + p.weeks, 0);

/** Phases with weeks; used on quotation lines and on the price list. */
export function TimelineEditor({ value, onChange, label }: { value: TimelinePhase[]; onChange: (v: TimelinePhase[]) => void; label: string }) {
  const set = (i: number, patch: Partial<TimelinePhase>) => onChange(value.map((p, n) => (n === i ? { ...p, ...patch } : p)));
  return (
    <div className="grid gap-1.5" role="group" aria-label={label}>
      {value.map((p, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input aria-label={`Phase ${i + 1}`} value={p.phase} onChange={(e) => set(i, { phase: e.target.value })} placeholder="Phase, e.g. Design" />
          <Input aria-label={`Weeks for phase ${i + 1}`} type="number" min={1} max={104} className="w-20" value={p.weeks} onChange={(e) => set(i, { weeks: Math.max(1, Number(e.target.value) || 1) })} />
          <span className="text-[13px] text-muted">wk</span>
          <Button type="button" variant="ghost" aria-label={`Remove phase ${i + 1}`} onClick={() => onChange(value.filter((_, n) => n !== i))}>
            Remove
          </Button>
        </div>
      ))}
      <div className="flex items-center gap-3">
        <Button type="button" variant="tertiary" onClick={() => onChange([...value, { phase: '', weeks: 1 }])}>
          Add phase
        </Button>
        {value.length ? <span className="text-[13px] text-muted">{weeksOf(value)} weeks in all</span> : null}
      </div>
    </div>
  );
}

interface Line {
  key: number;
  priceId: string | null;
  name: string;
  description: string;
  unit: QuoteUnit;
  price: string;
  timeline: TimelinePhase[];
  templateId: string;
  scope: QuoteScope | null;
}

let nextKey = 1;

/** New lead: the company and the one contact the quotation goes to. */
function LeadForm({ pms, me, onAdded, onClose }: { pms: UserView[]; me: string; onAdded: (c: QuoteClientOption) => void; onClose: () => void }) {
  const { run, busy, error } = useAction();
  const [f, setF] = useState({ companyName: '', website: '', market: 'IN', pmId: pms.some((p) => p.id === me) ? me : (pms[0]?.id ?? ''), name: '', email: '', phone: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="grid gap-2 rounded-lg border border-border p-3" role="group" aria-label="New lead">
      <p className="text-[14px] font-semibold">New lead</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input aria-label="Company name" placeholder="Company name" value={f.companyName} onChange={set('companyName')} />
        <Input aria-label="Website" placeholder="Website (optional)" value={f.website} onChange={set('website')} />
        <label className="text-[13px] text-muted">
          Country
          <NativeSelect aria-label="Country" value={f.market} onChange={set('market')}>
            {MARKETS.map((m) => (
              <option key={m} value={m}>
                {COUNTRY[m]}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="text-[13px] text-muted">
          PM if won
          <NativeSelect aria-label="PM if won" value={f.pmId} onChange={set('pmId')}>
            {pms.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <Input aria-label="Contact name" placeholder="Contact name" value={f.name} onChange={set('name')} />
        <Input aria-label="Contact email" type="email" placeholder="Contact email" value={f.email} onChange={set('email')} />
        <Input aria-label="Contact phone" placeholder="Phone (optional)" value={f.phone} onChange={set('phone')} />
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          disabled={busy || !f.companyName.trim() || !f.name.trim() || !f.email.trim() || !f.pmId}
          onClick={async () => {
            const c = await run(() =>
              send<QuoteClientOption>('POST', '/leads', {
                companyName: f.companyName,
                website: f.website.trim() || null,
                market: f.market,
                pmId: f.pmId,
                contact: { role: 'DECISION_MAKER', name: f.name, email: f.email, phone: f.phone.trim() || null },
              }),
            );
            if (c) onAdded(c);
          }}
        >
          Add lead
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
      {error ? <p className="text-[14px] text-error">{error}</p> : null}
    </div>
  );
}

export function QuoteForm({
  clients: initialClients,
  prices,
  templates,
  pms,
  me,
  quote,
  defaultClientId,
  addOn,
}: {
  clients: QuoteClientOption[];
  prices: QuotePriceView[];
  templates: QuoteTemplateView[];
  pms: UserView[];
  me: string;
  quote?: QuoteView;
  defaultClientId?: string;
  /** The add-on request this quotation answers (PRD 4.7): its client and a line are filled in. */
  addOn?: AddOnView;
}) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  const [clients, setClients] = useState(initialClients);
  const [addingLead, setAddingLead] = useState(false);
  const startClient = clients.find((c) => c.id === (quote?.clientId ?? defaultClientId));
  const [clientId, setClientId] = useState(startClient?.id ?? '');
  const [contactId, setContactId] = useState(quote?.contactId ?? startClient?.contacts[0]?.id ?? '');
  const [currency, setCurrency] = useState<string>(quote?.currency ?? MARKET_CURRENCY[startClient?.market ?? 'IN'] ?? 'INR');
  const [gst, setGst] = useState(quote ? quote.gstPercent !== null : (startClient?.market ?? 'IN') === 'IN');
  const [validUntil, setValidUntil] = useState(quote?.validUntil ?? '');
  const [notes, setNotes] = useState(quote?.notes ?? '');
  const [lines, setLines] = useState<Line[]>(
    quote
      ? quote.items.map((i) => ({ key: nextKey++, priceId: null, name: i.name, description: i.description ?? '', unit: i.unit, price: i.price ?? '', timeline: i.timeline, templateId: '', scope: i.scope }))
      : addOn
        ? [{ key: nextKey++, priceId: null, name: `${addOn.item} x ${addOn.quantity}`, description: '', unit: 'ONE_TIME' as QuoteUnit, price: '', timeline: [], templateId: '', scope: null }]
        : [],
  );
  const client = clients.find((c) => c.id === clientId);

  const pickClient = (id: string, list = clients, contact?: string | null) => {
    const c = list.find((x) => x.id === id);
    setClientId(id);
    setContactId(contact ?? c?.contacts[0]?.id ?? '');
    if (c && !quote) {
      setCurrency(MARKET_CURRENCY[c.market] ?? 'INR');
      setGst(c.market === 'IN');
    }
  };

  const groups = useMemo(() => {
    const m = new Map<string, QuotePriceView[]>();
    for (const p of prices) m.set(p.group, [...(m.get(p.group) ?? []), p]);
    return [...m.entries()];
  }, [prices]);

  const addFromPrice = (p: QuotePriceView) => {
    const t = templates.find((x) => x.id === p.templateId);
    setLines((ls) => [
      ...ls,
      { key: nextKey++, priceId: p.id, name: p.name, description: p.description ?? '', unit: p.unit, price: p.price && p.currency === currency ? p.price : '', timeline: p.timeline, templateId: t?.id ?? '', scope: t ? scopeFromTemplate(t, p.plan) : null },
    ]);
  };
  const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const totals = previewTotals(
    lines.map((l) => (MONEY.test(l.price) ? l.price : '0')),
    gst,
  );
  const badPrice = lines.some((l) => !MONEY.test(l.price));
  const noPlan = lines.some((l) => scopeNeedsPlan(templates, l.templateId, l.scope));
  const badPhase = lines.some((l) => l.timeline.some((p) => !p.phase.trim()));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = {
      contactId: contactId || null,
      currency,
      gst,
      notes: notes.trim() || null,
      ...(validUntil ? { validUntil } : {}),
      items: lines.map((l) => ({ priceId: l.priceId, name: l.name, description: l.description.trim() || null, unit: l.unit, price: l.price, timeline: l.timeline, scope: l.scope })),
    };
    const saved = await run(() => (quote ? send<QuoteView>('PATCH', `/quotes/${quote.id}`, body) : send<QuoteView>('POST', '/quotes', { ...body, clientId, ...(addOn ? { addOnRequestId: addOn.id } : {}) })));
    if (saved) router.push(`/quotes/${saved.id}`);
  };

  return (
    <form className="grid gap-4" aria-label="Quotation" onSubmit={submit}>
      {addOn && !quote ? (
        <Card className="text-[14px]" data-testid="add-on-source">
          <Label>For an add-on request</Label>
          <p className="mt-1">
            <span className="font-semibold">
              {addOn.item} x {addOn.quantity}
            </span>{' '}
            for {addOn.clientName}, asked by {addOn.requestedByName ?? 'someone'}
          </p>
          <p className="mt-1 text-muted">{addOn.reason}</p>
          <p className="mt-1 text-[12px] text-muted">When this quotation is marked Won, they are told to go ahead.</p>
        </Card>
      ) : null}
      <Card className="grid gap-3">
        <Label>For</Label>
        {quote ? (
          <p className="text-[15px] font-semibold">{quote.clientName}</p>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-72 flex-1">
              <SearchSelect
                aria-label="Client or lead"
                placeholder="Search clients and leads"
                options={clients.map((c) => ({ value: c.id, label: c.companyName, hint: c.isLead ? 'Lead' : undefined }))}
                value={clientId}
                onChange={(id) => pickClient(id)}
              />
            </div>
            {!addingLead ? (
              <Button type="button" variant="tertiary" onClick={() => setAddingLead(true)}>
                New lead
              </Button>
            ) : null}
          </div>
        )}
        {addingLead ? (
          <LeadForm
            pms={pms}
            me={me}
            onClose={() => setAddingLead(false)}
            onAdded={(c) => {
              const list = [c, ...clients.filter((x) => x.id !== c.id)];
              setClients(list);
              pickClient(c.id, list, c.newContactId);
              setAddingLead(false);
            }}
          />
        ) : null}
        {client ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-[13px] text-muted">
              Send to
              <NativeSelect aria-label="Send to" value={contactId} onChange={(e) => setContactId(e.target.value)}>
                <option value="">Pick later</option>
                {client.contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <label className="text-[13px] text-muted">
              Currency
              <NativeSelect aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
            </label>
            <label className="text-[13px] text-muted">
              Valid until
              <Input aria-label="Valid until" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
              {!validUntil ? <span className="text-[12px]">30 days from today if left empty</span> : null}
            </label>
            {client.contacts.length === 0 ? <p className="text-[13px] text-warning sm:col-span-3">This client has no contact with an email yet. Add one on the client page before sending.</p> : null}
          </div>
        ) : null}
      </Card>

      <Card className="grid gap-3">
        <Label>Services</Label>
        {lines.map((l, i) => (
          <div key={l.key} className="grid gap-2 rounded-lg border border-border p-3" role="group" aria-label={`Service ${i + 1}`}>
            <div className="grid gap-2 sm:grid-cols-[1fr_140px_170px]">
              <Input aria-label="Service name" value={l.name} onChange={(e) => setLine(l.key, { name: e.target.value })} />
              <NativeSelect aria-label="Billing" value={l.unit} onChange={(e) => setLine(l.key, { unit: e.target.value as QuoteUnit })}>
                {QUOTE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {QUOTE_UNIT_LABELS[u]}
                  </option>
                ))}
              </NativeSelect>
              <Input aria-label="Price" inputMode="decimal" placeholder={`Price in ${currency}`} value={l.price} onChange={(e) => setLine(l.key, { price: e.target.value.replace(/[, ]/g, '') })} />
            </div>
            <Textarea className="min-h-14" aria-label="What is included" placeholder="What is included (printed under the service)" value={l.description} onChange={(e) => setLine(l.key, { description: e.target.value })} />
            <details>
              <summary className="cursor-pointer text-[13px] text-muted">Timeline: {l.timeline.length ? `${weeksOf(l.timeline)} weeks, ${l.timeline.length} phases` : 'none'}</summary>
              <div className="mt-2">
                <TimelineEditor label={`Timeline for ${l.name || `service ${i + 1}`}`} value={l.timeline} onChange={(t) => setLine(l.key, { timeline: t })} />
              </div>
            </details>
            <ScopeEditor label={`Template for ${l.name || `service ${i + 1}`}`} templates={templates} templateId={l.templateId} scope={l.scope} onChange={(templateId, scope) => setLine(l.key, { templateId, scope })} />
            <div>
              <Button type="button" variant="ghost" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                Remove service
              </Button>
            </div>
          </div>
        ))}
        <div className="grid gap-2">
          {groups.map(([group, rows]) => (
            <div key={group} className="flex flex-wrap items-center gap-2">
              <span className="w-32 text-[13px] text-muted">{group}</span>
              {rows.map((p) => (
                <Button key={p.id} type="button" variant="tertiary" onClick={() => addFromPrice(p)}>
                  + {p.name}
                </Button>
              ))}
            </div>
          ))}
          <div>
            <Button type="button" variant="ghost" onClick={() => setLines((ls) => [...ls, { key: nextKey++, priceId: null, name: '', description: '', unit: 'ONE_TIME', price: '', timeline: [], templateId: '', scope: null }])}>
              + Something else
            </Button>
          </div>
        </div>
      </Card>

      <Card className="grid gap-3">
        <Label>Notes and total</Label>
        <Textarea className="min-h-20" aria-label="Notes" placeholder="Notes printed on the quotation (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <label className="flex items-center gap-2 text-[14px]">
          <input type="checkbox" checked={gst} onChange={(e) => setGst(e.target.checked)} /> Add GST at 18%
        </label>
        <dl className="ml-auto grid w-72 grid-cols-2 gap-1 text-[14px]" data-testid="quote-totals">
          <dt className="text-muted">Subtotal</dt>
          <dd className="text-right">{formatMoney(totals.subtotal, currency)}</dd>
          {gst ? (
            <>
              <dt className="text-muted">GST (18%)</dt>
              <dd className="text-right">{formatMoney(totals.tax, currency)}</dd>
            </>
          ) : null}
          <dt className="font-semibold">Total</dt>
          <dd className="text-right font-semibold">{formatMoney(totals.total, currency)}</dd>
        </dl>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy || !clientId || !lines.length || badPrice || badPhase || noPlan || lines.some((l) => !l.name.trim())}>
          {quote ? 'Save changes' : 'Save draft'}
        </Button>
        <span className="text-[13px] text-muted">
          {!lines.length ? 'Add at least one service.' : badPrice ? 'Every service needs a price, like 45000.' : badPhase ? 'Every timeline phase needs a name.' : noPlan ? 'Pick a plan for every service that has plans.' : 'You can check the PDF before sending.'}
        </span>
      </div>
      {error ? <p className="text-[14px] text-error">{error}</p> : null}
    </form>
  );
}

export function QuoteActions({ quote }: { quote: QuoteView }) {
  const router = useRouter();
  const [confirm, confirmDialog] = useConfirm();
  const { run, busy, error } = useAction();
  const [lost, setLost] = useState(false);
  const [reason, setReason] = useState('');
  const can = quote.can;
  if (!can.length && !quote.contractId) return null;
  return (
    <Card className="grid content-start gap-2">
      <Label>Next step</Label>
      {can.includes('SEND') ? (
        <>
          <Button
            disabled={busy || !quote.contactId}
            onClick={async () => {
              const yes = await confirm({
                title: `Email quotation ${quote.number}?`,
                description: `The PDF goes to ${quote.contactLabel ?? 'the contact'} at ${quote.clientName} from the shared mailbox. It shows in their email thread.`,
                confirmLabel: 'Send quotation',
              });
              if (yes) await run(() => send('POST', `/quotes/${quote.id}/send`));
            }}
          >
            Send to client
          </Button>
          {!quote.contactId ? <p className="text-[13px] text-muted">Pick who it goes to first (Edit).</p> : null}
        </>
      ) : null}
      {can.includes('EDIT') ? (
        <Button variant="tertiary" onClick={() => router.push(`/quotes/${quote.id}/edit`)}>
          Edit
        </Button>
      ) : null}
      {can.includes('WON') ? (
        <Button
          disabled={busy}
          onClick={async () => {
            const yes = await confirm({ title: 'Mark this quotation won?', description: quote.isLead ? `${quote.clientName} becomes an active client.` : undefined, confirmLabel: 'Mark won' });
            if (yes) await run(() => send('POST', `/quotes/${quote.id}/won`));
          }}
        >
          Mark won
        </Button>
      ) : null}
      {can.includes('CONTRACT') ? (
        <Button disabled={busy} onClick={() => void run(() => send('POST', `/quotes/${quote.id}/contract`))}>
          Make contract
        </Button>
      ) : null}
      {quote.contractId ? (
        <Link href={`/contracts/${quote.contractId}`} className="text-[14px] text-link">
          Open contract {quote.contractNumber}
        </Link>
      ) : null}
      {can.includes('LOST') ? (
        lost ? (
          <div className="grid gap-2">
            <Textarea className="min-h-14" aria-label="Why it was lost" placeholder="Why it was lost" value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="flex gap-2">
              <Button variant="tertiary" disabled={busy || !reason.trim()} onClick={async () => (await run(() => send('POST', `/quotes/${quote.id}/lost`, { reason }))) && setLost(false)}>
                Mark lost
              </Button>
              <Button variant="ghost" onClick={() => setLost(false)}>
                Back
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="tertiary" onClick={() => setLost(true)}>
            Mark lost
          </Button>
        )
      ) : null}
      {can.includes('CANCEL') ? (
        <Button
          variant="ghost"
          disabled={busy}
          onClick={async () => {
            if (await confirm({ title: `Cancel quotation ${quote.number}?`, confirmLabel: 'Cancel quotation' })) await run(() => send('POST', `/quotes/${quote.id}/cancel`));
          }}
        >
          Cancel quotation
        </Button>
      ) : null}
      {error ? <p className="text-[14px] text-error">{error}</p> : null}
      {confirmDialog}
    </Card>
  );
}

/** Admin > Quotation prices: one row per service and type. */
export function PriceList({ prices, templates }: { prices: QuotePriceView[]; templates: QuoteTemplateView[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="grid gap-3">
      {prices.map((p) => (
        <PriceRow key={p.id} price={p} templates={templates} />
      ))}
      {adding ? (
        <PriceRow templates={templates} onDone={() => setAdding(false)} />
      ) : (
        <div>
          <Button variant="tertiary" onClick={() => setAdding(true)}>
            Add a service
          </Button>
        </div>
      )}
    </div>
  );
}

function PriceRow({ price, templates, onDone }: { price?: QuotePriceView; templates: QuoteTemplateView[]; onDone?: () => void }) {
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState(!price);
  const [f, setF] = useState({
    group: price?.group ?? '',
    name: price?.name ?? '',
    description: price?.description ?? '',
    unit: price?.unit ?? ('ONE_TIME' as QuoteUnit),
    price: price?.price ?? '',
    currency: price?.currency ?? 'INR',
    timeline: price?.timeline ?? [],
    templateId: price?.templateId ?? '',
    plan: price?.plan ?? '',
    active: price?.active ?? true,
  });
  const bad = (f.price !== '' && !MONEY.test(f.price)) || !f.name.trim() || !f.group.trim() || f.timeline.some((t) => !t.phase.trim());
  return (
    <Card className={`grid gap-2 ${f.active ? '' : 'opacity-70'}`} data-testid="price-row">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[15px] font-semibold">{price ? price.name : 'New service'}</p>
          {price ? (
            <p className="text-[13px] text-muted">
              {price.group} · {QUOTE_UNIT_LABELS[price.unit]} · {price.price ? `from ${formatMoney(price.price, price.currency)}` : 'no price yet'}
              {price.timeline.length ? ` · ${weeksOf(price.timeline)} weeks` : ''}
              {price.templateId ? ` · template: ${templates.find((t) => t.id === price.templateId)?.name ?? ''}${price.plan ? `, ${price.plan}` : ''}` : ' · no template'}
              {price.active ? '' : ' · hidden'}
            </p>
          ) : null}
        </div>
        {price ? (
          <Button variant="tertiary" onClick={() => setOpen(!open)}>
            {open ? 'Close' : 'Edit'}
          </Button>
        ) : null}
      </div>
      {open ? (
        <div className="grid gap-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input aria-label="Group" placeholder="Group, e.g. SEO" value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })} />
            <Input aria-label="Service name" placeholder="Service and type" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <NativeSelect aria-label="Billing" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value as QuoteUnit })}>
              {QUOTE_UNITS.map((u) => (
                <option key={u} value={u}>
                  {QUOTE_UNIT_LABELS[u]}
                </option>
              ))}
            </NativeSelect>
            <div className="flex gap-2">
              <NativeSelect aria-label="Currency" wrapperClassName="w-28" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
              <Input aria-label="Starting price" inputMode="decimal" placeholder="Starting price" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/[, ]/g, '') })} />
            </div>
          </div>
          <Textarea className="min-h-14" aria-label="What is included" placeholder="What is included (copied onto quotations)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <TemplatePicker templates={templates} templateId={f.templateId} plan={f.plan} onChange={(templateId, plan) => setF({ ...f, templateId, plan })} />
          <p className="text-[13px] text-muted">Usual timeline</p>
          <TimelineEditor label="Usual timeline" value={f.timeline} onChange={(t) => setF({ ...f, timeline: t })} />
          <label className="flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Show when making quotations
          </label>
          <div className="flex gap-2">
            <Button
              disabled={busy || bad}
              onClick={async () => {
                const body = { ...f, price: f.price || null, templateId: f.templateId || null, plan: f.plan || null, description: f.description.trim() || null };
                const ok = await run(() => (price ? send('PATCH', `/quote-prices/${price.id}`, body) : send('POST', '/quote-prices', body)));
                if (ok) {
                  setOpen(!price ? true : false);
                  onDone?.();
                }
              }}
            >
              Save
            </Button>
            {onDone ? (
              <Button variant="ghost" onClick={onDone}>
                Cancel
              </Button>
            ) : null}
          </div>
          {error ? <p className="text-[14px] text-error">{error}</p> : null}
        </div>
      ) : null}
    </Card>
  );
}
