// Daily Log and MIS routes (PRD 1.5 daily log).
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { present, type Scope } from '@opshub/policy';
import {
  MisRangeQuery,
  MisRemindInput,
  UpdateWorkLogInput,
  WorkLogInput,
  type MisRangeQuery as MisRange,
  type MisRemindInput as MisRemind,
  type UpdateWorkLogInput as UpdateWorkLog,
  type WorkLogInput as WorkLogBody,
} from '@opshub/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { AckDto } from '../policy/dtos';
import { WorkLogService } from './worklog.service';

const MarkLeaveInput = z.object({ date: z.string().date(), half: z.boolean().default(false) });
const Day = z.string().date();

export function sendXlsx(res: Response, file: { bytes: Uint8Array; name: string }) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  // Plain ASCII fallback for old clients; the UTF-8 name keeps names like "Rāhul" intact.
  const ascii = file.name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  res.setHeader('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.name)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.end(Buffer.from(file.bytes));
}

@Controller()
export class WorkLogController {
  constructor(private readonly log: WorkLogService) {}

  @Get('me/mis/options')
  @Requires('worklog.write')
  options(@CurrentViewer() v: AuthedViewer) {
    return this.log.options(v);
  }

  @Get('me/worklog')
  @Requires('worklog.write')
  mine(@CurrentViewer() v: AuthedViewer, @Query(new ZodPipe(MisRangeQuery)) q: MisRange) {
    return this.log.mine(v, q.from, q.to);
  }

  @Get('me/mis/days')
  @Requires('worklog.write')
  days(@CurrentViewer() v: AuthedViewer, @Query(new ZodPipe(MisRangeQuery)) q: MisRange) {
    return this.log.days(v, q.from, q.to);
  }

  @Get('me/mis/export')
  @Requires('worklog.write')
  async exportMine(@CurrentViewer() v: AuthedViewer, @Query(new ZodPipe(MisRangeQuery)) q: MisRange, @Res() res: Response) {
    sendXlsx(res, await this.log.exportMine(v, q.from, q.to));
  }

  @Post('worklog')
  @Requires('worklog.write')
  create(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(WorkLogInput)) body: WorkLogBody) {
    return this.log.create(v, body);
  }

  @Patch('worklog/:id')
  @Requires('worklog.write')
  update(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(UpdateWorkLogInput)) body: UpdateWorkLog) {
    return this.log.update(v, id, body);
  }

  @Delete('worklog/:id')
  @Requires('worklog.write')
  async remove(@CurrentViewer() v: AuthedViewer, @Param('id') id: string) {
    await this.log.remove(v, id);
    return present(AckDto, { ok: true });
  }

  @Post('me/mis/leave')
  @Requires('worklog.write')
  markLeave(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(MarkLeaveInput)) body: z.infer<typeof MarkLeaveInput>) {
    return this.log.markLeave(v, body.date, body.half);
  }

  @Delete('me/mis/leave/:date')
  @Requires('worklog.write')
  unmarkLeave(@CurrentViewer() v: AuthedViewer, @Param('date', new ZodPipe(Day)) date: string) {
    return this.log.unmarkLeave(v, date);
  }

  @Get('mis/team')
  @Requires('mis.read')
  team(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(MisRangeQuery)) q: MisRange) {
    return this.log.team(v, s, q);
  }

  /** "Remind": an alert to each person whose Daily Log is not complete that day. */
  @Post('mis/remind')
  @Requires('mis.read')
  remind(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Body(new ZodPipe(MisRemindInput)) body: MisRemind) {
    return this.log.remind(v, s, body);
  }

  @Get('mis/export')
  @Requires('mis.read')
  async exportTeam(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(MisRangeQuery)) q: MisRange, @Res() res: Response) {
    sendXlsx(res, await this.log.exportTeam(v, s, q));
  }
}
