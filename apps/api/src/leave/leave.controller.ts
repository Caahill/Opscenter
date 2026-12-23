import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { present, type Scope } from '@opshub/policy';
import {
  CreateHolidayInput,
  CreateLeaveInput,
  ListHolidaysQuery,
  ListLeaveQuery,
  RejectLeaveInput,
  RequestLeaveInput,
  UpdateLeaveInput,
  type CreateHolidayInput as CreateHoliday,
  type CreateLeaveInput as CreateLeave,
  type ListHolidaysQuery as ListHolidays,
  type ListLeaveQuery as ListLeave,
  type RejectLeaveInput as RejectLeave,
  type RequestLeaveInput as RequestLeave,
  type UpdateLeaveInput as UpdateLeave,
} from '@opshub/shared';
import { Authenticated, CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { AckDto } from '../policy/dtos';
import { LeaveService } from './leave.service';

@Controller()
export class LeaveController {
  constructor(private readonly leave: LeaveService) {}

  /** Everyone: who in their team (or wider leave scope) is away today. Names only. */
  @Get('leave/out-today')
  @Authenticated()
  outToday(@CurrentViewer() v: AuthedViewer) {
    return this.leave.outToday(v);
  }

  @Get('leave')
  @Requires('leave.read')
  list(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(ListLeaveQuery)) q: ListLeave) {
    return this.leave.list(v, s, q);
  }

  @Post('leave')
  @Requires('leave.manage')
  create(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(CreateLeaveInput)) body: CreateLeave) {
    return this.leave.create(v, body);
  }

  /** Your own leave request (22 Dec 2026): to your Team Leader first, or straight to HR. */
  @Post('leave/requests')
  @Requires('leave.request')
  request(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(RequestLeaveInput)) body: RequestLeave) {
    return this.leave.request(v, body);
  }

  @Post('leave/:id/approve')
  @HttpCode(200)
  @Requires('leave.approve')
  approve(@CurrentViewer() v: AuthedViewer, @Param('id') id: string) {
    return this.leave.approve(v, id);
  }

  @Post('leave/:id/reject')
  @HttpCode(200)
  @Requires('leave.approve')
  reject(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(RejectLeaveInput)) body: RejectLeave) {
    return this.leave.reject(v, id, body);
  }

  @Post('leave/:id/cancel')
  @HttpCode(200)
  @Requires('leave.request')
  async cancel(@CurrentViewer() v: AuthedViewer, @Param('id') id: string) {
    await this.leave.cancel(v, id);
    return present(AckDto, { ok: true });
  }

  @Patch('leave/:id')
  @Requires('leave.manage')
  update(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(UpdateLeaveInput)) body: UpdateLeave) {
    return this.leave.update(v, s, id, body);
  }

  @Delete('leave/:id')
  @Requires('leave.manage')
  async remove(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    await this.leave.remove(v, s, id);
    return present(AckDto, { ok: true });
  }

  /** The leave impact alert's page: affected tasks and who could take them (PRD 3.2). */
  @Get('leave/:id/impact')
  @Requires('leave.read')
  impact(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.leave.impact(v, s, id);
  }

  /** Office holidays are company information, not personal data. */
  @Get('holidays')
  @Authenticated()
  holidays(@Query(new ZodPipe(ListHolidaysQuery)) q: ListHolidays) {
    return this.leave.holidays(q);
  }

  @Post('holidays')
  @Requires('holiday.manage')
  addHoliday(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(CreateHolidayInput)) body: CreateHoliday) {
    return this.leave.addHoliday(v, body);
  }

  @Delete('holidays/:id')
  @Requires('holiday.manage')
  async removeHoliday(@CurrentViewer() v: AuthedViewer, @Param('id') id: string) {
    await this.leave.removeHoliday(v, id);
    return present(AckDto, { ok: true });
  }
}
