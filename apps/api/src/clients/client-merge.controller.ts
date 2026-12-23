// Admin > Duplicates: suggestions, a preview that saves nothing, and the merge itself.
import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { MergeClientsInput, type MergeClientsInput as MergeClients } from '@opshub/shared';
import { CurrentViewer, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { ClientMergeService } from './client-merge.service';

@Controller('admin/client-duplicates')
export class ClientMergeController {
  constructor(private readonly merges: ClientMergeService) {}

  @Get()
  @Requires('client.merge')
  duplicates() {
    return this.merges.duplicates();
  }

  @Post('preview')
  @HttpCode(200)
  @Requires('client.merge')
  preview(@Body(new ZodPipe(MergeClientsInput)) body: MergeClients) {
    return this.merges.preview(body);
  }

  @Post('merge')
  @HttpCode(200)
  @Requires('client.merge')
  merge(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(MergeClientsInput)) body: MergeClients) {
    return this.merges.merge(v, body);
  }
}
