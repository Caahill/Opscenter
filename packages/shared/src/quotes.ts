// Quotations (added 22 Dec 2026, asked for by Vedika): Admin keeps a price list per service and type;
// Sales (or a PM, Admin) builds a quotation for a lead or client, Ops Hub makes the PDF and emails it
// from the shared mailbox; a reply from the client is spotted in their email, and if none comes in
// 3 days the people Admin ticks "Gets quotation reminders" are reminded every 3 days.
import { z } from 'zod';
import { CONTACT_ROLES } from './enums';
import { MARKETS } from './templates';
import { CURRENCIES } from './schemas-billing';

export const QUOTE_STATUSES = ['DRAFT', 'SENT', 'REPLIED', 'WON', 'LOST', 'CANCELLED'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  DRAFT: 'Draft',
  SENT: 'Sent, no reply yet',
  REPLIED: 'Client replied',
  WON: 'Won',
  LOST: 'Lost',
  CANCELLED: 'Cancelled',
};

/** One-time price (a website) or per month (SEO retainers). */
export const QUOTE_UNITS = ['ONE_TIME', 'MONTHLY'] as const;
export type QuoteUnit = (typeof QUOTE_UNITS)[number];
export const QUOTE_UNIT_LABELS: Record<QuoteUnit, string> = { ONE_TIME: 'One-time', MONTHLY: 'Per month' };

/** Days without a reply before the first reminder, and between reminders. */
export const QUOTE_REMINDER_DAYS = 3;
/** Valid-until date when none is picked. */
export const QUOTE_VALID_DAYS = 30;
/** GST on quotations to clients in India. */
export const QUOTE_GST_PERCENT = '18';

const id = z.string().min(1).max(64);
const day = z.string().date();
const Money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, 'must be an amount like 45000 or 45000.50');
const text = (max: number) => z.string().trim().min(1).max(max);

/** One phase of a timeline: "Design", 2 weeks. */
export const TimelinePhase = z.object({ phase: text(80), weeks: z.number().int().min(1).max(104) });
export type TimelinePhase = z.infer<typeof TimelinePhase>;
const Timeline = z.array(TimelinePhase).max(20);

// ---- Templates (Admin): what each service's quotation says (29 Dec 2026) ----

const line = text(400);
const Lines = z.array(line).max(60);
/** A titled list, e.g. "Reports" and its lines. */
export const QuoteSection = z.object({ title: text(120), items: Lines });
export type QuoteSection = z.infer<typeof QuoteSection>;

/** The template row that holds the terms printed on every quotation; it has no scope of its own. */
export const COMMON_TERMS_ID = 'qt_common';
/** The template row that holds the standard contract terms, as sections (PRD 4.9). */
export const CONTRACT_TERMS_ID = 'qt_contract';
/** Template rows that are not a service, so no price or quotation line can use them. */
export const isServiceTemplate = (id: string) => id !== COMMON_TERMS_ID && id !== CONTRACT_TERMS_ID;

export const QuoteTemplateInput = z.object({
  name: text(120),
  /** Plan or package names, e.g. "Plan 1"; none when the service has one offer. */
  plans: z.array(text(60)).max(6).default([]),
  /** Compared across the plans: one value per plan ("Yes", "No", "30"); one value when there are no plans. */
  rows: z.array(z.object({ label: text(200), values: z.array(z.string().trim().max(120)).max(6) })).max(80).default([]),
  sections: z.array(QuoteSection).max(20).default([]),
  /** What we need from the client. */
  clientNeeds: Lines.default([]),
  terms: Lines.default([]),
  active: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});
export type QuoteTemplateInput = z.infer<typeof QuoteTemplateInput>;
export const UpdateQuoteTemplateInput = QuoteTemplateInput;
export type UpdateQuoteTemplateInput = z.infer<typeof UpdateQuoteTemplateInput>;

export interface QuoteTemplateView {
  id: string;
  name: string;
  plans: string[];
  rows: Array<{ label: string; values: string[] }>;
  sections: QuoteSection[];
  clientNeeds: string[];
  terms: string[];
  active: boolean;
  sortOrder: number;
}

