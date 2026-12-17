// Content Tracker routes (PRD 1.5): Admin, the SEO and Advanced SEO teams, and people Admin gave
// content.tracker to (Admin > Users > Extra access).
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import {
  ContentMonthQuery,
  ContentStepInput,
  CopyContentMonthInput,
  CreateContentInput,
  UpdateContentInput,
  type ContentMonthQuery as MonthQuery,
  type ContentStepInput as StepInput,
  type CopyContentMonthInput as CopyInput,
  type CreateContentInput as CreateInput,
  type UpdateContentInput as UpdateInput,
} from '@opshub/shared';
import { CurrentViewer, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { AckDto } from '../policy/dtos';
import { present } from '@opshub/policy';
import { sendXlsx } from '../worklog/worklog.controller';
import { contentWorkbook, ContentService, monthOf } from './content.service';

@Controller('content')
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Get()
  @Requires('content.tracker')
  month(@Query(new ZodPipe(ContentMonthQuery)) q: MonthQuery) {
    return this.content.month(q.month ?? monthOf());
  }

  @Get('export')
  @Requires('content.tracker')
  async export(@CurrentViewer() v: AuthedViewer, @Query(new ZodPipe(ContentMonthQuery)) q: MonthQuery, @Res() res: Response) {
    const month = q.month ?? monthOf();
    sendXlsx(res, contentWorkbook(month, await this.content.exportRows(v, month)));
  }

  @Post()
  @Requires('content.tracker')
  create(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(CreateContentInput)) body: CreateInput) {
    return this.content.create(v, body);
  }

  @Post('copy-month')
  @Requires('content.tracker')
  copy(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(CopyContentMonthInput)) body: CopyInput) {
    return this.content.copyMonth(v, body);
  }

  @Patch(':id')
  @Requires('content.tracker')
  update(@Param('id') id: string, @Body(new ZodPipe(UpdateContentInput)) body: UpdateInput) {
    return this.content.update(id, body);
  }

  @Post(':id/step')
  @HttpCode(200)
  @Requires('content.tracker')
  step(@Param('id') id: string, @Body(new ZodPipe(ContentStepInput)) body: StepInput) {
    return this.content.step(id, body.step, body.on);
  }

  @Post(':id/plus')
  @HttpCode(200)
  @Requires('content.tracker')
  plus(@Param('id') id: string) {
    return this.content.plusOne(id);
  }

  @Delete(':id')
  @Requires('content.tracker')
  async remove(@Param('id') id: string) {
    await this.content.remove(id);
    return present(AckDto, { ok: true });
  }
}
