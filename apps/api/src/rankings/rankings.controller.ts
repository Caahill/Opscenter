// Ranking dashboard routes (PRD 6.4): Admin, PMs and the SEO and Advanced SEO teams (rankings.read).
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { present, type Scope } from '@opshub/policy';
import {
  BulkRankingClientsInput,
  type BulkRankingClientsInput as BulkInput,
  ManualSendInput,
  type ManualSendInput as ManualInput,
  StartRankingRunInput,
  type StartRankingRunInput as StartInput,
  UrgentRankingRunInput,
  type UrgentRankingRunInput as UrgentInput,
  VerifiedRankingInput,
  type VerifiedRankingInput as VerifiedInput,
  CreateRankingRunInput,
  type CreateRankingRunInput as CreateRun,
  CreateRankingSlotInput,
  ListRankingsQuery,
  UpdateRankingClientInput,
  type UpdateRankingClientInput as UpdateClientInput,
  SlotClashQuery,
  type CreateRankingSlotInput as CreateSlot,
  type SlotClashQuery as ClashQuery,
  SendRankingReportInput,
  UploadRankingBaselineInput,
  type UploadRankingBaselineInput as UploadBaseline,
  UpdateRankingReportInput,
  type ListRankingsQuery as ListQuery,
  type SendRankingReportInput as SendInput,
  type UpdateRankingReportInput as UpdateInput,
} from '@opshub/shared';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { AckDto } from '../policy/dtos';
import { sendXlsx } from '../worklog/worklog.controller';
import { uploadLimits } from '../projects/projects.controller';
import type { IncomingFile } from '../projects/projects.service';
import { RankingChecksService } from './ranking-checks.service';
import { RankingClientsService } from './ranking-clients.service';
import { RankingRunsService } from './ranking-runs.service';
import { RankingSlotsService } from './ranking-slots.service';
import { RankingReportsService } from './ranking-reports.service';
import { RankingsService } from './rankings.service';

@Controller('rankings')
export class RankingsController {
  constructor(
    private readonly rankings: RankingsService,
    private readonly reports: RankingReportsService,
    private readonly slots: RankingSlotsService,
    private readonly clients: RankingClientsService,
    private readonly queue: RankingRunsService,
    private readonly checks: RankingChecksService,
  ) {}

  @Get()
  @Requires('rankings.read')
  list(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Query(new ZodPipe(ListRankingsQuery)) q: ListQuery,
  ) {
    return this.rankings.list(v, s, q);
  }

  /** Overview tab (SERP Console parity). Declared before :clientId so the paths do not collide. */
  @Get('overview')
  @Requires('rankings.read')
  overview(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Query(new ZodPipe(ListRankingsQuery)) q: ListQuery,
  ) {
    return this.rankings.overview(v, s, q);
  }

  @Get('runs')
  @Requires('rankings.read')
  runs(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Query(new ZodPipe(ListRankingsQuery)) q: ListQuery,
  ) {
    return this.rankings.runs(v, s, q);
  }

  @Get('runs/:checkId')
  @Requires('rankings.read')
  runDetail(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('checkId') checkId: string,
  ) {
    return this.rankings.runDetail(v, s, checkId);
  }

  /** Download Excel: the keyword template with the ranks filled in, for any run. */
  @Get('runs/:checkId/excel')
  @Requires('rankings.read')
  async runExcel(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('checkId') checkId: string,
    @Res() res: Response,
  ) {
    sendXlsx(res, await this.checks.excel(v, s, checkId));
  }

  /** Upload verified Excel: the corrected download replaces the run's ranks and writes the report. */
  @Post('runs/:checkId/verified')
  @HttpCode(200)
  @Requires('rankings.report')
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  verified(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('checkId') checkId: string,
    @Body(new ZodPipe(VerifiedRankingInput)) body: VerifiedInput,
    @UploadedFile() file: IncomingFile | undefined,
  ) {
    return this.checks.uploadVerified(v, s, checkId, body.resend === 'true', file);
  }

  @Delete('runs/:checkId')
  @Requires('rankings.run')
  async deleteRun(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('checkId') checkId: string,
  ) {
    await this.checks.remove(v, s, checkId);
    return present(AckDto, { ok: true });
  }

  /** Reports tab (PRD 6.4): every run and where its client email stands. */
  @Get('reports')
  @Requires('rankings.report')
  reportList(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Query(new ZodPipe(ListRankingsQuery)) q: ListQuery,
  ) {
    return this.reports.list(v, s, q);
  }

  /** Opens the run's email draft, writing it from the template the first time. */
  @Post('runs/:checkId/report')
  @Requires('rankings.report')
  draft(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('checkId') checkId: string,
  ) {
    return this.reports.draft(v, s, checkId);
  }

  @Get('reports/:id')
  @Requires('rankings.report')
  report(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.reports.get(v, s, id);
  }

