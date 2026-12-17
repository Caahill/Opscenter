// Content Tracker (PRD 1.5, from Loop): each client's blogs and pages for the month. Everyone with
// content.tracker (Admin, the SEO and Advanced SEO teams, and people Admin gave it to) sees and edits
// every row, as in Loop; the "My blogs" view is a filter in the page, not access.
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@opshub/db';
import { maskBody, present, resolveVisibility } from '@opshub/policy';
import {
  CONTENT_KIND_LABELS,
  CONTENT_SECTION_LABELS,
  CONTENT_STEP_KEYS,
  CONTENT_TABS,
  type ContentItemView,
  type ContentStep,
  type CopyContentMonthInput,
  type CreateContentInput,
  type UpdateContentInput,
} from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { buildReportXlsx, ReportSheet } from '../worklog/report-xlsx';
import { ContentCopyDto, ContentItemDto, ContentMonthDto } from './content.dtos';

const include = {
  client: { select: { companyName: true } },
  writer: { select: { name: true } },
  askedBy: { select: { name: true } },
} satisfies Prisma.ContentItemInclude;
type Row = Prisma.ContentItemGetPayload<{ include: typeof include }>;

export function monthOf(d = new Date()): string {
  return d.toISOString().slice(0, 7);
}
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return monthOf(d);
}

function stepsOf(v: Prisma.JsonValue): Partial<Record<ContentStep, string>> {
  const out: Partial<Record<ContentStep, string>> = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of CONTENT_STEP_KEYS) {
      const t = (v as Record<string, unknown>)[k];
      if (typeof t === 'string') out[k] = t;
    }
  }
  return out;
}

function view(r: Row): ContentItemView {
  return {
    id: r.id,
    month: r.month,
    section: r.section,
    clientId: r.clientId,
    clientName: r.client.companyName,
    kind: r.kind,
    qty: r.qty,
    done: r.done,
    words: r.words,
    writerId: r.writerId,
    writerName: r.writer?.name ?? null,
    askedById: r.askedById,
    askedByName: r.askedBy?.name ?? null,
    dueDate: r.dueDate ? r.dueDate.toISOString().slice(0, 10) : null,
    steps: stepsOf(r.steps),
    hold: r.hold,
    note: r.note,
    link: r.link,
    sort: r.sort,
  };
}

const isOpen = (r: Row) => !r.hold && !stepsOf(r.steps).completed;

@Injectable()
export class ContentService {
  constructor(private readonly prisma: PrismaService) {}

