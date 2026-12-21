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
  type ContentImportInput,
  type ContentImportView,
  type ContentItemView,
  type ContentSection,
  type ContentStep,
  type CopyContentMonthInput,
  type CreateContentInput,
  type UpdateContentInput,
} from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { buildReportXlsx, ReportSheet } from '../worklog/report-xlsx';
import type { IncomingFile } from '../projects/projects.service';
import { ContentCopyDto, ContentImportDto, ContentItemDto, ContentMonthDto } from './content.dtos';
import { baseKey, LoopFileError, nameKey, readLoopContent } from './loop-import';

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

  /** Pages: take one back (a +1 pressed by mistake). Below the full count the row is no longer Done. */
  async minusOne(id: string) {
    const before = await this.load(id);
    if (before.kind === 'BLOG') throw Errors.invalidState('Blogs are ticked by step');
    const done = Math.max(0, before.done - 1);
    const steps = stepsOf(before.steps);
    if (done < before.qty) delete steps.completed;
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

  /**
   * One-time import of Loop's Content Tracker Excel for one month (Admin). A preview (dryRun) saves
   * nothing. Rows are matched to clients by name; a client with no match is reported and left out.
   * Running it again adds nothing new: for each section, client and kind, rows already in the month count.
   */
  async importLoop(v: AuthedViewer, input: ContentImportInput, file: IncomingFile | undefined) {
    return present(ContentImportDto, await this.importLoopView(v, input, file));
  }

  /** The import itself, as a plain view (Admin > Import puts it inside its own report). */
  async importLoopView(
    v: AuthedViewer,
    input: ContentImportInput,
    file: IncomingFile | undefined,
    /** Preview only: client names another file in the same import adds first (Admin > Import). */
    opts: { comingClients?: string[] } = {},
  ): Promise<ContentImportView> {
    if (!file?.buffer?.length) throw Errors.validation("file: attach the Excel from Loop's Content Tracker");
    let read;
    try {
      read = await readLoopContent(file.buffer, file.originalname ?? '');
    } catch (e) {
      if (e instanceof LoopFileError) throw Errors.validation(`file: ${e.message}`);
      throw e;
    }
    const month = input.month ?? read.month;
    if (!month) throw Errors.validation('month: the file does not say which month it is; pick the month');
    const [clients, people, existing] = await Promise.all([
      this.prisma.client.findMany({ select: { id: true, companyName: true } }),
      this.prisma.user.findMany({ where: { active: true }, select: { id: true, name: true } }),
      this.prisma.contentItem.groupBy({ by: ['section', 'clientId', 'kind'], where: { month }, _count: true }),
    ]);
    const byName = new Map<string, string>();
    const byBase = new Map<string, string | null>();
    for (const c of clients) {
      byName.set(nameKey(c.companyName), c.id);
      const b = baseKey(c.companyName);
      byBase.set(b, byBase.has(b) && byBase.get(b) !== c.id ? null : c.id); // two clients share it: no guess
    }
    const coming = new Set((opts.comingClients ?? []).flatMap((n) => [nameKey(n), baseKey(n)]));
    const clientFor = (name: string) => byName.get(nameKey(name)) ?? byBase.get(baseKey(name)) ?? byBase.get(nameKey(name)) ?? null;
    // Clients Ops Hub does not have yet are added (name only, the importer as PM), unless another
    // file in the same import adds them first. Loop's "All Clients" lines are not clients.
    const newClients = new Map<string, { name: string; stoppedOnly: boolean }>();
    for (const r of read.rows) {
      if (clientFor(r.client) || NOT_A_CLIENT.test(r.client.trim())) continue;
      if (coming.has(nameKey(r.client)) || coming.has(baseKey(r.client))) continue;
      const k = nameKey(r.client);
      const seen = newClients.get(k);
      newClients.set(k, { name: seen?.name ?? r.client.trim(), stoppedOnly: (seen?.stoppedOnly ?? true) && r.section === 'STOPPED' });
    }
    for (const [k, c] of newClients) {
      const id = input.dryRun
        ? `new:${k}`
        : (
            await this.prisma.client.create({
              data: { companyName: c.name, market: guessMarket(c.name), status: c.stoppedOnly ? 'PAUSED' : 'ACTIVE', pmId: v.userId, tags: ['loop-import'], emailDomains: [] },
              select: { id: true },
            })
          ).id;
      byName.set(k, id);
    }
    // People by full name, or by first name when only one active person has it (Loop shows first names).
    const fullName = new Map(people.map((p) => [nameKey(p.name), p.id]));
    const firstName = new Map<string, string | null>();
    for (const p of people) {
      const f = nameKey(p.name.split(/\s+/)[0] ?? '');
      firstName.set(f, firstName.has(f) ? null : p.id);
    }
    const personFor = (name: string | null) => (name ? (fullName.get(nameKey(name)) ?? firstName.get(nameKey(name)) ?? null) : null);

    const have = new Map(existing.map((e) => [`${e.section}|${e.clientId}|${e.kind}`, e._count]));
    const unmatchedClients = new Set<string>();
    const unmatchedPeople = new Set<string>();
    const bySection = new Map<ContentSection, number>();
    const now = new Date().toISOString();
    const data: Prisma.ContentItemCreateManyInput[] = [];
    let total = 0;
    let skipped = 0;
    let comingRows = 0;
    const last = await this.prisma.contentItem.aggregate({ where: { month }, _max: { sort: true } });
    let sort = last._max.sort ?? 0;
    for (const r of read.rows) {
      if (NOT_A_CLIENT.test(r.client.trim())) continue;
      const clientId = clientFor(r.client);
      if (!clientId) {
        if (input.dryRun && (coming.has(nameKey(r.client)) || coming.has(baseKey(r.client)))) {
          // Added by the ClickUp file first: counts as found in the preview.
          const n = r.kind === 'BLOG' ? r.qty : 1;
          total += n;
          bySection.set(r.section, (bySection.get(r.section) ?? 0) + n);
          comingRows += n;
        } else unmatchedClients.add(r.client);
        continue;
      }
      const writerId = personFor(r.writer);
      const askedById = personFor(r.askedBy);
      if (r.writer && !writerId) unmatchedPeople.add(r.writer);
      if (r.askedBy && !askedById) unmatchedPeople.add(r.askedBy);
      // A blog asked for more than once is one row per blog, as when it is added by hand.
      const copies = r.kind === 'BLOG' ? r.qty : 1;
      const steps = Object.fromEntries(r.steps.map((s) => [s, now]));
      for (let i = 0; i < copies; i++) {
        total++;
        bySection.set(r.section, (bySection.get(r.section) ?? 0) + 1);
        const key = `${r.section}|${clientId}|${r.kind}`;
        const left = have.get(key) ?? 0;
        if (left > 0) {
          have.set(key, left - 1);
          skipped++;
          continue;
        }
        data.push({
          month,
          section: r.section,
          clientId,
          kind: r.kind,
          qty: r.kind === 'BLOG' ? 1 : r.qty,
          done: r.kind === 'BLOG' ? (r.steps.includes('completed') ? 1 : 0) : r.done,
          words: r.words,
          writerId,
          askedById,
          dueDate: r.dueDate ? new Date(r.dueDate) : null,
          steps,
          hold: r.hold,
          note: r.note,
          link: r.link,
          sort: ++sort,
          createdById: v.userId,
        });
      }
    }
    if (!input.dryRun && data.length) await this.prisma.contentItem.createMany({ data });
    return {
      month,
      dryRun: input.dryRun,
      rows: total,
      created: input.dryRun ? 0 : data.length,
      toAdd: data.length + comingRows,
      skipped,
      bySection: [...bySection.entries()].map(([section, rows]) => ({ section, rows })),
      unmatchedClients: [...unmatchedClients].sort(),
      newClients: [...newClients.values()].map((c) => c.name).sort(),
      unmatchedPeople: [...unmatchedPeople].sort(),
      problems: read.problems,
    };
  }
}

/** Loop lines that sum up other rows rather than name a client. */
const NOT_A_CLIENT = /^(all clients?|total|grand total)$/i;

/** A best guess at the market from a company name; the PM corrects it on the client page. */
export function guessMarket(name: string): string {
  if (/\b(L\.?L\.?C|FZ-?C|FZE|FZCO|DMCC|Dubai|Abu Dhabi|Sharjah|UAE)\b/i.test(name)) return 'AE';
  if (/\b(Pty|Australia|Melbourne|Sydney|Brisbane|Perth|Adelaide)\b/i.test(name)) return 'AU';
  if (/\b(Saudi|Riyadh|Jeddah|KSA)\b/i.test(name)) return 'SA';
  if (/\b(NZ|New Zealand|Auckland)\b/i.test(name)) return 'NZ';
  if (/\b(UK|London|Ltd\.? UK)\b/i.test(name)) return 'UK';
  return 'IN';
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
