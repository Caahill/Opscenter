// Reminders route (PRD 1.5 reminders). Your own tasks, log and plan only, so every role may call it.
import { Controller, Get } from '@nestjs/common';
import { CurrentViewer, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { NudgeService } from './nudge.service';

@Controller()
export class NudgeController {
  constructor(private readonly nudges: NudgeService) {}

  @Get('me/nudges')
  @Requires('worklog.write')
  mine(@CurrentViewer() v: AuthedViewer) {
    return this.nudges.mine(v);
  }
}