  @Patch('reports/:id')
  @Requires('rankings.report')
  updateReport(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @Body(new ZodPipe(UpdateRankingReportInput)) body: UpdateInput,
  ) {
    return this.reports.update(v, s, id, body);
  }

  /** The Excel file that goes with the email, to check before sending. */
  @Get('reports/:id/attachment')
  @Requires('rankings.report')
  async attachment(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    sendXlsx(res, await this.reports.attachment(v, s, id));
  }

  /** The ranking Excel as a table (eye button). */
  @Get('reports/:id/attachment/preview')
  @Requires('rankings.report')
  attachmentPreview(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
  ) {
    return this.reports.attachmentPreview(v, s, id);
  }

  /** Consolidated report: what this report's Excel will hold, or why it cannot be built yet. */
  @Get('reports/:id/consolidated')
  @Requires('rankings.report')
  consolidated(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
  ) {
    return this.reports.consolidatedInfo(v, s, id);
  }

  /** The last consolidated Excel the client received; the next report adds its column in front. */
  @Post('reports/:id/consolidated')
  @Requires('rankings.report')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  uploadConsolidated(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @UploadedFile() file: IncomingFile | undefined,
  ) {
    return this.reports.uploadConsolidated(v, s, id, file);
  }

  /** Attachments (PRD 6.4): a PDF or Excel added to the email, e.g. a Google Analytics report. */
  @Post('reports/:id/files')
  @Requires('rankings.report')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  addFile(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @UploadedFile() file: IncomingFile | undefined,
  ) {
    return this.reports.addFile(v, s, id, file);
  }