/** The wording on one quotation line: copied from a template, then its own, so template edits never change it. */
export const QuoteScope = z.object({
  plan: text(60).nullable().default(null),
  included: z.array(z.object({ label: text(200), value: z.string().trim().max(120) })).max(80).default([]),
  sections: z.array(QuoteSection).max(20).default([]),
  clientNeeds: Lines.default([]),
  terms: Lines.default([]),
});
export type QuoteScope = z.infer<typeof QuoteScope>;

/** The template's wording for one plan: rows marked No are left out, Yes prints the label alone. */
export function scopeFromTemplate(t: Pick<QuoteTemplateView, 'plans' | 'rows' | 'sections' | 'clientNeeds' | 'terms'>, plan: string | null): QuoteScope {
  const col = plan === null ? 0 : Math.max(0, t.plans.indexOf(plan));
  return {
    plan: t.plans.length ? plan : null,
    included: t.rows
      .map((r) => ({ label: r.label, value: r.values[col] ?? '' }))
      .filter((r) => r.value.toLowerCase() !== 'no')
      .map((r) => (r.value.toLowerCase() === 'yes' ? { ...r, value: '' } : r)),
    sections: t.sections,
    clientNeeds: t.clientNeeds,
    terms: t.terms,
  };
}

/** Square-bracket gaps like "[number]" still to be filled in; a quotation with any cannot be sent. */
export function quoteGaps(texts: string[]): string[] {
  return [...new Set(texts.flatMap((t) => t.match(/\[[^\]\n]+\]/g) ?? []))];
}
export const scopeTexts = (s: QuoteScope): string[] => [
  ...s.included.flatMap((r) => [r.label, r.value]),
  ...s.sections.flatMap((x) => [x.title, ...x.items]),
  ...s.clientNeeds,
  ...s.terms,
];

// ---- Price list (Admin) ----

export const QuotePriceInput = z.object({
  /** Heading it is listed under, e.g. "SEO" or "Web development". */
  group: text(60),
  name: text(120),
  description: z.string().trim().max(1000).nullable().optional(),
  unit: z.enum(QUOTE_UNITS),
  /** Starting price; empty until Admin fills it in. */
  price: Money.nullable().optional(),
  currency: z.enum(CURRENCIES).default('INR'),
  timeline: Timeline.default([]),
  /** The template (and plan) its quotation wording comes from. */
  templateId: id.nullable().optional(),
  plan: text(60).nullable().optional(),
  active: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});
export type QuotePriceInput = z.infer<typeof QuotePriceInput>;
export const UpdateQuotePriceInput = QuotePriceInput.partial().refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
export type UpdateQuotePriceInput = z.infer<typeof UpdateQuotePriceInput>;

export interface QuotePriceView {
  id: string;
  group: string;
  name: string;
  description: string | null;
  unit: QuoteUnit;
  price: string | null;
  currency: string;
  timeline: TimelinePhase[];
  templateId: string | null;
  plan: string | null;
  active: boolean;
  sortOrder: number;
}

// ---- Leads ----

/** A new lead: a client record with status Lead and one contact the quotation is emailed to. */
export const CreateLeadInput = z.object({
  companyName: text(120),
  website: z.string().trim().max(200).nullable().optional(),
  market: z.enum(MARKETS),
  /** The PM who will look after the client if it is won. */
  pmId: id,
  contact: z.object({
    role: z.enum(CONTACT_ROLES).default('DECISION_MAKER'),
    name: text(120),
    email: z.string().trim().toLowerCase().email().max(254),
    phone: z.string().trim().regex(/^\+?[\d\s().-]{7,20}$/, 'must be a phone number').nullable().optional(),
  }),
});
export type CreateLeadInput = z.infer<typeof CreateLeadInput>;

// ---- Quotations ----

export const QuoteItemInput = z.object({
  /** The price list row it started from, if any. */
  priceId: id.nullable().optional(),
  name: text(120),
  description: z.string().trim().max(2000).nullable().optional(),
  unit: z.enum(QUOTE_UNITS),
  price: Money,
  timeline: Timeline.default([]),
  scope: QuoteScope.nullable().optional(),
});
export type QuoteItemInput = z.infer<typeof QuoteItemInput>;

