import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { present, type Scope } from '@opshub/policy';
import {
  CreatePodBookingInput,
  CreatePodSpaceInput,
  PodDayQuery,
  PodFreeQuery,
  UpdatePodBookingInput,
  UpdatePodSpaceInput,
  type CreatePodBookingInput as CreateBooking,
  type CreatePodSpaceInput as CreateSpace,
  type PodDayQuery as DayQuery,
  type PodFreeQuery as FreeQuery,
  type UpdatePodBookingInput as UpdateBooking,
  type UpdatePodSpaceInput as UpdateSpace,
} from '@opshub/shared';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { AckDto } from '../policy/dtos';
import { PodsService } from './pods.service';

/** Pods (PRD 9): office spaces and their bookings. */
@Controller('pods')
export class PodsController {
  constructor(private readonly pods: PodsService) {}

  @Get('spaces')
  @Requires('pods.read')
  spaces() {
    return this.pods.spaces();
  }

  @Post('spaces')
  @Requires('pods.manage')
  createSpace(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(CreatePodSpaceInput)) body: CreateSpace) {
    return this.pods.createSpace(v, body);
  }

  @Patch('spaces/:id')
  @Requires('pods.manage')
  updateSpace(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(UpdatePodSpaceInput)) body: UpdateSpace) {
    return this.pods.updateSpace(v, id, body);
  }

  @Get('day')
  @Requires('pods.read')
  day(@CurrentViewer() v: AuthedViewer, @Query(new ZodPipe(PodDayQuery)) q: DayQuery) {
    return this.pods.day(v, q.date);
  }

  @Get('now')
  @Requires('pods.read')
  now(@CurrentViewer() v: AuthedViewer) {
    return this.pods.now(v);
  }

  /** "Tell me when it is free": one alert to the viewer once this busy space is free. */
  @Post('spaces/:id/watch')
  @Requires('pods.read')
  async watch(@CurrentViewer() v: AuthedViewer, @Param('id') id: string) {
    await this.pods.watch(v, id);
    return present(AckDto, { ok: true });
  }

  @Delete('spaces/:id/watch')
  @Requires('pods.read')
  async unwatch(@CurrentViewer() v: AuthedViewer, @Param('id') id: string) {
    await this.pods.unwatch(v, id);
    return present(AckDto, { ok: true });
  }

  @Get('free')
  @Requires('pods.read')
  free(@Query(new ZodPipe(PodFreeQuery)) q: FreeQuery) {
    return this.pods.free(q);
  }

  @Post('bookings')
  @Requires('pods.book')
  book(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(CreatePodBookingInput)) body: CreateBooking) {
    return this.pods.book(v, body);
  }

  @Patch('bookings/:id')
  @Requires('pods.book')
  update(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(UpdatePodBookingInput)) body: UpdateBooking) {
    return this.pods.update(v, s, id, body);
  }

  @Delete('bookings/:id')
  @Requires('pods.book')
  async cancel(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    await this.pods.cancel(v, s, id);
    return present(AckDto, { ok: true });
  }
}
