// Ranking reports (PRD 6.4 Reports, like SERP Console's Email Draft and Approve & Send): the client
// email for one run. The draft starts from SERP Console's template; the team edits it, picks
// contacts (ids only, AGENTS.md rule 6) and sends it through the Ops Hub inbox with the keyword
// table as an Excel file. Who may send follows the inbox send rules.
import { Injectable } from '@nestjs/common';
import type { RankingCheck, RankingReport } from '@opshub/db';
import { present, scopesFor, type Scope } from '@opshub/policy';
import type { ListRankingsQuery, ReportVariant, SendRankingReportInput, UpdateRankingReportInput } from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { SendService } from '../inbox/send.service';
import { PrismaService } from '../prisma/prisma.service';
import { buildReportXlsx, ReportSheet } from '../worklog/report-xlsx';
import { RankingReportDto, RankingReportRowDto } from './rankings.dtos';
import { RankingsService } from './rankings.service';
import { reportEmail, reportFileName } from './report-template';

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@Injectable()
export class RankingReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rankings: RankingsService,
    private readonly sender: SendService,
  ) {}

  /** A run in the viewer's scope, or 404 (never says whether it exists). */
  private async check(v: AuthedViewer, scopes: Scope[], checkId: string) {
    const check = await this.prisma.rankingCheck.findFirst({
      where: { AND: [await this.rankings.where(v, scopes), { OR: [{ id: checkId }, { externalId: checkId }] }] },
      include: { client: { select: { companyName: true } }, report: true },
    });
    if (!check) throw Errors.notFound('Run');
    return check;
  }

  private async reportFor(v: AuthedViewer, scopes: Scope[], reportId: string) {
    const report = await this.prisma.rankingReport.findUnique({ where: { id: reportId } });
    if (!report) throw Errors.notFound('Report');
    const check = await this.check(v, scopes, report.checkId);
    return { report, check };
  }

  /** The period the report covers: from the run before (or the baseline) to this run. */
  private async period(check: RankingCheck): Promise<{ start: Date; end: Date }> {
    const before = await this.prisma.rankingCheck.findFirst({
      where: { clientId: check.clientId, department: check.department, checkedOn: { lt: check.checkedOn } },
      orderBy: { checkedOn: 'desc' },
      select: { checkedOn: true },
    });
    return { start: before?.checkedOn ?? check.baselineOn ?? check.checkedOn, end: check.checkedOn };
  }

  /** Reports tab: every run in scope with where its email stands, newest first. */
  async list(v: AuthedViewer, scopes: Scope[], q: ListRankingsQuery) {
    const checks = await this.prisma.rankingCheck.findMany({
      where: { AND: [await this.rankings.where(v, scopes, q.department), q.clientId ? { clientId: q.clientId } : {}] },
      include: { client: { select: { companyName: true } }, report: { select: { id: true, status: true, sentAt: true } } },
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
        status: c.report?.status === 'SENT' ? 'SENT' : c.reportSentAt ? 'SENT_ELSEWHERE' : c.report ? 'DRAFT' : 'NO_DRAFT',
        sentAt: (c.report?.sentAt ?? c.reportSentAt)?.toISOString() ?? null,
      }),
    );
  }

  /** Opens the run's draft, writing it from the template the first time. */
  async draft(v: AuthedViewer, scopes: Scope[], checkId: string) {
    const check = await this.check(v, scopes, checkId);
    if (check.report) return this.view(check.report, check);
    if (check.reportSentAt) throw Errors.invalidState('This report was already sent from SERP Console');
    const { start, end } = await this.period(check);
    // Client management defaults: template and contacts (only contacts still on the client).
    const setting = await this.prisma.rankingClientSetting.findUnique({ where: { clientId_department: { clientId: check.clientId, department: check.department } } });
    const variant = (setting?.variant ?? 'REGULAR') as ReportVariant;
    const live = setting ? new Set((await this.prisma.contact.findMany({ where: { clientId: check.clientId, id: { in: [...setting.contactIds, ...setting.ccContactIds] } }, select: { id: true } })).map((c) => c.id)) : new Set<string>();
    const email = reportEmail(variant, check.client.companyName, start, end);
    const report = await this.prisma.rankingReport.upsert({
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
    return this.view(report, check);
  }

  async get(v: AuthedViewer, scopes: Scope[], reportId: string) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    return this.view(report, check);
  }

  async update(v: AuthedViewer, scopes: Scope[], reportId: string, input: UpdateRankingReportInput) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    if (report.status !== 'DRAFT') throw Errors.invalidState('This report was already sent');
    const ids = [...new Set([...(input.contactIds ?? []), ...(input.ccContactIds ?? [])])];
    if (ids.length) {
      const found = await this.prisma.contact.count({ where: { id: { in: ids }, clientId: check.clientId } });
      if (found !== ids.length) throw Errors.validation("contactIds: must be this client's contacts");
    }
    // A new template rewrites the wording; an edit in the same request wins over it.
    const template = input.variant && input.variant !== report.variant ? reportEmail(input.variant, check.client.companyName, report.periodStart, report.periodEnd) : null;
    const updated = await this.prisma.rankingReport.update({
      where: { id: report.id },
      data: {
        ...(input.variant ? { variant: input.variant } : {}),
        subject: input.subject ?? template?.subject ?? report.subject,
        body: input.body ?? template?.body ?? report.body,
        ...(input.contactIds ? { contactIds: input.contactIds } : {}),
        ...(input.ccContactIds ? { ccContactIds: input.ccContactIds.filter((id) => !(input.contactIds ?? report.contactIds).includes(id)) } : {}),
      },
    });
    return this.view(updated, check);
  }

  /** The keyword table that goes with the email. */
  async attachment(v: AuthedViewer, scopes: Scope[], reportId: string) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    return this.workbook(report, check);
  }

  private async workbook(report: RankingReport, check: RankingCheck & { client: { companyName: string } }) {
    const keywords = await this.prisma.rankingKeyword.findMany({ where: { checkId: check.id }, orderBy: [{ position: { sort: 'asc', nulls: 'last' } }, { keyword: 'asc' }] });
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
          const change = k.previousPosition === null || k.position === null ? null : k.previousPosition - k.position;
          return [k.keyword, k.position ?? 'Not in top 100', k.previousPosition ?? '-', change ?? '-', k.baselinePosition ?? '-', k.rankingUrl ?? ''];
        }),
      );
    return { bytes: buildReportXlsx([sheet]), name };
  }

  /** Approve and send: one send per report, even when two people press Send at once. */
  async send(v: AuthedViewer, scopes: Scope[], reportId: string, input: SendRankingReportInput) {
    const { report, check } = await this.reportFor(v, scopes, reportId);
    if (!report.contactIds.length) throw Errors.validation('Add at least one recipient');
    const claimed = await this.prisma.rankingReport.updateMany({ where: { id: report.id, status: 'DRAFT' }, data: { status: 'SENDING' } });
    if (!claimed.count) throw Errors.invalidState('This report was already sent');
    try {
      const file = await this.workbook(report, check);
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
        [{ originalname: file.name, mimetype: XLSX, size: file.bytes.length, buffer: Buffer.from(file.bytes) }],
      );
      const now = new Date();
      const [sent] = await this.prisma.$transaction([
        this.prisma.rankingReport.update({ where: { id: report.id }, data: { status: 'SENT', sentAt: now, sentById: v.userId, communicationId: commId } }),
        this.prisma.rankingCheck.update({ where: { id: check.id }, data: { reportSentAt: now } }),
      ]);
      return this.view(sent, check);
    } catch (err) {
      await this.prisma.rankingReport.update({ where: { id: report.id }, data: { status: 'DRAFT' } });
      throw err;
    }
  }

  private async view(report: RankingReport, check: RankingCheck & { client: { companyName: string } }) {
    const [contacts, sentBy] = await Promise.all([
      this.prisma.contact.findMany({ where: { clientId: check.clientId }, orderBy: { role: 'asc' }, select: { id: true, label: true, emailEnc: true } }),
      report.sentById ? this.prisma.user.findUnique({ where: { id: report.sentById }, select: { name: true } }) : null,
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
      sentAt: report.sentAt?.toISOString() ?? null,
      sentByName: sentBy?.name ?? null,
      communicationId: report.communicationId,
      attachmentName: reportFileName(check.client.companyName, report.periodStart, report.periodEnd),
      recipients: contacts.map((c) => ({ contactId: c.id, label: c.label, hasEmail: c.emailEnc !== null })),
    });
  }
}
