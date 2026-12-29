import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import type { Scope } from '@opshub/policy';
import {
  IncentiveRateParam,
  ListIncentivesQuery,
  PayOutIncentivesInput,
  SetIncentiveInput,
  SetIncentiveRateInput,
  type Department,
  type ListIncentivesQuery as ListIncentives,
  type PayOutIncentivesInput as PayOutIncentives,
  type SetIncentiveInput as SetIncentive,
  type SetIncentiveRateInput as SetIncentiveRate,
} from '@opshub/shared';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { IncentivesService } from './incentives.service';

/** Sales incentives (PRD 4.10). */
@Controller()
export class IncentivesController {
  constructor(private readonly incentives: IncentivesService) {}

  @Get('incentive-rates')
  @Requires('incentive.manage', 'ALL')
  rates() {
    return this.incentives.rates();
  }

  @Put('incentive-rates/:department')
  @Requires('incentive.manage', 'ALL')
  setRate(@CurrentViewer() v: AuthedViewer, @Param('department', new ZodPipe(IncentiveRateParam)) department: Department, @Body(new ZodPipe(SetIncentiveRateInput)) body: SetIncentiveRate) {
    return this.incentives.setRate(v, department, body);
  }

  /** Admin and Accounts: everyone's. The sales team: their own. */
  @Get('incentives')
  @Requires('incentive.read')
  list(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(ListIncentivesQuery)) q: ListIncentives) {
    return this.incentives.list(v, s, q);
  }

  @Post('incentives/pay-out')
  @Requires('incentive.pay')
  @HttpCode(200)
  payOut(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Body(new ZodPipe(PayOutIncentivesInput)) body: PayOutIncentives) {
    return this.incentives.payOut(v, s, body);
  }

  /** Who earns the incentive on one invoice request, and the %. */
  @Put('billing-requests/:id/incentive')
  @Requires('incentive.manage', 'ALL')
  setForRequest(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(SetIncentiveInput)) body: SetIncentive) {
    return this.incentives.setForRequest(v, id, body);
  }
}
