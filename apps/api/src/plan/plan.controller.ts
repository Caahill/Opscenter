// Weekly Plan routes (PRD 1.5 weekly plan). Everyone plans their own week (worklog.write);
// Team Leaders see their team's plans and Admin everyone's (mis.read, same people as Team MIS).
import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { present, type Scope } from '@opshub/policy';
import {
  PlanHandoffInput,
  PlanItemInput,
  PlanWeekQuery,
  UpdatePlanItemInput,
  type PlanHandoffInput as Handoff,
  type PlanItemInput as AddItem,
  type PlanWeekQuery as WeekQuery,
  type UpdatePlanItemInput as UpdateItem,
} from '@opshub/shared';
import { z } from 'zod';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { AckDto } from '../policy/dtos';
import { PlanService } from './plan.service';

const CarryInput = z.object({ weekOf: z.string().date() });

@Controller()
export class PlanController {
  constructor(private readonly plan: PlanService) {}

  @Get('me/plan')
  @Requires('worklog.write')
  mine(@CurrentViewer() v: AuthedViewer, @Query(new ZodPipe(PlanWeekQuery)) q: WeekQuery) {
    return this.plan.mine(v, q.week);
  }

  @Post('me/plan/carry-over')
  @Requires('worklog.write')
  carryOver(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(CarryInput)) body: z.infer<typeof CarryInput>) {
    return this.plan.carryOver(v, body.weekOf);
  }

  @Post('plan-items')
  @Requires('worklog.write')
  add(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(PlanItemInput)) body: AddItem) {
    return this.plan.add(v, body);
  }

  @Patch('plan-items/:id')
  @Requires('worklog.write')
  update(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(UpdatePlanItemInput)) body: UpdateItem) {
    return this.plan.update(v, id, body);
  }

  @Delete('plan-items/:id')
  @Requires('worklog.write')
  async remove(@CurrentViewer() v: AuthedViewer, @Param('id') id: string) {
    await this.plan.remove(v, id);
    return present(AckDto, { ok: true });
  }

  /** Loop "Assign to Web": the next step of a finished priority, to a team queue or a person. */
  @Post('plan-items/:id/handoff')
  @Requires('task.assign')
  handoff(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(PlanHandoffInput)) body: Handoff) {
    return this.plan.handoff(v, id, body);
  }

  @Get('plans')
  @Requires('mis.read')
  team(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(PlanWeekQuery)) q: WeekQuery) {
    return this.plan.team(v, s, q.week, q.teamId);
  }
}
