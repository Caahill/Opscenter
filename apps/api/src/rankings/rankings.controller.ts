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

  @Get(':clientId')
  @Requires('rankings.read')
  detail(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('clientId') clientId: string, @Query(new ZodPipe(ListRankingsQuery)) q: ListQuery) {
    return this.rankings.detail(v, s, clientId, q.department);
  }
}