  async month(month: string) {
    const prev = shiftMonth(month, -1);
    const [items, earlier, clients, writers, askers] = await Promise.all([
      this.prisma.contentItem.findMany({ where: { month: { in: [month, prev] } }, include, orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] }),
      // Every earlier month's rows that are still counted; few hundred a month at most, so counted here.
      this.prisma.contentItem.findMany({ where: { month: { lt: month }, hold: false }, select: { steps: true } }),
      this.prisma.client.findMany({ where: { status: 'ACTIVE' }, select: { id: true, companyName: true }, orderBy: { companyName: 'asc' } }),
      this.prisma.user.findMany({ where: { active: true, team: { department: 'CONTENT' } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
    return present(ContentMonthDto, {
      month,
      items: items.filter((r) => r.month === month).map((r) => present(ContentItemDto, view(r))),
      carry: items.filter((r) => r.month === prev && isOpen(r) && r.section !== 'STOPPED').map((r) => present(ContentItemDto, view(r))),
      earlierPending: earlier.filter((r) => !stepsOf(r.steps).completed).length,
      clients: clients.map((c) => ({ id: c.id, name: c.companyName })),
      writers,
      askers,
    });
  }

  /** The month's rows for the Excel file, with the same field rules as the page for this viewer. */
  async exportRows(v: AuthedViewer, month: string): Promise<ContentItemView[]> {
    const rows = await this.prisma.contentItem.findMany({ where: { month }, include, orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] });
    const client = resolveVisibility('content.clientName', v);
    const note = resolveVisibility('content.note', v);
    return rows.map((r) => {
      const x = view(r);
      return {
        ...x,
        clientName: client === 'full' ? x.clientName : '',
        note: x.note === null || note === 'none' ? null : note === 'full' ? x.note : maskBody(x.note),
      };
    });
  }

  private async load(id: string) {
    const r = await this.prisma.contentItem.findUnique({ where: { id }, include });
    if (!r) throw Errors.notFound('Content row');
    return r;
  }

  private async assertRefs(input: { clientId?: string; writerId?: string | null; askedById?: string | null }) {
    if (input.clientId && !(await this.prisma.client.findUnique({ where: { id: input.clientId }, select: { id: true } }))) {
      throw Errors.validation('clientId: client does not exist');
    }
    for (const [key, uid] of [['writerId', input.writerId], ['askedById', input.askedById]] as const) {
      if (uid && !(await this.prisma.user.findFirst({ where: { id: uid, active: true }, select: { id: true } }))) {
        throw Errors.validation(`${key}: not an active person`);
      }
    }
  }

  /** A blog asked for more than once becomes one row per blog, so each can be ticked on its own. */
  async create(v: AuthedViewer, input: CreateContentInput) {
    await this.assertRefs(input);
    const blogs = input.kind === 'BLOG' ? input.qty : 1;
    const last = await this.prisma.contentItem.aggregate({ where: { month: input.month }, _max: { sort: true } });
    const base = (last._max.sort ?? 0) + 1;
    const rows = await this.prisma.$transaction(
      Array.from({ length: blogs }, (_, i) =>
        this.prisma.contentItem.create({
          data: {
            month: input.month,
            section: input.section,
            clientId: input.clientId,
            kind: input.kind,
            qty: input.kind === 'BLOG' ? 1 : input.qty,
            words: input.words || null,
            writerId: input.writerId ?? null,
            askedById: input.askedById ?? null,
            dueDate: input.dueDate ? new Date(input.dueDate) : null,
            hold: input.hold ?? false,
            note: input.note || null,
            link: input.link || null,
            sort: base + i,
            createdById: v.userId,
          },
          include,
        }),
      ),
    );
    return rows.map((r) => present(ContentItemDto, view(r)));
  }

  async update(id: string, input: UpdateContentInput) {
    const before = await this.load(id);
    await this.assertRefs(input);
    const qty = input.qty ?? before.qty;
    if (before.kind === 'BLOG' && input.kind === undefined && input.qty !== undefined && input.qty !== 1) {
      throw Errors.validation('qty: a blog row is one blog; add more rows instead');
    }
    // Pages have no steps: the row is Done when every page is.
    const pageDone = before.kind !== 'BLOG' && (input.done !== undefined || input.qty !== undefined) ? Math.min(input.done ?? before.done, qty) : undefined;
    let steps: Partial<Record<ContentStep, string>> | undefined;
    if (pageDone !== undefined) {
      steps = stepsOf(before.steps);
      if (pageDone >= qty) steps.completed = steps.completed ?? new Date().toISOString();
      else delete steps.completed;
    }
    const r = await this.prisma.contentItem.update({
      where: { id },
      data: {
        steps,
        section: input.section,
        kind: input.kind,
        client: input.clientId ? { connect: { id: input.clientId } } : undefined,
        qty: input.qty,
        done: input.done === undefined ? undefined : Math.min(input.done, qty),
        words: input.words === undefined ? undefined : input.words || null,
        writer: input.writerId === undefined ? undefined : input.writerId ? { connect: { id: input.writerId } } : { disconnect: true },
        askedBy: input.askedById === undefined ? undefined : input.askedById ? { connect: { id: input.askedById } } : { disconnect: true },
        dueDate: input.dueDate === undefined ? undefined : input.dueDate ? new Date(input.dueDate) : null,
        hold: input.hold,
        note: input.note === undefined ? undefined : input.note || null,
        link: input.link === undefined ? undefined : input.link || null,
      },
      include,
    });
    return present(ContentItemDto, view(r));
  }

  /** Tick or untick one step. Ticking Done on pages also counts every page as done. */
  async step(id: string, step: ContentStep, on: boolean) {
    const before = await this.load(id);
    const steps = stepsOf(before.steps);
    if (on) steps[step] = steps[step] ?? new Date().toISOString();
    else delete steps[step];
    const r = await this.prisma.contentItem.update({
      where: { id },
      data: { steps, ...(step === 'completed' && on && before.kind !== 'BLOG' ? { done: before.qty } : {}) },
      include,
    });
    return present(ContentItemDto, view(r));
  }

  /** Pages: one more page done. The last one marks the row Done. */
  async plusOne(id: string) {
    const before = await this.load(id);
    if (before.kind === 'BLOG') throw Errors.invalidState('Blogs are ticked by step');
    const done = Math.min(before.qty, before.done + 1);
    const steps = stepsOf(before.steps);
    if (done === before.qty) steps.completed = steps.completed ?? new Date().toISOString();
    const r = await this.prisma.contentItem.update({ where: { id }, data: { done, steps }, include });
    return present(ContentItemDto, view(r));
  }

  async remove(id: string) {
    await this.load(id);
    await this.prisma.contentItem.delete({ where: { id } });
  }

  /** "Start <next month>": the same clients and number of blogs, with every step cleared. Once per month. */
  async copyMonth(v: AuthedViewer, input: CopyContentMonthInput) {
    if (input.to <= input.from) throw Errors.validation('to: must be after from');
    if (await this.prisma.contentItem.count({ where: { month: input.to } })) {
      throw Errors.conflict(`${input.to} already has rows; add to it instead`);
    }
    const rows = await this.prisma.contentItem.findMany({ where: { month: input.from, section: { not: 'STOPPED' } }, orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] });
    await this.prisma.contentItem.createMany({
      data: rows.map((r, i) => ({
        month: input.to,
        section: r.section,
        clientId: r.clientId,
        kind: r.kind,
        qty: r.qty,
        words: r.words,
        writerId: r.writerId,
        askedById: r.askedById,
        hold: r.hold,
        sort: i + 1,
        createdById: v.userId,
      })),
    });
    return present(ContentCopyDto, { copied: rows.length, month: input.to });
  }
}

const STEP_NAMES: Record<ContentStep, string> = { written: 'Written', images: 'Images', approval: 'Approved', uploaded: 'Uploaded', completed: 'Done' };

/** The month as an Excel file, one sheet per tab, built from the rows as this viewer may see them. */
export function contentWorkbook(month: string, items: ContentItemView[]) {
  const cols = [
    { head: 'Client', width: 34 },
    { head: 'What', width: 16 },
    { head: 'How many', width: 10 },
    { head: 'Done', width: 8 },
    { head: 'Words', width: 12 },
    { head: 'Writer', width: 16 },
    { head: 'Asked by', width: 16 },
    { head: 'Due', width: 12 },
    { head: 'Steps done', width: 36 },
    { head: 'On hold', width: 9 },
    { head: 'Comments', width: 40 },
  ];
  const sheets = CONTENT_TABS.map((tab) => {
    const sheet = new ReportSheet(tab.label);
    sheet.line(`Content Tracker ${month}`, 'title');
    for (const section of tab.sections) {
      const rows = items.filter((i) => i.section === section);
      sheet.table(
        CONTENT_SECTION_LABELS[section],
        cols,
        rows.map((i) => [
          i.clientName,
          CONTENT_KIND_LABELS[i.kind],
          i.qty,
          i.kind === 'BLOG' ? (i.steps.completed ? 1 : 0) : i.done,
          i.words,
          i.writerName,
          i.askedByName,
          i.dueDate ? { date: i.dueDate } : null,
          CONTENT_STEP_KEYS.filter((k) => i.steps[k]).map((k) => STEP_NAMES[k]).join(', '),
          i.hold ? 'Yes' : '',
          i.note,
        ]),
      );
    }
    return sheet;
  });
  return { bytes: buildReportXlsx(sheets), name: `Content Tracker ${month}.xlsx` };
}
