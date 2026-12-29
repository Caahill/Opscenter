import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { UpdateSalesPersonInput, type UpdateSalesPersonInput as UpdateSalesPerson } from '@opshub/shared';
import { CurrentViewer, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { SalesTeamService } from './sales-team.service';

/** Sales levels (PRD 4.8), Admin only. */
@Controller('sales-team')
export class SalesTeamController {
  constructor(private readonly sales: SalesTeamService) {}

  @Get()
  @Requires('user.manage', 'ALL')
  list() {
    return this.sales.list();
  }

  @Patch(':id')
  @Requires('user.manage', 'ALL')
  update(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(UpdateSalesPersonInput)) body: UpdateSalesPerson) {
    return this.sales.update(v, id, body);
  }
}
