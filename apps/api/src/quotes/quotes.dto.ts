// Quotation and price list DTOs (PRD 4.6). Every property names a row in packages/policy fields.ts.
import type { Client, Contact, Contract, QuotePrice, QuoteTemplate, Quotation, QuotationItem } from '@opshub/db';
import { defineDto, present } from '@opshub/policy';
import { QuoteScope, QuoteTemplateInput, TimelinePhase, contractNumber, quoteNumber, type QuoteAction } from '@opshub/shared';
import { z } from 'zod';

export const QUOTE_INCLUDE = {
  client: { select: { companyName: true, pmId: true, status: true, market: true, website: true } },
  contact: { select: { label: true } },
  items: { orderBy: { sortOrder: 'asc' } },
  contract: { select: { id: true, number: true } },
} as const;

export type QuoteRow = Quotation & {
  client: Pick<Client, 'companyName' | 'pmId' | 'status' | 'market' | 'website'>;
  contact: Pick<Contact, 'label'> | null;
  items: QuotationItem[];
  contract: Pick<Contract, 'id' | 'number'> | null;
};

/** Timeline JSON as stored; anything unreadable is dropped rather than failing the page. */
export function timelineOf(raw: unknown): TimelinePhase[] {
  const parsed = z.array(TimelinePhase).safeParse(raw);
  return parsed.success ? parsed.data : [];
}