export const CreateQuoteInput = z.object({
  clientId: id,
  /** The contact it is emailed to (compose by contact id, AGENTS.md rule 6). */
  contactId: id.nullable().optional(),
  currency: z.enum(CURRENCIES),
  items: z.array(QuoteItemInput).min(1).max(20),
  /** Shown on the PDF under the prices: scope notes, what is included. */
  notes: z.string().trim().max(4000).nullable().optional(),
  validUntil: day.optional(),
  /** GST at 18%; on by default for clients in India. */
  gst: z.boolean().optional(),
  /** The add-on request this quotation answers (PRD 4.7); it must be open and for the same client. */
  addOnRequestId: id.optional(),
});
export type CreateQuoteInput = z.infer<typeof CreateQuoteInput>;

/** Drafts only; the whole list of items is replaced when given. */
export const UpdateQuoteInput = CreateQuoteInput.omit({ clientId: true, addOnRequestId: true }).partial();
export type UpdateQuoteInput = z.infer<typeof UpdateQuoteInput>;

export const QuoteLostInput = z.object({ reason: text(500) });
export type QuoteLostInput = z.infer<typeof QuoteLostInput>;

export const ListQuotesQuery = z.object({ clientId: id.optional(), status: z.enum(QUOTE_STATUSES).optional() });
export type ListQuotesQuery = z.infer<typeof ListQuotesQuery>;

/** CONTRACT: a won quotation with no contract yet (won before contracts existed). */
export type QuoteAction = 'EDIT' | 'SEND' | 'WON' | 'LOST' | 'CANCEL' | 'CONTRACT';

export interface QuoteItemView {
  id: string;
  name: string;
  description: string | null;
  unit: QuoteUnit;
  price: string;
  timeline: TimelinePhase[];
  scope: QuoteScope | null;
}

export interface QuoteView {
  id: string;
  /** Q-0001 */
  number: string;
  clientId: string;
  clientName: string;
  /** The client is still a lead (not won yet). */
  isLead: boolean;
  contactId: string | null;
  /** Safe label of the contact it goes to, e.g. "Decision maker". */
  contactLabel: string | null;
  status: QuoteStatus;
  currency: string;
  items: QuoteItemView[];
  notes: string | null;
  validUntil: string;
  gstPercent: string | null;
  subtotal: string;
  tax: string;
  total: string;
  createdById: string;
  createdByName: string | null;
  sentAt: string | null;
  sentByName: string | null;
  repliedAt: string | null;
  lastReminderAt: string | null;
  closedAt: string | null;
  lostReason: string | null;
  /** The contract made from it once won (PRD 4.9). */
  contractId: string | null;
  contractNumber: string | null;
  createdAt: string;
  can: QuoteAction[];
}

/** Quotation number as printed: Q-0001. */
export const quoteNumber = (n: number) => `Q-${String(n).padStart(4, '0')}`;

/** Email sent with the quotation PDF. */
export function quoteEmail(input: { number: string; contactName: string | null; companyName: string }): { subject: string; body: string } {
  return {
    subject: `Quotation ${input.number} from SySpree Digital`,
    body: [
      `Dear ${input.contactName || 'Sir/Madam'},`,
      '',
      'Greetings from SySpree Digital!',
      '',
      `Thank you for your interest. Please find attached our quotation ${input.number} for ${input.companyName}, with the scope, pricing and timeline.`,
      '',
      'We would be happy to walk you through it on a call. Just reply to this email with a time that suits you, or with any questions.',
      '',
      'Regards,',
      'Team SySpree',
      'SySpree Digital Pvt. Limited',
      'www.syspree.com',
    ].join('\n'),
  };
}

/** A client or lead a quotation can be made for, with contacts that have an email (labels only). */
export interface QuoteClientOption {
  id: string;
  companyName: string;
  isLead: boolean;
  market: string;
  contacts: Array<{ id: string; label: string }>;
  /** Set when this lead was just added: the contact made with it. */
  newContactId: string | null;
}

/** Totals as the server works them out, for showing while a quotation is edited. */
export function previewTotals(prices: string[], gst: boolean): { subtotal: string; tax: string; total: string } {
  const cents = prices.reduce((s, p) => s + Math.round(Number(p || 0) * 100), 0);
  const tax = gst ? Math.round((cents * Number(QUOTE_GST_PERCENT)) / 100) : 0;
  const f = (c: number) => (c / 100).toFixed(2);
  return { subtotal: f(cents), tax: f(tax), total: f(cents + tax) };
}
