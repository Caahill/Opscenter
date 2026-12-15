// Ranking dashboard routes (PRD 6.4): Admin, PMs and the SEO and Advanced SEO teams (rankings.read).
import { Controller, Get, Param, Query } from '@nestjs/common';
import type { Scope } from '@opshub/policy';
import { ListRankingsQuery, type ListRankingsQuery as ListQuery } from '@opshub/shared';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { RankingsService } from './rankings.service';

@Controller('rankings')
export class RankingsController {
  constructor(private readonly rankings: RankingsService) {}

  @Get()
  @Requires('rankings.read')
  list(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(ListRankingsQuery)) q: ListQuery) {
    return this.rankings.list(v, s, q);
  }

  /** Overview tab (SERP Console parity). Declared before :clientId so the paths do not collide. */
  @Get('overview')
  @Requires('rankings.read')
  overview(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(ListRankingsQuery)) q: ListQuery) {
    return this.rankings.overview(v, s, q);
  }

  @Get('runs')
  @Requires('rankings.read')
  runs(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(ListRankingsQuery)) q: ListQuery) {
    return this.rankings.runs(v, s, q);
  }

  @Get('runs/:checkId')
  @Requires('rankings.read')
  runDetail(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('checkId') checkId: string) {
    return this.rankings.runDetail(v, s, checkId);
  }

  @Get(':clientId')
  @Requires('rankings.read')
  detail(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('clientId') clientId: string, @Query(new ZodPipe(ListRankingsQuery)) q: ListQuery) {
    return this.rankings.detail(v, s, clientId, q.department);
  }
}