  /** The added file; `?inline=1` shows a PDF in the browser (eye button) instead of downloading it. */
  @Get('reports/:id/files/:fileId')
  @Requires('rankings.report')
  async file(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @Param('fileId') fileId: string,
    @Query('inline') inline: string | undefined,
    @Res() res: Response,
  ) {
    const f = await this.reports.file(v, s, id, fileId);
    const ascii = f.name.replace(/[^\x20-\x7e]|["\\]/g, '_');
    const how = inline === '1' && f.contentType === 'application/pdf' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', f.contentType);
    res.setHeader(
      'Content-Disposition',
      `${how}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.end(f.bytes);
  }

  @Get('reports/:id/files/:fileId/preview')
  @Requires('rankings.report')
  filePreview(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @Param('fileId') fileId: string,
  ) {
    return this.reports.filePreview(v, s, id, fileId);
  }

  @Delete('reports/:id/files/:fileId')
  @Requires('rankings.report')
  removeFile(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @Param('fileId') fileId: string,
  ) {
    return this.reports.removeFile(v, s, id, fileId);
  }

  @Post('reports/:id/regenerate')
  @HttpCode(200)
  @Requires('rankings.report')
  regenerate(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.reports.regenerate(v, s, id);
  }

  @Post('reports/:id/reject')
  @HttpCode(200)
  @Requires('rankings.report')
  reject(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.reports.setRejected(v, s, id, true);
  }

  /** Back to draft. */
  @Post('reports/:id/reopen')
  @HttpCode(200)
  @Requires('rankings.report')
  reopen(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.reports.setRejected(v, s, id, false);
  }

  /** Mark as sent manually: the date and the file the client got; no email goes out. */
  @Post('reports/:id/sent-manually')
  @HttpCode(200)
  @Requires('rankings.report')
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  sentManually(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @Body(new ZodPipe(ManualSendInput)) body: ManualInput,
    @UploadedFile() file: IncomingFile | undefined,
  ) {
    return this.reports.markSent(v, s, id, body.sentOn, file);
  }

  /** Approve and send, through the Ops Hub inbox. */
  @Post('reports/:id/send')
  @Requires('rankings.report')
  send(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @Body(new ZodPipe(SendRankingReportInput)) body: SendInput,
  ) {
    return this.reports.send(v, s, id, body);
  }

  /** Run slots tab (PRD 6.4): every team's slot times; details for the viewer's own team. */
  @Get('slots')
  @Requires('rankings.read')
  slotList(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[]) {
    return this.slots.list(v, s);
  }

  @Get('slots/options')
  @Requires('rankings.book')
  slotOptions(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[]) {
    return this.slots.options(v, s);
  }

  /** The booking form checks clashes as you pick a time. */
  @Get('slots/clashes')
  @Requires('rankings.book')
  slotClashes(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Query(new ZodPipe(SlotClashQuery)) q: ClashQuery,
  ) {
    return this.slots.checkClashes(v, s, q);
  }

  @Post('slots')
  @Requires('rankings.book')
  book(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Body(new ZodPipe(CreateRankingSlotInput)) body: CreateSlot,
  ) {
    return this.slots.create(v, s, body);
  }

  @Delete('slots/:id')
  @Requires('rankings.book')
  async unbook(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
  ) {
    await this.slots.remove(v, s, id);
    return present(AckDto, { ok: true });
  }

  /** Start all (PRD 6.4): queue every client of the slot with its last keyword list. */
  @Post('slots/:id/start')
  @HttpCode(200)
  @Requires('rankings.run')
  startSlot(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
  ) {
    return this.queue.startSlot(v, s, id);
  }

  /** Status tab (PRD 6.4, Admin only): rank source and SERP Console mode, the queue and failures. */
  @Get('status')
  @Requires('rankings.status')
  status() {
    return this.queue.status();
  }

  /** New run (PRD 6.4): runs started in Ops Hub, in line and recently finished. */
  @Get('queue')
  @Requires('rankings.read')
  queueList(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[]) {
    return this.queue.list(v, s);
  }

  /** Run queue: every team's runs in line. Declared before queue/:id. */
  @Get('queue/line')
  @Requires('rankings.read')
  queueLine(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[]) {
    return this.queue.line(v, s);
  }

  @Get('queue/:id')
  @Requires('rankings.read')
  queueDetail(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
  ) {
    return this.queue.detail(v, s, id);
  }

  /** Reads the chosen keyword Excel and saves nothing. */
  @Post('queue/check')
  @HttpCode(200)
  @Requires('rankings.run')
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  checkFile(@UploadedFile() file: IncomingFile | undefined) {
    return this.queue.checkFile(file);
  }

  @Post('queue/:id/start')
  @HttpCode(200)
  @Requires('rankings.run')
  start(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @Body(new ZodPipe(StartRankingRunInput)) body: StartInput,
  ) {
    return this.queue.start(v, s, id, body);
  }

  @Post('queue/:id/urgent')
  @HttpCode(200)
  @Requires('rankings.run')
  urgent(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @Body(new ZodPipe(UrgentRankingRunInput)) body: UrgentInput,
  ) {
    return this.queue.makeUrgent(v, s, id, body.reason);
  }

  @Post('queue/:id/cancel')
  @HttpCode(200)
  @Requires('rankings.run')
  cancel(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.queue.cancel(v, s, id);
  }

  @Post('queue/:id/rerun-failed')
  @HttpCode(200)
  @Requires('rankings.run')
  rerunFailed(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.queue.rerunFailed(v, s, id);
  }

  /** Upload the keyword Excel; the run waits for Start run. */
  @Post('queue')
  @Requires('rankings.run')
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  startRun(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Body(new ZodPipe(CreateRankingRunInput)) body: CreateRun,
    @UploadedFile() file: IncomingFile | undefined,
  ) {
    return this.queue.create(v, s, body, file);
  }

  @Delete('queue/:id')
  @Requires('rankings.run')
  async removeRun(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
  ) {
    await this.queue.remove(v, s, id);
    return present(AckDto, { ok: true });
  }

  /** Client management tab (PRD 6.4): the team's clients and their ranking settings. */
  @Get('manage')
  @Requires('rankings.read')
  manage(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[]) {
    return this.clients.list(v, s);
  }

  /** Set report type for the ticked clients; Pause and Activate. */
  @Post('manage/bulk')
  @HttpCode(200)
  @Requires('rankings.manage')
  async bulkClients(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Body(new ZodPipe(BulkRankingClientsInput)) body: BulkInput,
  ) {
    await this.clients.updateMany(v, s, body);
    return present(AckDto, { ok: true });
  }

  @Put('manage/:clientId')
  @Requires('rankings.manage')
  updateClient(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('clientId') clientId: string,
    @Body(new ZodPipe(UpdateRankingClientInput)) body: UpdateClientInput,
  ) {
    return this.clients.update(v, s, clientId, body);
  }

  /** Upload previous ranking (PRD 6.4): an old report Excel; runs compare with its newest date. */
  @Post('manage/:clientId/baseline')
  @Requires('rankings.manage')
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  uploadBaseline(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('clientId') clientId: string,
    @Body(new ZodPipe(UploadRankingBaselineInput)) body: UploadBaseline,
    @UploadedFile() file: IncomingFile | undefined,
  ) {
    return this.clients.uploadBaseline(v, s, clientId, body.department, file);
  }

  @Delete('manage/:clientId/baseline/:baselineId')
  @Requires('rankings.manage')
  async removeBaseline(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('clientId') clientId: string,
    @Param('baselineId') baselineId: string,
  ) {
    await this.clients.removeBaseline(v, s, clientId, baselineId);
    return present(AckDto, { ok: true });
  }

  @Get(':clientId')
  @Requires('rankings.read')
  detail(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('clientId') clientId: string,
    @Query(new ZodPipe(ListRankingsQuery)) q: ListQuery,
  ) {
    return this.rankings.detail(v, s, clientId, q.department);
  }
}
