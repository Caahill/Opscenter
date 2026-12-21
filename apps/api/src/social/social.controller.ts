// Social Media Tracker routes (PRD 1.5): Admin, PMs on their own clients, the Social Media team, and
// people Admin gave social.tracker to (Admin > Users > Extra access).
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { present, type Scope } from '@opshub/policy';
import {
  CreateSocialPostInput,
  SocialMonthQuery,
  SocialMoveInput,
  SocialReportInput,
  UpdateSocialPostInput,
  SocialReminderInput,
  type SocialReminderInput as ReminderInput,
  type CreateSocialPostInput as CreateInput,
  type SocialMonthQuery as MonthQuery,
  type SocialMoveInput as MoveInput,
  type SocialReportInput as ReportInput,
  type UpdateSocialPostInput as UpdateInput,
} from '@opshub/shared';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { AckDto } from '../policy/dtos';
import { monthOf, SocialService } from './social.service';

@Controller('social')
export class SocialController {
  constructor(private readonly social: SocialService) {}

  @Get()
  @Requires('social.tracker')
  month(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(SocialMonthQuery)) q: MonthQuery) {
    return this.social.month(v, s, q.month ?? monthOf());
  }

  @Post()
  @Requires('social.tracker')
  create(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Body(new ZodPipe(CreateSocialPostInput)) body: CreateInput) {
    return this.social.create(v, s, body);
  }

  /** My Social Media reminder: the hour (IST, or off) and how many days before due. */
  @Get('reminder')
  @Requires('social.tracker')
  reminder(@CurrentViewer() v: AuthedViewer) {
    return this.social.reminder(v);
  }

  @Put('reminder')
  @Requires('social.tracker')
  saveReminder(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(SocialReminderInput)) body: ReminderInput) {
    return this.social.saveReminder(v, body);
  }

  @Post('report')
  @HttpCode(200)
  @Requires('social.tracker')
  report(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Body(new ZodPipe(SocialReportInput)) body: ReportInput) {
    return this.social.report(v, s, body.clientId, body.month, body.sent);
  }

  @Patch(':id')
  @Requires('social.tracker')
  update(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(UpdateSocialPostInput)) body: UpdateInput) {
    return this.social.update(v, s, id, body);
  }

  @Post(':id/move')
  @HttpCode(200)
  @Requires('social.tracker')
  move(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(SocialMoveInput)) body: MoveInput) {
    return this.social.move(v, s, id, body.to, body.note);
  }

  @Delete(':id')
  @Requires('social.tracker')
  async remove(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    await this.social.remove(v, s, id);
    return present(AckDto, { ok: true });
  }
}
