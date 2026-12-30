// Contract DTO (PRD 4.9). Every property names a row in packages/policy fields.ts ('contract.*').
import type { BillingRequest, Contract } from '@opshub/db';
import { defineDto, present } from '@opshub/policy';
import { QuoteSection, contractNumber, quoteNumber, type ContractAction } from '@opshub/shared';
import { z } from 'zod';
import { QUOTE_INCLUDE, QuoteContactDto, type QuoteRow } from '../quotes/quotes.dto';

export const CONTRACT_INCLUDE = { quotation: { include: QUOTE_INCLUDE }, contact: { select: { label: true } } } as const;
export type ContractRow = Contract & { quotation: QuoteRow; contact: { label: string } | null };

/** Contract terms as stored; anything unreadable is dropped. */
export function clausesOf(raw: unknown): QuoteSection[] {
  const parsed = z.array(QuoteSection).safeParse(raw);
  return parsed.success ? parsed.data : [];
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export const ContractInvoiceDto = defineDto('BillingRequest', { id: 'contractInvoice.id', status: 'contractInvoice.status' });

export const ContractDto = defineDto('Contract', {
  id: 'contract.id',
  number: 'contract.number',
  clientId: 'contract.clientId',
  clientName: 'contract.clientName',
  quotationId: 'contract.quotationId',
  quotationNumber: 'contract.quotationNumber',
  services: 'contract.services',
  contactId: 'contract.contactId',
  contactLabel: 'contract.contactLabel',
  contacts: 'contract.contacts',
  status: 'contract.status',
  startsOn: 'contract.startsOn',
  months: 'contract.months',
  clauses: 'contract.clauses',
  ownClauses: 'contract.ownClauses',
  currency: 'contract.currency',
  gstPercent: 'contract.gstPercent',
  subtotal: 'contract.subtotal',
  tax: 'contract.tax',
  total: 'contract.total',
  madeByName: 'contract.madeByName',
  createdAt: 'contract.createdAt',
  sentAt: 'contract.sentAt',
  sentByName: 'contract.sentByName',
  signedOn: 'contract.signedOn',
  signedAt: 'contract.signedAt',
  signedUploadedByName: 'contract.signedUploadedByName',
  signedOnline: 'contract.signedOnline',
  signLinkExpiresAt: 'contract.signLinkExpiresAt',
  cancelledAt: 'contract.cancelledAt',
  cancelReason: 'contract.cancelReason',
  invoices: 'contract.invoices',
  can: 'contract.can',
});

/** For the client's signing page; the secret from the link is the only way in. */
export const SigningDto = defineDto('Contract', {
  number: 'signing.number',
  companyName: 'signing.companyName',
  services: 'signing.services',
  signed: 'signing.signed',
  signedOn: 'signing.signedOn',
  linkExpiresAt: 'signing.linkExpiresAt',
});

export const presentSigning = (r: ContractRow) =>
  present(SigningDto, {
    number: contractNumber(r.number),
    companyName: r.quotation.client.companyName,
    services: r.quotation.items.map((i) => i.name),
    signed: r.status === 'SIGNED',
    signedOn: day(r.signedOn),
    linkExpiresAt: r.signLinkExpiresAt,
  });

export interface ContractExtras {
  names: Map<string, string>;
  standard: QuoteSection[];
  contacts: Array<{ id: string; label: string }>;
  invoices: Array<Pick<BillingRequest, 'id' | 'status'>>;
  can: ContractAction[];
}

export function presentContract(r: ContractRow, x: ContractExtras) {
  const q = r.quotation;
  const name = (id: string | null) => (id ? (x.names.get(id) ?? null) : null);
  // Prices follow the project value rule: Admin, the client's PM, and whoever made the quotation.
  const ctx = { clientPmId: q.client.pmId, requestedById: q.createdById, entityId: r.id };
  return present(
    ContractDto,
    {
      id: r.id,
      number: contractNumber(r.number),
      clientId: r.clientId,
      clientName: q.client.companyName,
      quotationId: q.id,
      quotationNumber: quoteNumber(q.number),
      services: q.items.map((i) => i.name),
      contactId: r.contactId,
      contactLabel: r.contact?.label ?? null,
      contacts: x.contacts.map((c) => present(QuoteContactDto, { id: c.id, label: c.label })),
      status: r.status,
      startsOn: day(r.startsOn),
      months: r.months,
      clauses: r.clauses === null ? x.standard : clausesOf(r.clauses),
      ownClauses: r.status === 'DRAFT' && r.clauses !== null,
      currency: q.currency,
      gstPercent: q.gstPercent === null ? null : q.gstPercent.toFixed(0),
      subtotal: q.subtotal.toFixed(2),
      tax: q.tax.toFixed(2),
      total: q.total.toFixed(2),
      madeByName: name(q.createdById),
      createdAt: r.createdAt,
      sentAt: r.sentAt,
      sentByName: name(r.sentById),
      signedOn: day(r.signedOn),
      signedAt: r.signedAt,
      signedUploadedByName: name(r.signedUploadedById),
      signedOnline: r.signedOnline,
      signLinkExpiresAt: r.status === 'SENT' ? r.signLinkExpiresAt : null,
      cancelledAt: r.cancelledAt,
      cancelReason: r.cancelReason,
      invoices: x.invoices.map((i) => present(ContractInvoiceDto, { id: i.id, status: i.status })),
      can: x.can,
    },
    ctx,
  );
}
