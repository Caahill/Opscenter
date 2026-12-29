import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import type { Scope } from '@opshub/policy';
import {
  CreateAddOnInput,
  DeclineAddOnInput,
  ListAddOnsQuery,
  type DeclineAddOnInput as DeclineAddOn,
  type ListAddOnsQuery as ListAddOns,
} from '@opshub/shared';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { AddOnsService } from './add-ons.service';

/** Add-on requests (PRD 4.7). */
@Controller()
export class AddOnsController {
  constructor(private readonly addOns: AddOnsService) {}

  @Get('projects/:id/add-ons')
  @Requires('addon.request')
  forProject(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.addOns.forProject(v, s, id);
  }

  @Post('projects/:id/add-ons')
  @Requires('addon.request')
  // The body is checked after the project scope, so someone outside it gets 404 and learns nothing.
  create(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body() body: unknown) {
    return this.addOns.create(v, s, id, (input) => new ZodPipe(CreateAddOnInput).transform(input), body);
  }

  @Get('add-ons')
  @Requires('addon.handle')
  list(@GrantedScopes() s: Scope[], @Query(new ZodPipe(ListAddOnsQuery)) q: ListAddOns) {
    return this.addOns.list(s, q);
  }

  @Get('add-ons/:id')
  @Requires('addon.handle')
  detail(@GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.addOns.detail(s, id);
  }

  @Post('add-ons/:id/decline')
  @Requires('addon.handle')
  @HttpCode(200)
  decline(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(DeclineAddOnInput)) body: DeclineAddOn) {
    return this.addOns.decline(v, s, id, body.note);
  }
}
