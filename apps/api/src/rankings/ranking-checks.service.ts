// The buttons of a finished run (PRD 6.4, as SERP Console): Download Excel, Upload verified Excel and
// Delete run. The download is the team's keyword template with the ranks filled in, so the checked file
// can be uploaded again as it is.
import { Injectable } from '@nestjs/common';
import { rankingComparison, runKeywordNames } from '@opshub/db';
import { KeywordExcelError, normalizeKeyword, readVerifiedExcel, type VerifiedRow } from '@opshub/integrations';
import type { Scope } from '@opshub/policy';
import { AuditService } from '../audit/audit.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import type { IncomingFile } from '../projects/projects.service';
import { buildReportXlsx, ReportSheet, type Cell } from '../worklog/report-xlsx';
import { cleanName, RankingReportsService } from './ranking-reports.service';
import { RankingsService } from './rankings.service';
import { ordinalDate } from './report-template';

const NOT_IN_100 = 'Not in 100';
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** SERP Console's words for the Change column. */
export function changeLabel(now: number | null, before: number | null): string {
  if (now === null && before === null) return '-';
  if (before === null) return '↑ New';
  if (now === null) return '↓ Lost';
  if (now === before) return '→ 0';
  return now < before ? `↑ +${before - now}` : `↓ -${now - before}`;
}

/** The keyword as in the file: a second copy for another location is saved with the location in its name. */
function plainName(k: { keyword: string; locationName: string | null }, all: ReadonlyArray<{ keyword: string }>): string {
  const end = ` (${k.locationName ?? ''})`;
  if (!k.locationName || !k.keyword.endsWith(end)) return k.keyword;
  const plain = k.keyword.slice(0, -end.length);
  return all.some((o) => normalizeKeyword(o.keyword) === normalizeKeyword(plain)) ? plain : k.keyword;
}

/** The keyword file's columns of a SERP Console run, kept when its ranks are corrected. */
const fileColumns = (k: { rowNumber: number | null; fullUrl: string | null; targetUrl: string | null; locationName: string | null; seDomain: string | null; languageName: string | null } | undefined) =>
  k ? { rowNumber: k.rowNumber, fullUrl: k.fullUrl, targetUrl: k.targetUrl, locationName: k.locationName, seDomain: k.seDomain, languageName: k.languageName } : {};