/** Scope JSON as stored; null when there is none or it cannot be read. */
export function scopeOf(raw: unknown): QuoteScope | null {
  const parsed = QuoteScope.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Stored list of lines (terms); anything unreadable is dropped. */
export function linesOf(raw: unknown): string[] {
  const parsed = z.array(z.string()).safeParse(raw);
  return parsed.success ? parsed.data : [];
}

const day = (d: Date) => d.toISOString().slice(0, 10);

export const QuotePriceDto = defineDto('QuotePrice', {
  id: 'quotePrice.id',
  group: 'quotePrice.group',
  name: 'quotePrice.name',
  description: 'quotePrice.description',
  unit: 'quotePrice.unit',
  price: 'quotePrice.price',
  currency: 'quotePrice.currency',
  timeline: 'quotePrice.timeline',
  active: 'quotePrice.active',
  sortOrder: 'quotePrice.sortOrder',
  templateId: 'quotePrice.templateId',
  plan: 'quotePrice.plan',
});

export function presentQuotePrice(p: QuotePrice) {
  return present(QuotePriceDto, {
    id: p.id,
    group: p.group,
    name: p.name,
    description: p.description,
    unit: p.unit,
    price: p.price === null ? null : p.price.toFixed(2),
    currency: p.currency,
    timeline: timelineOf(p.timeline),
    active: p.active,
    sortOrder: p.sortOrder,
    templateId: p.templateId,
    plan: p.plan,
  });
}

export const QuoteTemplateDto = defineDto('QuoteTemplate', {
  id: 'quoteTemplate.id',
  name: 'quoteTemplate.name',
  plans: 'quoteTemplate.plans',
  rows: 'quoteTemplate.rows',
  sections: 'quoteTemplate.sections',
  clientNeeds: 'quoteTemplate.clientNeeds',
  terms: 'quoteTemplate.terms',
  active: 'quoteTemplate.active',
  sortOrder: 'quoteTemplate.sortOrder',
});

export function presentQuoteTemplate(t: QuoteTemplate) {
  const part = <K extends 'rows' | 'sections'>(k: K, raw: unknown) => {
    const parsed = QuoteTemplateInput.shape[k].safeParse(raw);
    return parsed.success ? parsed.data : [];
  };
  return present(QuoteTemplateDto, {
    id: t.id,
    name: t.name,
    plans: linesOf(t.plans),
    rows: part('rows', t.rows),
    sections: part('sections', t.sections),
    clientNeeds: linesOf(t.clientNeeds),
    terms: linesOf(t.terms),
    active: t.active,
    sortOrder: t.sortOrder,
  });
}

export const QuoteItemDto = defineDto('QuotationItem', {
  id: 'quoteItem.id',
  name: 'quoteItem.name',
  description: 'quoteItem.description',
  unit: 'quoteItem.unit',
  price: 'quoteItem.price',
  timeline: 'quoteItem.timeline',
  scope: 'quoteItem.scope',
});

export const QuoteDto = defineDto('Quotation', {
  id: 'quote.id',
  number: 'quote.number',
  clientId: 'quote.clientId',
  clientName: 'quote.clientName',
  isLead: 'quote.isLead',
  contactId: 'quote.contactId',
  contactLabel: 'quote.contactLabel',
  status: 'quote.status',
  currency: 'quote.currency',
  items: 'quote.items',
  notes: 'quote.notes',
  validUntil: 'quote.validUntil',
  gstPercent: 'quote.gstPercent',
  subtotal: 'quote.subtotal',
  tax: 'quote.tax',
  total: 'quote.total',
  createdById: 'quote.createdById',
  createdByName: 'quote.createdByName',
  sentAt: 'quote.sentAt',
  sentByName: 'quote.sentByName',
  repliedAt: 'quote.repliedAt',
  lastReminderAt: 'quote.lastReminderAt',
  closedAt: 'quote.closedAt',
  lostReason: 'quote.lostReason',
  contractId: 'quote.contractId',
  contractNumber: 'quote.contractNumber',
  createdAt: 'quote.createdAt',
  can: 'quote.can',
});

export function presentQuote(r: QuoteRow, names: Map<string, string>, can: QuoteAction[]) {
  const name = (id: string | null) => (id ? (names.get(id) ?? null) : null);
  // Prices follow the project value rule: Admin, the client's PM, and whoever made the quotation.
  const ctx = { clientPmId: r.client.pmId, requestedById: r.createdById };
  return present(
    QuoteDto,
    {
      id: r.id,
      number: quoteNumber(r.number),
      clientId: r.clientId,
      clientName: r.client.companyName,
      isLead: r.client.status === 'LEAD',
      contactId: r.contactId,
      contactLabel: r.contact?.label ?? null,
      status: r.status,
      currency: r.currency,
      items: r.items.map((i) =>
        present(
          QuoteItemDto,
          { id: i.id, name: i.name, description: i.description, unit: i.unit, price: i.price.toFixed(2), timeline: timelineOf(i.timeline), scope: scopeOf(i.scope) },
          { ...ctx, entityId: i.id },
        ),
      ),
      notes: r.notes,
      validUntil: day(r.validUntil),
      gstPercent: r.gstPercent === null ? null : r.gstPercent.toFixed(0),
      subtotal: r.subtotal.toFixed(2),
      tax: r.tax.toFixed(2),
      total: r.total.toFixed(2),
      createdById: r.createdById,
      createdByName: name(r.createdById),
      sentAt: r.sentAt,
      sentByName: name(r.sentById),
      repliedAt: r.repliedAt,
      lastReminderAt: r.lastReminderAt,
      closedAt: r.closedAt,
      lostReason: r.lostReason,
      contractId: r.contract?.id ?? null,
      contractNumber: r.contract ? contractNumber(r.contract.number) : null,
      createdAt: r.createdAt,
      can,
    },
    { ...ctx, entityId: r.id },
  );
}

export const QuoteContactDto = defineDto('Contact', { id: 'quoteContact.id', label: 'quoteContact.label' });

export const QuoteClientDto = defineDto('Client', {
  id: 'quoteClient.id',
  companyName: 'quoteClient.companyName',
  isLead: 'quoteClient.isLead',
  market: 'quoteClient.market',
  contacts: 'quoteClient.contacts',
  newContactId: 'quoteClient.newContactId',
});

export function presentQuoteClient(c: { id: string; companyName: string; isLead: boolean; market: string; contacts: Array<{ id: string; label: string }> }, newContactId: string | null = null) {
  return present(QuoteClientDto, {
    id: c.id,
    companyName: c.companyName,
    isLead: c.isLead,
    market: c.market,
    contacts: c.contacts.map((x) => present(QuoteContactDto, { id: x.id, label: x.label })),
    newContactId,
  });
}
