// Ranking reports (PRD 6.4 Reports, like SERP Console's Email Draft and Approve & Send): the client
// email for one run. The draft starts from SERP Console's template; the team edits it, picks
// contacts (ids only, AGENTS.md rule 6) and sends it through the Ops Hub inbox with the keyword
// table as an Excel file. Who may send follows the inbox send rules.
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { RankingCheck, RankingReport } from '@opshub/db';
import { KeywordExcelError, normalizeKeyword, sheetTexts } from '@opshub/integrations';
import { present, scopesFor, type Scope } from '@opshub/policy';
import {
  MAX_REPORT_FILES,
  type ListRankingsQuery,
  type RankingDepartment,
  type ReportVariant,
  type SendRankingReportInput,
  type UpdateRankingReportInput,
} from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { SendService } from '../inbox/send.service';
import { PrismaService } from '../prisma/prisma.service';
import type { IncomingFile } from '../projects/projects.service';
import { StorageService } from '../storage/storage.service';
import { buildReportXlsx, ReportSheet } from '../worklog/report-xlsx';
import {
  buildConsolidated,
  ConsolidatedFileError,
  consolidatedFileName,
  describeConsolidated,
  previewXlsx,
} from './consolidated-xlsx';
import {
  ConsolidatedHistoryDto,
  ConsolidatedInfoDto,
  FilePreviewDto,
  RankingReportDto,
  RankingReportFileDto,
  RankingReportRowDto,
} from './rankings.dtos';
import { RankingsService } from './rankings.service';
import { ordinalDate, reportEmail, reportFileName } from './report-template';

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PDF = 'application/pdf';

type CheckWithClient = RankingCheck & { client: { companyName: string } };
export type StoredFile = { bytes: Buffer; name: string; contentType: string };

/** PDF or Excel (.xlsx) only, by the file's first bytes, not its name. */
function fileKind(file: IncomingFile): { contentType: string; ext: 'pdf' | 'xlsx' } | null {
  const b = file.buffer;
  if (b.length >= 5 && b.subarray(0, 5).toString('latin1') === '%PDF-')
    return { contentType: PDF, ext: 'pdf' };
  if (
    b.length >= 4 &&
    b[0] === 0x50 &&
    b[1] === 0x4b &&
    b[2] === 0x03 &&
    b[3] === 0x04 &&
    /\.xlsx$/i.test(file.originalname)
  )
    return { contentType: XLSX, ext: 'xlsx' };
  return null;
}

/** A safe file name: no path or control characters. */
export const cleanName = (name: string) =>
  [...name]
    .filter((ch) => ch.charCodeAt(0) >= 32 && !'\\/:*?"<>|'.includes(ch))
    .join('')
    .trim()
    .slice(0, 200) || 'file';

function assertDraft(report: { status: string }) {
  if (report.status === 'REJECTED') throw Errors.invalidState('This report was rejected. Take it back to draft first');
  if (report.status !== 'DRAFT') throw Errors.invalidState('This report was already sent');
}

const todayInIndia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