@Injectable()
export class RankingChecksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rankings: RankingsService,
    private readonly reports: RankingReportsService,
    private readonly audit: AuditService,
  ) {}

  /** The Ops Hub run behind a check, with its rows. Null for a SERP Console run. */
  private runOf(checkId: string) {
    return this.prisma.rankingRun.findUnique({ where: { checkId }, include: { rows: { orderBy: { rowNumber: 'asc' } } } });
  }

  async excel(v: AuthedViewer, scopes: Scope[], checkId: string) {
    const check = await this.reports.check(v, scopes, checkId);
    const [run, keywords] = await Promise.all([
      this.runOf(check.id),
      this.prisma.rankingKeyword.findMany({ where: { checkId: check.id }, orderBy: [{ rowNumber: { sort: 'asc', nulls: 'last' } }, { position: { sort: 'asc', nulls: 'last' } }, { keyword: 'asc' }] }),
    ]);
    // Without ranks to compare with, the file has no Previous and Change columns (as SERP Console).
    const compared = check.comparedOn;
    const byName = new Map(keywords.map((k) => [k.keyword, k]));
    const rank = (p: number | null) => p ?? NOT_IN_100;
    const cells = (k: (typeof keywords)[number]): Cell[] => [
      ...(compared ? [k.previousPosition ?? (k.previousListed ? NOT_IN_100 : '-')] : []),
      rank(k.position),
      ...(compared ? [changeLabel(k.position, k.previousPosition)] : []),
      k.rankingUrl ?? '',
    ];
    const file = (keyword: string, r: { fullUrl: string | null; targetUrl: string | null; locationName: string | null; seDomain: string | null; languageName: string | null }): Cell[] =>
      [keyword, r.fullUrl ?? '', r.targetUrl ?? '', `${keyword} ${r.fullUrl ?? ''}`.trim(), r.locationName ?? '', r.seDomain ?? '', r.languageName ?? ''];
    const fileHead: Array<[string, number]> = [['Keywords', 40], ['Full URL', 30], ['URL', 24], ['Concatenate', 50], ['Location', 22], ['Domain', 16], ['Language', 12]];
    const rankHead: Array<[string, number]> = [
      ['Status', 12],
      ...(compared ? [[`Previous (${ordinalDate(compared)})`, 28] as [string, number]] : []),
      ['Ranks', 12],
      ...(compared ? [['Change', 10] as [string, number]] : []),
      ['Ranking URL', 60],
    ];

    let head: Array<[string, number]>;
    let rows: Cell[][];
    if (run) {
      head = [...fileHead, ...rankHead];
      const names = new Map(this.named(run.rows));
      rows = run.rows.map((r) => {
        const k = byName.get(names.get(r.id) ?? '');
        const own = file(r.keyword, r);
        if (r.status === 'DONE' && k) return [...own, 'Completed', ...cells(k)];
        return [...own, r.status === 'FAILED' ? 'Failed' : r.status === 'DONE' ? 'Completed' : 'Pending', ...(compared ? [''] : []), r.status === 'DONE' ? rank(r.position) : '', ...(compared ? ['-'] : []), r.rankingUrl ?? ''];
      });
    } else if (keywords.some((k) => k.targetUrl)) {
      head = [...fileHead, ...rankHead];
      rows = keywords.map((k) => [...file(plainName(k, keywords), k), 'Completed', ...cells(k)]);
    } else {
      // An old report imported in SERP Console: only keywords and ranks exist.
      head = [['Keywords', 40], ...rankHead];
      rows = keywords.map((k) => [k.keyword, 'Completed', ...cells(k)]);
    }
    const sheet = new ReportSheet('Keywords');
    sheet.rows.push({ cells: head.map(([h]) => h), style: 'head' }, ...rows.map((c) => ({ cells: c, style: 'body' as const })));
    sheet.widths.push(...head.map(([, w]) => w));
    const source = run?.sourceFilename ?? check.sourceFilename;
    const name = source ? `${cleanName(source).replace(/\.xlsx?$/i, '')}.xlsx` : `${cleanName(check.client.companyName)} - Keyword Rankings - ${ordinalDate(check.checkedOn)}.xlsx`;
    return { bytes: buildReportXlsx([sheet]), name };
  }

  /** Row id to the name it has in the check. Failed rows have no name yet. */
  private named(rows: Array<{ id: string; keyword: string; locationName: string; status: string }>): Array<[string, string]> {
    const done = rows.filter((r) => r.status === 'DONE');
    const names = runKeywordNames(done);
    return done.flatMap((r, i) => (names[i] ? [[r.id, names[i]] as [string, string]] : []));
  }

  /**
   * The checked file replaces the run's ranks, all rows or none. The comparison stays as it was, and the
   * report email is written, or written again. A report the client already has becomes a draft again, but
   * only after a yes (`resend`).
   */
  async uploadVerified(v: AuthedViewer, scopes: Scope[], checkId: string, resend: boolean, file: IncomingFile | undefined) {
    const check = await this.reports.check(v, scopes, checkId);
    if (!file) throw Errors.validation('file: add the verified Excel (.xlsx)');
    if (check.report?.status === 'SENDING') throw Errors.conflict('The report is being sent right now. Try again in a minute');
    const run = await this.runOf(check.id);
    if (run && (run.status === 'QUEUED' || run.status === 'RUNNING')) throw Errors.conflict('This run is being checked again. Wait until it is finished');
    let parsed: ReturnType<typeof readVerifiedExcel>;
    try {
      parsed = readVerifiedExcel(new Uint8Array(file.buffer));
    } catch (err) {
      if (err instanceof KeywordExcelError) throw Errors.validation(`file: ${err.message}`);
      throw err;
    }
    if (parsed.problems.length) {
      const some = parsed.problems.slice(0, 5).map((p) => `Row ${p.rowNumber}: ${p.reason}`).join('. ');
      throw Errors.validation(`file: ${parsed.problems.length} ${parsed.problems.length === 1 ? 'row has a problem' : 'rows have a problem'}, so nothing was changed. ${some}`);
    }
    if (!parsed.rows.length) throw Errors.validation('file: the sheet has no keywords');

    // Only the runs compared with this one: the day it was checked, or the day its report went out.
    const days = [check.checkedOn, ...(check.clientReportOn ? [check.clientReportOn] : [])];
    const later = await this.prisma.rankingCheck.findMany({
      where: { clientId: check.clientId, department: check.department, checkedOn: { gt: check.checkedOn }, comparedOn: { in: days } },
      orderBy: { checkedOn: 'asc' },
      select: { id: true, reportSentAt: true, report: { select: { id: true } } },
    });
    if (later.some((c) => c.report || c.reportSentAt)) throw Errors.conflict('A later report already compares with this run, so its ranks cannot change');
    const wasSent = check.report?.status === 'SENT' || !!check.reportSentAt;

    const keywords = await this.prisma.rankingKeyword.findMany({ where: { checkId: check.id } });
    const old = new Map(keywords.map((k) => [k.keyword, k]));
    const matched = run ? this.matchRun(run.rows, parsed.rows) : this.matchKeywords(keywords, parsed.rows);
    const changes = parsed.hasUrls ? matched : matched.map((c) => ({ ...c, rankingUrl: old.get(c.name)?.rankingUrl ?? null }));
    // Asked last, so a wrong file is refused before the person is asked anything.
    if (wasSent && !resend) throw Errors.needsYes('ALREADY_SENT', 'This report was already sent to the client');

    const added = changes.filter((c) => !old.has(c.name));
    const compare = added.length ? await rankingComparison(this.prisma, { clientId: check.clientId, department: check.department }, changes.map((c) => c.name), check, check.checkedOn) : null;
    const now = new Date();
    await this.prisma.$transaction(
      async (tx) => {
        for (const c of changes) {
          if (c.rowId) {
            await tx.rankingRunRow.update({
              where: { id: c.rowId },
              data: { status: 'DONE', position: c.position, display: c.position === null ? NOT_IN_100 : String(c.position), rankingUrl: c.rankingUrl, lastError: null },
            });
          }
        }
        await tx.rankingKeyword.deleteMany({ where: { checkId: check.id } });
        await tx.rankingKeyword.createMany({
          data: changes.map((c) => ({
            checkId: check.id,
            keyword: c.name,
            position: c.position,
            rankingUrl: c.rankingUrl,
            previousPosition: old.get(c.name)?.previousPosition ?? compare?.previous(c.name) ?? null,
            previousListed: old.get(c.name)?.previousListed ?? compare?.previousListed(c.name) ?? false,
            ...fileColumns(old.get(c.name)),
            baselinePosition: old.get(c.name)?.baselinePosition ?? compare?.baseline(c.name) ?? null,
          })),
        });
        await tx.rankingCheck.update({ where: { id: check.id }, data: { editedAt: now, verifiedFilename: cleanName(file.originalname) } });
        // Later runs were compared with the old ranks: move them along (no report has gone out for them).
        for (const next of later) {
          for (const c of changes) {
            const before = old.get(c.name);
            if (before && before.position !== c.position)
              await tx.rankingKeyword.updateMany({ where: { checkId: next.id, keyword: c.name, previousPosition: before.position }, data: { previousPosition: c.position } });
          }
        }
        await this.audit.record(v.userId, 'RANKING_VERIFIED_UPLOAD', 'RankingCheck', check.id, { keywords: changes.length, resend: wasSent }, tx);
      },
      { timeout: 30_000 },
    );
    return this.reports.afterCorrection(v, scopes, check.id, wasSent);
  }

  private matchRun(rows: Array<{ id: string; keyword: string; locationName: string; status: string; position: number | null }>, file: VerifiedRow[]) {
    // One keyword can be in the run for several locations, so the location is part of the match when it has one.
    const key = (keyword: string, location: string | null) => `${normalizeKeyword(keyword)}|${normalizeKeyword(location ?? '')}`;
    const many = new Set(rows.map((r) => normalizeKeyword(r.keyword)).filter((k, i, all) => all.indexOf(k) !== i));
    const left = new Map<string, VerifiedRow[]>();
    for (const f of file) {
      const k = key(f.keyword, many.has(normalizeKeyword(f.keyword)) ? f.locationName : null);
      left.set(k, [...(left.get(k) ?? []), f]);
    }
    const found = rows.map((r) => ({ row: r, file: left.get(key(r.keyword, many.has(normalizeKeyword(r.keyword)) ? r.locationName : null))?.shift() }));
    this.assertSame(found.filter((f) => !f.file).length, [...left.values()].flat());
    // A keyword that could not be checked and still has no rank stays that way.
    const done = found.filter((f) => f.row.status === 'DONE' || !f.file!.empty);
    if (!done.length) throw Errors.validation('file: no keyword has a rank');
    const names = runKeywordNames(done.map((d) => d.row));
    return done.flatMap((d, i) => (names[i] ? [{ name: names[i], rowId: d.row.id as string | null, position: d.file!.position, rankingUrl: d.file!.rankingUrl }] : []));
  }

  private matchKeywords(keywords: Array<{ keyword: string; locationName: string | null }>, file: VerifiedRow[]) {
    const left = [...file];
    // The first row that fits, once: by the run's name for it, or by the file's keyword and location.
    const take = (fits: (f: VerifiedRow) => boolean) => {
      const at = left.findIndex(fits);
      return at < 0 ? undefined : left.splice(at, 1)[0];
    };
    const same = (a: string | null, b: string | null) => normalizeKeyword(a ?? '') === normalizeKeyword(b ?? '');
    const found = keywords.map((k) => {
      const plain = plainName(k, keywords);
      const twice = keywords.some((o) => o !== k && same(plainName(o, keywords), plain));
      return {
        name: k.keyword,
        file: take((f) => same(f.keyword, plain) && (!twice || !f.locationName || same(f.locationName, k.locationName))) ?? take((f) => same(f.keyword, k.keyword)),
      };
    });
    this.assertSame(found.filter((f) => !f.file).length, left);
    return found.map((f) => ({ name: f.name, rowId: null as string | null, position: f.file!.position, rankingUrl: f.file!.rankingUrl }));
  }

  private assertSame(missing: number, extra: VerifiedRow[]) {
    if (!missing && !extra.length) return;
    const parts = [
      missing ? `${missing} ${missing === 1 ? 'keyword of this run is' : 'keywords of this run are'} missing` : '',
      extra.length ? `${extra.length} ${extra.length === 1 ? 'row is' : 'rows are'} not in this run or listed twice (row ${extra.slice(0, 5).map((r) => r.rowNumber).join(', ')})` : '',
    ].filter(Boolean);
    throw Errors.validation(`file: this file does not match the run, so nothing was changed: ${parts.join(', and ')}. Use the file from Download Excel`);
  }

  /** Delete run: the run, its ranks and its report. A SERP Console run is remembered, so the copy does not bring it back. */
  async remove(v: AuthedViewer, scopes: Scope[], checkId: string) {
    const check = await this.reports.check(v, scopes, checkId);
    if (check.report?.status === 'SENDING') throw Errors.conflict('The report is being sent right now. Try again in a minute');
    const run = await this.prisma.rankingRun.findUnique({ where: { checkId: check.id }, select: { id: true, status: true } });
    if (run && (run.status === 'QUEUED' || run.status === 'RUNNING')) throw Errors.conflict('This run is being checked. Cancel it first');
    await this.prisma.$transaction(async (tx) => {
      if (run) await tx.rankingRun.delete({ where: { id: run.id } });
      else await tx.rankingDeletedRun.upsert({ where: { externalId: check.externalId }, update: {}, create: { externalId: check.externalId, deletedById: v.userId } });
      await tx.rankingCheck.delete({ where: { id: check.id } });
      await this.audit.record(v.userId, 'RANKING_RUN_DELETED', 'RankingCheck', check.id, { clientId: check.clientId, checkedOn: ymd(check.checkedOn), reportSent: !!check.reportSentAt }, tx);
    });
  }
}

