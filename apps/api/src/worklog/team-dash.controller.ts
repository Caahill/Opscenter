// Team dashboard routes (PRD 1.5 team dashboard). Same people as Team MIS (mis.read): a Team Leader's
// own team, or everyone for Admin.
import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Scope } from '@opshub/policy';
import { TeamDashQuery, type TeamDashQuery as DashQuery } from '@opshub/shared';
import type { Response } from 'express';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { TeamDashService } from './team-dash.service';
import { sendXlsx } from './worklog.controller';

@Controller('team-dashboard')
export class TeamDashController {
  constructor(private readonly dash: TeamDashService) {}

  @Get()
  @Requires('mis.read')
  get(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(TeamDashQuery)) q: DashQuery) {
    return this.dash.dashboard(v, s, q);
  }

  /** "Download week": the same data as the Weekly report, as an Excel file. */
  @Get('export')
  @Requires('mis.read')
  async export(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(TeamDashQuery)) q: DashQuery, @Res() res: Response) {
    sendXlsx(res, await this.dash.export(v, s, q));
  }
}
