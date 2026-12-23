import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import * as S from '@opshub/shared';
import type { Response } from 'express';
import { CurrentViewer, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { uploadLimits } from '../projects/projects.controller';
import type { IncomingFile } from '../projects/projects.service';
import { RecruitMisService } from './recruit-mis.service';
import { RecruitService } from './recruit.service';

const importInput = (body: unknown): S.RecruitImportInput => {
  const payload = (body as { payload?: unknown } | null)?.payload;
  let parsed: unknown = {};
  try {
    if (typeof payload === 'string') parsed = JSON.parse(payload);
  } catch {
    parsed = null;
  }
  return new ZodPipe(S.RecruitImportInput).transform(parsed);
};

/** HR Recruitment (PRD 8): HR and Admin only. */
@Controller('recruit')
export class RecruitController {
  constructor(
    private readonly recruit: RecruitService,
    private readonly reports: RecruitMisService,
  ) {}

  @Get('settings')
  @Requires('recruit.read')
  settings() {
    return this.recruit.settings();
  }

  @Post('sources')
  @Requires('recruit.manage')
  createSource(@Body(new ZodPipe(S.RecruitSourceInput)) body: S.RecruitSourceInput) {
    return this.recruit.createSource(body);
  }

  @Patch('sources/:id')
  @Requires('recruit.manage')
  updateSource(@Param('id') id: string, @Body(new ZodPipe(S.UpdateRecruitSourceInput)) body: S.UpdateRecruitSourceInput) {
    return this.recruit.updateSource(id, body);
  }

  @Post('departments')
  @Requires('recruit.manage')
  createDepartment(@Body(new ZodPipe(S.RecruitDepartmentInput)) body: S.RecruitDepartmentInput) {
    return this.recruit.createDepartment(body);
  }

  @Patch('departments/:id')
  @Requires('recruit.manage')
  updateDepartment(@Param('id') id: string, @Body(new ZodPipe(S.UpdateRecruitDepartmentInput)) body: S.UpdateRecruitDepartmentInput) {
    return this.recruit.updateDepartment(id, body);
  }

  @Post('openings')
  @Requires('recruit.manage')
  createOpening(@Body(new ZodPipe(S.RecruitOpeningInput)) body: S.RecruitOpeningInput) {
    return this.recruit.createOpening(body);
  }

  @Patch('openings/:id')
  @Requires('recruit.manage')
  updateOpening(@Param('id') id: string, @Body(new ZodPipe(S.UpdateRecruitOpeningInput)) body: S.UpdateRecruitOpeningInput) {
    return this.recruit.updateOpening(id, body);
  }

  @Get('applications')
  @Requires('recruit.read')
  list(@Query(new ZodPipe(S.ListCandidatesQuery)) q: S.ListCandidatesQuery) {
    return this.recruit.list(q);
  }

  @Get('duplicates')
  @Requires('recruit.read')
  duplicates() {
    return this.recruit.possibleDuplicates();
  }

  @Post('candidates')
  @Requires('recruit.manage')
  add(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(S.AddCandidateInput)) body: S.AddCandidateInput) {
    return this.recruit.addCandidate(v, body);
  }

  @Get('candidates/:id')
  @Requires('recruit.read')
  detail(@Param('id') id: string) {
    return this.recruit.detail(id);
  }

  @Patch('candidates/:id')
  @Requires('recruit.manage')
  update(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(S.UpdateCandidateInput)) body: S.UpdateCandidateInput) {
    return this.recruit.updateCandidate(v, id, body);
  }

  @Post('candidates/:id/applications')
  @Requires('recruit.manage')
  addApplication(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(S.AddApplicationInput)) body: S.AddApplicationInput) {
    return this.recruit.addApplication(v, id, body);
  }

  @Post('candidates/:id/files')
  @Requires('recruit.manage')
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  addFile(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @UploadedFile() file: IncomingFile | undefined) {
    return this.recruit.addFile(v, id, file);
  }

  @Get('files/:id')
  @Requires('recruit.read')
  async file(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Res() res: Response) {
    const { name, download: d } = await this.recruit.file(v, id);
    if (d.kind === 'redirect') return res.redirect(d.url);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Length', String(d.size));
    d.stream.pipe(res);
  }

  @Patch('applications/:id')
  @Requires('recruit.manage')
  updateApplication(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(S.UpdateApplicationInput)) body: S.UpdateApplicationInput) {
    return this.recruit.updateApplication(v, id, body);
  }

  @Post('applications/:id/stage')
  @Requires('recruit.manage')
  @HttpCode(200)
  setStage(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(S.SetStageInput)) body: S.SetStageInput) {
    return this.recruit.setStage(v, id, body);
  }

  @Post('applications/:id/calls')
  @Requires('recruit.manage')
  logCall(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(S.LogCallInput)) body: S.LogCallInput) {
    return this.recruit.logCall(v, id, body);
  }

  @Post('applications/:id/interviews')
  @Requires('recruit.manage')
  schedule(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(S.ScheduleInterviewInput)) body: S.ScheduleInterviewInput) {
    return this.recruit.schedule(v, id, body);
  }

  @Get('interviews')
  @Requires('recruit.read')
  interviews(@Query(new ZodPipe(S.ListInterviewsQuery)) q: S.ListInterviewsQuery) {
    return this.recruit.interviews(q);
  }

  @Patch('interviews/:id')
  @Requires('recruit.manage')
  updateInterview(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(S.UpdateInterviewInput)) body: S.UpdateInterviewInput) {
    return this.recruit.updateInterview(v, id, body);
  }

  @Get('reminders')
  @Requires('recruit.read')
  reminders() {
    return this.recruit.reminders();
  }

  /** Mark one done, or move it to a later day. */
  @Post('reminders')
  @Requires('recruit.manage')
  @HttpCode(200)
  actOnReminder(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(S.ReminderActionInput)) body: S.ReminderActionInput) {
    return this.recruit.actOnReminder(v, body);
  }

  @Post('intakes')
  @Requires('recruit.manage')
  @HttpCode(200)
  addIntake(@Body(new ZodPipe(S.RecruitIntakeInput)) body: S.RecruitIntakeInput) {
    return this.recruit.addIntake(body);
  }

  /** What a file would add. Saves nothing. */
  @Post('import/preview')
  @Requires('recruit.manage')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  preview(@CurrentViewer() v: AuthedViewer, @Body() body: unknown, @UploadedFile() file: IncomingFile | undefined) {
    return this.recruit.import(v, file, importInput(body), false);
  }

  @Post('import')
  @Requires('recruit.manage')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  import(@CurrentViewer() v: AuthedViewer, @Body() body: unknown, @UploadedFile() file: IncomingFile | undefined) {
    return this.recruit.import(v, file, importInput(body), true);
  }

  @Get('mis')
  @Requires('recruit.read')
  mis(@Query(new ZodPipe(S.RecruitMisQuery)) q: S.RecruitMisQuery) {
    return this.reports.mis(q);
  }

  @Get('mis/export')
  @Requires('recruit.read')
  async export(@CurrentViewer() v: AuthedViewer, @Query(new ZodPipe(S.RecruitMisQuery)) q: S.RecruitMisQuery, @Res() res: Response) {
    const xlsx = await this.reports.export(v, q);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="recruitment-mis.xlsx"');
    res.setHeader('Cache-Control', 'private, no-store');
    res.end(Buffer.from(xlsx));
  }
}