@Injectable()
export class RankingReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rankings: RankingsService,
    private readonly sender: SendService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  /** A run in the viewer's scope, or 404 (never says whether it exists). */
  async check(v: AuthedViewer, scopes: Scope[], checkId: string) {
    const check = await this.prisma.rankingCheck.findFirst({
      where: {
        AND: [
          await this.rankings.where(v, scopes),
          { OR: [{ id: checkId }, { externalId: checkId }] },
        ],
      },
      include: { client: { select: { companyName: true } }, report: true },
    });
    if (!check) throw Errors.notFound('Run');
    return check;
  }

  private async reportFor(v: AuthedViewer, scopes: Scope[], reportId: string) {
    const report = await this.prisma.rankingReport.findUnique({ where: { id: reportId } });
    if (!report) throw Errors.notFound('Report');
    const check = await this.check(v, scopes, report.checkId);
    return { report: await this.inStep(report, check), check };
  }

  /** The period the report covers: from the ranks it is compared with to this run. */
  private period(check: RankingCheck): { start: Date; end: Date } {
    return { start: check.comparedOn ?? check.checkedOn, end: check.checkedOn };
  }

  /** The report's start date, also in the subject and body the team may have edited. */
  private startingOn(report: RankingReport, start: Date) {
    const words = (d: Date) => `${ordinalDate(d)} - ${ordinalDate(report.periodEnd)}`;
    return {
      periodStart: start,
      subject: report.subject.replace(words(report.periodStart), words(start)),
      body: report.body.replace(words(report.periodStart), words(start)),
    };
  }

  /** SERP Console may say later what a run compares with: a draft written before that takes the new date. */
  private async inStep(report: RankingReport, check: RankingCheck): Promise<RankingReport> {
    if (report.status !== 'DRAFT' || !check.comparedOn || ymd(check.comparedOn) === ymd(report.periodStart)) return report;
    await this.prisma.rankingReport.updateMany({ where: { id: report.id, status: 'DRAFT' }, data: this.startingOn(report, check.comparedOn) });
    return this.prisma.rankingReport.findUniqueOrThrow({ where: { id: report.id } });
  }

  /** Reports tab: every run in scope with where its email stands, newest first. */
  async list(v: AuthedViewer, scopes: Scope[], q: ListRankingsQuery) {
    const checks = await this.prisma.rankingCheck.findMany({
      where: {
        AND: [
          await this.rankings.where(v, scopes, q.department),
          q.clientId ? { clientId: q.clientId } : {},
        ],
      },
      include: {
        client: { select: { companyName: true } },
        report: { select: { id: true, status: true, sentAt: true, sentManually: true } },
      },
      orderBy: [{ checkedOn: 'desc' }, { id: 'asc' }],
      take: 200,
    });
    return checks.map((c) =>
      present(RankingReportRowDto, {
        checkId: c.id,
        reportId: c.report?.id ?? null,
        clientId: c.clientId,
        clientName: c.client.companyName,
        department: c.department,
        checkedOn: ymd(c.checkedOn),
        status:
          c.report?.status === 'SENT'
            ? c.report.sentManually
              ? 'SENT_MANUALLY'
              : 'SENT'
            : c.reportSentAt && !c.editedAt
              ? 'SENT_ELSEWHERE'
              : c.report
                ? c.report.status === 'REJECTED'
                  ? 'REJECTED'
                  : 'DRAFT'
                : c.reportSentAt
                  ? 'SENT_ELSEWHERE'
                  : 'NO_DRAFT',
        sentAt: (c.report?.sentAt ?? c.reportSentAt)?.toISOString() ?? null,
      }),
    );
  }

  /** Opens the run's draft, writing it from the template the first time. */
  async draft(v: AuthedViewer, scopes: Scope[], checkId: string) {
    const check = await this.check(v, scopes, checkId);
    if (check.report) return this.view(await this.inStep(check.report, check), check);
    if (check.reportSentAt)
      throw Errors.invalidState('This report was already sent from SERP Console');
    return this.view(await this.newDraft(v, check), check);
  }

  private async newDraft(v: AuthedViewer, check: CheckWithClient) {
    const { start, end } = this.period(check);
    // Client management defaults: template and contacts (only contacts still on the client).
    const setting = await this.prisma.rankingClientSetting.findUnique({
      where: { clientId_department: { clientId: check.clientId, department: check.department } },
    });
    const variant = (setting?.variant ?? 'REGULAR') as ReportVariant;
    const live = setting
      ? new Set(
          (
            await this.prisma.contact.findMany({
              where: {
                clientId: check.clientId,
                id: { in: [...setting.contactIds, ...setting.ccContactIds] },
              },
              select: { id: true },
            })
          ).map((c) => c.id),
        )
      : new Set<string>();
    const email = reportEmail(variant, check.client.companyName, start, end);
    return this.prisma.rankingReport.upsert({
      where: { checkId: check.id },
      update: {},
      create: {
        checkId: check.id,
        variant,
        ...email,
        contactIds: (setting?.contactIds ?? []).filter((id) => live.has(id)),
        ccContactIds: (setting?.ccContactIds ?? []).filter((id) => live.has(id)),
        periodStart: start,
        periodEnd: end,
        createdById: v.userId,
      },
    });
  }

  /**
   * After "Upload verified Excel": the email is written from the template again with the same contacts,
   * and a report the client already has is a draft again, marked "(Updated)".
   */
  async afterCorrection(v: AuthedViewer, scopes: Scope[], checkId: string, wasSent: boolean) {
    const check = await this.check(v, scopes, checkId);
    const report = check.report ?? (await this.newDraft(v, check));
    const email = reportEmail(report.variant as ReportVariant, check.client.companyName, report.periodStart, report.periodEnd);
    const updated = await this.prisma.rankingReport.update({
      where: { id: report.id },
      data: {
        status: 'DRAFT',
        subject: wasSent ? `${email.subject} (Updated)` : email.subject,
        body: email.body,
        // Sent from SERP Console before: count that send too.
        ...(wasSent && report.sendCount === 0 ? { sendCount: 1 } : {}),
      },
    });
    return this.view(updated, check);
  }

  /** Regenerate: the subject and body from the template again; contacts and files stay. */
  async regenerate(v: AuthedViewer, scopes: Scope[], reportId: string) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    assertDraft(report);
    const email = reportEmail(report.variant as ReportVariant, check.client.companyName, report.periodStart, report.periodEnd);
    const updated = await this.prisma.rankingReport.update({
      where: { id: report.id },
      data: { subject: report.sendCount ? `${email.subject} (Updated)` : email.subject, body: email.body },
    });
    return this.view(updated, check);
  }

  /** Reject: the report does not go out until someone takes it back to draft. */
  async setRejected(v: AuthedViewer, scopes: Scope[], reportId: string, rejected: boolean) {
    const { report } = await this.reportFor(v, scopes, reportId);
    const [from, to] = rejected ? ['DRAFT', 'REJECTED'] : ['REJECTED', 'DRAFT'];
    const moved = await this.prisma.rankingReport.updateMany({ where: { id: report.id, status: from }, data: { status: to } });
    if (!moved.count) throw Errors.invalidState(rejected ? 'Only a draft can be rejected' : 'This report is not rejected');
    return this.get(v, scopes, reportId);
  }

  /** Mark as sent manually: the client got this report another way. Nothing is emailed. */
  async markSent(v: AuthedViewer, scopes: Scope[], reportId: string, sentOn: string, file: IncomingFile | undefined) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    assertDraft(report);
    if (sentOn > todayInIndia()) throw Errors.validation('sentOn: the date cannot be in the future');
    if (sentOn < ymd(check.checkedOn)) throw Errors.validation('sentOn: the date cannot be before the run');
    if (!file) throw Errors.validation('file: add the Excel or PDF the client got');
    const kind = fileKind(file);
    if (!kind) throw Errors.validation('file: only PDF or Excel (.xlsx) files');
    if (kind.ext === 'xlsx') {
      let texts: Set<string>;
      try {
        texts = sheetTexts(new Uint8Array(file.buffer));
      } catch (err) {
        if (err instanceof KeywordExcelError) throw Errors.validation(`file: ${err.message}`);
        throw err;
      }
      const keywords = await this.prisma.rankingKeyword.findMany({ where: { checkId: check.id }, select: { keyword: true } });
      const found = keywords.filter((k) => texts.has(normalizeKeyword(k.keyword))).length;
      if (found < keywords.length / 2) throw Errors.validation(`file: only ${found} of ${keywords.length} keywords of this run are in the file. Add the report of this run`);
    }
    const key = `rankings/reports/${report.id}/${randomUUID()}.${kind.ext}`;
    await this.storage.put(key, file.buffer, kind.contentType);
    const sentAt = new Date(`${sentOn}T00:00:00.000Z`);
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.rankingReport.updateMany({
        where: { id: report.id, status: 'DRAFT' },
        data: { status: 'SENT', sentManually: true, sentAt, sentById: v.userId, communicationId: null, sendCount: { increment: 1 }, attachRanking: false },
      });
      if (!claimed.count) throw Errors.invalidState('This report was already sent');
      // Only what the client got is kept with the report.
      await tx.rankingReportFile.deleteMany({ where: { reportId: report.id } });
      await tx.rankingReportFile.create({
        data: { reportId: report.id, fileName: cleanName(file.originalname), contentType: kind.contentType, size: file.buffer.length, storageKey: key, uploadedById: v.userId },
      });
      await tx.rankingCheck.update({ where: { id: check.id }, data: { reportSentAt: sentAt } });
      await this.audit.record(v.userId, 'RANKING_SENT_MANUALLY', 'RankingReport', report.id, { sentOn }, tx);
    });
    return this.get(v, scopes, reportId);
  }

  /** "Compare against": the client's earlier runs and uploaded previous rankings. */
  private async compareOptions(check: RankingCheck) {
    const same = { clientId: check.clientId, department: check.department };
    const [checks, uploads] = await Promise.all([
      this.prisma.rankingCheck.findMany({ where: { ...same, checkedOn: { lt: check.checkedOn } }, orderBy: [{ checkedOn: 'desc' }, { syncedAt: 'desc' }], take: 24, select: { id: true, checkedOn: true, clientReportOn: true } }),
      this.prisma.rankingBaseline.findMany({ where: { ...same, baselineOn: { lt: check.checkedOn } }, orderBy: [{ baselineOn: 'desc' }, { createdAt: 'desc' }], take: 10, select: { id: true, baselineOn: true } }),
    ]);
    return [
      // A run the client got is known by the day of that report, as in comparedOn.
      ...checks.map((c) => ({ id: c.id, date: ymd(c.clientReportOn && c.clientReportOn < check.checkedOn ? c.clientReportOn : c.checkedOn), label: 'Run' })),
      ...uploads.map((b) => ({ id: `baseline:${b.id}`, date: ymd(b.baselineOn), label: 'Uploaded previous ranking' })),
    ].sort((a, b) => b.date.localeCompare(a.date));
  }

  /** Points the run's "before" at another date and says so in the email. */
  private async compareWith(report: RankingReport, check: CheckWithClient, id: string): Promise<RankingReport> {
    const option = (await this.compareOptions(check)).find((o) => o.id === id);
    if (!option) throw Errors.validation("compareWith: pick one of this client's earlier rankings");
    const before = id.startsWith('baseline:')
      ? (await this.prisma.rankingBaselineRow.findMany({ where: { baselineId: id.slice(9) }, select: { normalizedKeyword: true, position: true } })).map((r) => [r.normalizedKeyword, r.position] as const)
      : (await this.prisma.rankingKeyword.findMany({ where: { checkId: id }, select: { keyword: true, position: true } })).map((r) => [normalizeKeyword(r.keyword), r.position] as const);
    const positions = new Map(before);
    const start = new Date(`${option.date}T00:00:00.000Z`);
    const keywords = await this.prisma.rankingKeyword.findMany({ where: { checkId: check.id }, select: { id: true, keyword: true } });
    return this.prisma.$transaction(
      async (tx) => {
        for (const k of keywords) await tx.rankingKeyword.update({ where: { id: k.id }, data: { previousPosition: positions.get(normalizeKeyword(k.keyword)) ?? null, previousListed: positions.has(normalizeKeyword(k.keyword)) } });
        // Marked as changed here, so the SERP Console copy does not undo the choice.
        await tx.rankingCheck.update({ where: { id: check.id }, data: { editedAt: new Date(), comparedOn: start } });
        return tx.rankingReport.update({
          where: { id: report.id },
          data: this.startingOn(report, start),
        });
      },
      { timeout: 30_000 },
    );
  }

  async get(v: AuthedViewer, scopes: Scope[], reportId: string) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    return this.view(report, check);
  }

  async update(
    v: AuthedViewer,
    scopes: Scope[],
    reportId: string,
    input: UpdateRankingReportInput,
  ) {
    const { report: before, check } = await this.reportFor(v, scopes, reportId);
    assertDraft(before);
    const ids = [...new Set([...(input.contactIds ?? []), ...(input.ccContactIds ?? [])])];
    if (ids.length) {
      const found = await this.prisma.contact.count({
        where: { id: { in: ids }, clientId: check.clientId },
      });
      if (found !== ids.length)
        throw Errors.validation("contactIds: must be this client's contacts");
    }
    const report = input.compareWith ? await this.compareWith(before, check, input.compareWith) : before;
    // A new template rewrites the wording; an edit in the same request wins over it.
    const template =
      input.variant && input.variant !== report.variant
        ? reportEmail(input.variant, check.client.companyName, report.periodStart, report.periodEnd)
        : null;
    const updated = await this.prisma.rankingReport.update({
      where: { id: report.id },
      data: {
        ...(input.variant ? { variant: input.variant } : {}),
        subject: input.subject ?? template?.subject ?? report.subject,
        body: input.body ?? template?.body ?? report.body,
        ...(input.contactIds ? { contactIds: input.contactIds } : {}),
        ...(input.ccContactIds
          ? {
              ccContactIds: input.ccContactIds.filter(
                (id) => !(input.contactIds ?? report.contactIds).includes(id),
              ),
            }
          : {}),
        ...(input.attachRanking !== undefined ? { attachRanking: input.attachRanking } : {}),
      },
    });
    // A client setting, not just this report: later reports of the client follow it too.
    if (input.consolidated !== undefined) {
      await this.prisma.rankingClientSetting.upsert({
        where: { clientId_department: { clientId: check.clientId, department: check.department } },
        update: { consolidated: input.consolidated, reportConfirmed: true, updatedById: v.userId },
        create: {
          clientId: check.clientId,
          department: check.department,
          consolidated: input.consolidated,
          reportConfirmed: true,
          contactIds: [],
          ccContactIds: [],
          updatedById: v.userId,
        },
      });
    }
    return this.view(updated, check);
  }

  /** The keyword table that goes with the email: the consolidated Excel for a consolidated client. */
  async attachment(v: AuthedViewer, scopes: Scope[], reportId: string) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    const main = await this.mainFile(report, check);
    return { bytes: main.bytes, name: main.name };
  }

  /** The ranking Excel as a table, for the eye button. */
  async attachmentPreview(v: AuthedViewer, scopes: Scope[], reportId: string) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    const main = await this.mainFile(report, check);
    return present(FilePreviewDto, await previewXlsx(main.bytes));
  }

  private async isConsolidated(check: RankingCheck) {
    const setting = await this.prisma.rankingClientSetting.findUnique({
      where: { clientId_department: { clientId: check.clientId, department: check.department } },
      select: { consolidated: true },
    });
    return setting?.consolidated ?? false;
  }

  private history(check: RankingCheck) {
    return this.prisma.rankingConsolidated.findUnique({
      where: { clientId_department: { clientId: check.clientId, department: check.department } },
    });
  }

  /** Builds the consolidated Excel from the client's last one, or says why it cannot yet. */
  private async consolidatedBuild(report: RankingReport, check: CheckWithClient) {
    const history = await this.history(check);
    if (!history)
      return {
        error: `${check.client.companyName} gets the consolidated report, but the last consolidated Excel it received is not uploaded yet. Upload it here first.`,
        history: null,
      };
    const reportDate = ymd(check.checkedOn);
    if (reportDate <= ymd(history.newestOn)) {
      return {
        error: `The consolidated Excel already goes up to ${ymd(history.newestOn)}, but this report is dated ${reportDate}. Upload the right consolidated Excel.`,
        history,
      };
    }
    const rows = await this.prisma.rankingKeyword.findMany({
      where: { checkId: check.id },
      orderBy: [{ position: { sort: 'asc', nulls: 'last' } }, { keyword: 'asc' }],
      select: { keyword: true, position: true },
    });
    try {
      const built = await buildConsolidated(await this.storage.read(history.storageKey), {
        reportDate,
        rows,
      });
      return { built: { ...built, name: consolidatedFileName(check.client.companyName) }, history };
    } catch (err) {
      const why =
        err instanceof ConsolidatedFileError
          ? err.message
          : 'the file has something Ops Hub cannot read';
      return {
        error: `Could not build the consolidated report from the uploaded Excel: ${why}`,
        history,
      };
    }
  }

  /** The file the email carries besides the added ones. */
  private async mainFile(report: RankingReport, check: CheckWithClient): Promise<StoredFile> {
    if (await this.isConsolidated(check)) {
      const c = await this.consolidatedBuild(report, check);
      if (!c.built) throw Errors.invalidState(c.error);
      return { bytes: c.built.bytes, name: c.built.name, contentType: XLSX };
    }
    const w = await this.workbook(report, check);
    return { bytes: Buffer.from(w.bytes), name: w.name, contentType: XLSX };
  }

  /** What this report's consolidated Excel will hold, or why it cannot be built yet. */
  async consolidatedInfo(v: AuthedViewer, scopes: Scope[], reportId: string) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    if (!(await this.isConsolidated(check))) {
      return present(ConsolidatedInfoDto, {
        enabled: false,
        ready: false,
        error: null,
        fileName: null,
        newColumnLabel: null,
        dateColumns: 0,
        keywordCount: 0,
        added: [],
        dropped: [],
        history: null,
      });
    }
    const c = await this.consolidatedBuild(report, check);
    return present(ConsolidatedInfoDto, {
      enabled: true,
      ready: !!c.built,
      error: c.built ? null : c.error,
      fileName: c.built?.name ?? null,
      newColumnLabel: c.built?.newColumnLabel ?? null,
      dateColumns: c.built?.dateColumns ?? 0,
      keywordCount: c.built?.keywordCount ?? 0,
      added: c.built?.added ?? [],
      dropped: c.built?.dropped ?? [],
      history: c.history ? historyView(c.history) : null,
    });
  }

  /** The last consolidated Excel the client received; the next report builds on it. */
  async uploadConsolidated(
    v: AuthedViewer,
    scopes: Scope[],
    reportId: string,
    file: IncomingFile | undefined,
  ) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    assertDraft(report);
    if (!file) throw Errors.validation('file: add the last consolidated Excel (.xlsx)');
    if (fileKind(file)?.ext !== 'xlsx')
      throw Errors.validation('file: the consolidated report must be an Excel file (.xlsx)');
    let info: Awaited<ReturnType<typeof describeConsolidated>>;
    try {
      info = await describeConsolidated(file.buffer);
    } catch (err) {
      if (err instanceof ConsolidatedFileError) throw Errors.validation(`file: ${err.message}`);
      throw err;
    }
    await this.saveHistory(
      check.clientId,
      check.department as RankingDepartment,
      { bytes: file.buffer, name: cleanName(file.originalname) },
      info,
      'UPLOADED',
      null,
      v.userId,
    );
    return this.consolidatedInfo(v, scopes, reportId);
  }

  private async saveHistory(
    clientId: string,
    department: RankingDepartment,
    file: { bytes: Buffer; name: string },
    info: { newestDate: string; dateColumns: number; keywordCount: number },
    source: 'UPLOADED' | 'SENT',
    reportId: string | null,
    by: string,
  ) {
    const key = `rankings/consolidated/${clientId}/${randomUUID()}.xlsx`;
    await this.storage.put(key, file.bytes, XLSX);
    const data = {
      fileName: file.name,
      storageKey: key,
      newestOn: new Date(`${info.newestDate}T00:00:00.000Z`),
      dateColumns: info.dateColumns,
      keywordCount: info.keywordCount,
      source,
      reportId,
      updatedById: by,
    };
    await this.prisma.rankingConsolidated.upsert({
      where: { clientId_department: { clientId, department } },
      update: data,
      create: { clientId, department, ...data },
    });
  }

  /** Adds a PDF or Excel to the email, e.g. the client's Google Analytics report. */
  async addFile(
    v: AuthedViewer,
    scopes: Scope[],
    reportId: string,
    file: IncomingFile | undefined,
  ) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    assertDraft(report);
    if (!file) throw Errors.validation('file: add a PDF or Excel file');
    const kind = fileKind(file);
    if (!kind) throw Errors.validation('file: only PDF or Excel (.xlsx) files can be attached');
    if (
      (await this.prisma.rankingReportFile.count({ where: { reportId: report.id } })) >=
      MAX_REPORT_FILES
    ) {
      throw Errors.validation(`file: at most ${MAX_REPORT_FILES} files can be added`);
    }
    const key = `rankings/reports/${report.id}/${randomUUID()}.${kind.ext}`;
    await this.storage.put(key, file.buffer, kind.contentType);
    await this.prisma.rankingReportFile.create({
      data: {
        reportId: report.id,
        fileName: cleanName(file.originalname),
        contentType: kind.contentType,
        size: file.buffer.length,
        storageKey: key,
        uploadedById: v.userId,
      },
    });
    return this.view(report, check);
  }

  async removeFile(v: AuthedViewer, scopes: Scope[], reportId: string, fileId: string) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    assertDraft(report);
    const gone = await this.prisma.rankingReportFile.deleteMany({
      where: { id: fileId, reportId: report.id },
    });
    if (!gone.count) throw Errors.notFound('File');
    return this.view(report, check);
  }

  async file(
    v: AuthedViewer,
    scopes: Scope[],
    reportId: string,
    fileId: string,
  ): Promise<StoredFile> {
    const { report } = await this.reportFor(v, scopes, reportId);
    const f = await this.prisma.rankingReportFile.findFirst({
      where: { id: fileId, reportId: report.id },
    });
    if (!f) throw Errors.notFound('File');
    return {
      bytes: await this.storage.read(f.storageKey),
      name: f.fileName,
      contentType: f.contentType,
    };
  }

  /** An added Excel as a table, for the eye button (a PDF opens in the browser instead). */
  async filePreview(v: AuthedViewer, scopes: Scope[], reportId: string, fileId: string) {
    const f = await this.file(v, scopes, reportId, fileId);
    if (f.contentType !== XLSX) throw Errors.validation('Only Excel files are shown as a table');
    try {
      return present(FilePreviewDto, await previewXlsx(f.bytes));
    } catch (err) {
      if (err instanceof ConsolidatedFileError) throw Errors.validation(err.message);
      throw err;
    }
  }

  private async workbook(
    report: RankingReport,
    check: RankingCheck & { client: { companyName: string } },
  ) {
    const keywords = await this.prisma.rankingKeyword.findMany({
      where: { checkId: check.id },
      orderBy: [{ position: { sort: 'asc', nulls: 'last' } }, { keyword: 'asc' }],
    });
    const name = reportFileName(check.client.companyName, report.periodStart, report.periodEnd);
    const sheet = new ReportSheet('Keyword rankings')
      .line(`${check.client.companyName} Keyword Ranking Report`, 'title')
      .line(name.replace(/^.* - Keyword Ranking Report - /, '').replace(/\.xlsx$/, ''), 'sub')
      .table(
        'Keyword positions on Google',
        [
          { head: 'Keyword', width: 40 },
          { head: 'Current position', width: 16 },
          { head: 'Previous position', width: 16 },
          { head: 'Change', width: 12 },
          { head: 'Baseline position', width: 16 },
          { head: 'Ranking URL', width: 60 },
        ],
        keywords.map((k) => {
          const change =
            k.previousPosition === null || k.position === null
              ? null
              : k.previousPosition - k.position;
          return [
            k.keyword,
            k.position ?? 'Not in top 100',
            k.previousPosition ?? (k.previousListed ? 'Not in top 100' : '-'),
            change ?? '-',
            k.baselinePosition ?? '-',
            k.rankingUrl ?? '',
          ];
        }),
      );
    return { bytes: buildReportXlsx([sheet]), name };
  }

  /** Approve and send: one send per report, even when two people press Send at once. */
  async send(v: AuthedViewer, scopes: Scope[], reportId: string, input: SendRankingReportInput) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    assertDraft(report);
    if (!report.contactIds.length) throw Errors.validation('Add at least one recipient');
    if (!input.sameSubject) {
      const twin = await this.prisma.rankingReport.count({ where: { id: { not: report.id }, status: 'SENT', sentManually: false, subject: report.subject, check: { clientId: check.clientId } } });
      if (twin) throw Errors.needsYes('SAME_SUBJECT', 'An email with this subject was already sent to this client');
    }
    const extras = await this.prisma.rankingReportFile.findMany({
      where: { reportId: report.id },
      orderBy: { createdAt: 'asc' },
    });
    if (!report.attachRanking && !extras.length)
      throw Errors.validation('Attach the ranking report or add a file');
    const consolidated = report.attachRanking && (await this.isConsolidated(check));
    // Checked before claiming, so a consolidated report that cannot be built says why.
    const main = report.attachRanking ? await this.mainFile(report, check) : null;
    const claimed = await this.prisma.rankingReport.updateMany({
      where: { id: report.id, status: 'DRAFT' },
      data: { status: 'SENDING' },
    });
    if (!claimed.count) throw Errors.invalidState('This report was already sent');
    try {
      const files: StoredFile[] = [...(main ? [main] : [])];
      for (const f of extras)
        files.push({
          bytes: await this.storage.read(f.storageKey),
          name: f.fileName,
          contentType: f.contentType,
        });
      const project = await this.prisma.project.findFirst({
        where: { clientId: check.clientId, department: check.department },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      const commId = await this.sender.deliver(
        v,
        scopesFor(v.roles, 'inbox.send'),
        {
          channel: 'EMAIL',
          mode: 'NEW',
          clientId: check.clientId,
          mailboxId: input.mailboxId,
          contactIds: report.contactIds,
          ccContactIds: report.ccContactIds,
          toSender: false,
          addresses: [],
          subject: report.subject,
          body: report.body,
          projectId: project?.id ?? null,
          taskId: null,
        },
        files.map((f) => ({
          originalname: f.name,
          mimetype: f.contentType,
          size: f.bytes.length,
          buffer: f.bytes,
        })),
      );
      // The consolidated Excel just sent is what the next report builds on.
      if (consolidated && main) {
        await this.saveHistory(
          check.clientId,
          check.department as RankingDepartment,
          { bytes: main.bytes, name: main.name },
          await describeConsolidated(main.bytes),
          'SENT',
          report.id,
          v.userId,
        ).catch(() => undefined);
      }
      const now = new Date();
      const [sent] = await this.prisma.$transaction([
        this.prisma.rankingReport.update({
          where: { id: report.id },
          data: { status: 'SENT', sentAt: now, sentById: v.userId, communicationId: commId, sentManually: false, sendCount: { increment: 1 } },
        }),
        this.prisma.rankingCheck.update({ where: { id: check.id }, data: { reportSentAt: now } }),
      ]);
      return this.view(sent, check);
    } catch (err) {
      await this.prisma.rankingReport.update({
        where: { id: report.id },
        data: { status: 'DRAFT' },
      });
      throw err;
    }
  }

  private async view(report: RankingReport, check: CheckWithClient) {
    const [consolidated, files] = await Promise.all([
      this.isConsolidated(check),
      this.prisma.rankingReportFile.findMany({
        where: { reportId: report.id },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const [compareOptions, contacts, sentBy] = await Promise.all([
      report.status === 'DRAFT' ? this.compareOptions(check) : [],
      this.prisma.contact.findMany({
        where: { clientId: check.clientId },
        orderBy: { role: 'asc' },
        select: { id: true, label: true, emailEnc: true },
      }),
      report.sentById
        ? this.prisma.user.findUnique({ where: { id: report.sentById }, select: { name: true } })
        : null,
    ]);
    return present(RankingReportDto, {
      id: report.id,
      checkId: check.id,
      clientId: check.clientId,
      clientName: check.client.companyName,
      department: check.department,
      checkedOn: ymd(check.checkedOn),
      periodStart: ymd(report.periodStart),
      periodEnd: ymd(report.periodEnd),
      variant: report.variant as ReportVariant,
      subject: report.subject,
      body: report.body,
      contactIds: report.contactIds,
      ccContactIds: report.ccContactIds,
      status: report.status,
      sendCount: report.sendCount,
      sentManually: report.sentManually,
      compareOptions,
      sentAt: report.sentAt?.toISOString() ?? null,
      sentByName: sentBy?.name ?? null,
      communicationId: report.communicationId,
      attachmentName: consolidated
        ? consolidatedFileName(check.client.companyName)
        : reportFileName(check.client.companyName, report.periodStart, report.periodEnd),
      attachRanking: report.attachRanking,
      consolidated,
      files: files.map((f) =>
        present(RankingReportFileDto, {
          id: f.id,
          fileName: f.fileName,
          contentType: f.contentType,
          size: f.size,
          createdAt: f.createdAt.toISOString(),
        }),
      ),
      recipients: contacts.map((c) => ({
        contactId: c.id,
        label: c.label,
        hasEmail: c.emailEnc !== null,
      })),
    });
  }
}

export function historyView(h: {
  fileName: string;
  newestOn: Date;
  dateColumns: number;
  keywordCount: number;
  source: string;
  updatedAt: Date;
}) {
  return present(ConsolidatedHistoryDto, {
    fileName: h.fileName,
    newestOn: ymd(h.newestOn),
    dateColumns: h.dateColumns,
    keywordCount: h.keywordCount,
    source: h.source === 'SENT' ? 'SENT' : 'UPLOADED',
    updatedAt: h.updatedAt.toISOString(),
  });
}
