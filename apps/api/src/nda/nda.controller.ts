import { Body, Controller, Get, HttpCode, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Scope } from '@opshub/policy';
import {
  CreateNdaInput,
  ListNdasQuery,
  NdaChangesInput,
  type CreateNdaInput as CreateNda,
  type ListNdasQuery as ListNdas,
  type NdaChangesInput as NdaChanges,
} from '@opshub/shared';
import type { Response } from 'express';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { uploadLimits } from '../projects/projects.controller';
import type { IncomingFile } from '../projects/projects.service';
import { NdaService } from './nda.service';

@Controller()
export class NdaController {
  constructor(private readonly ndas: NdaService) {}

  /** Admin and PMs (their own clients) see theirs; NDA makers see all. */
  @Get('ndas')
  @Requires('nda.read')
  list(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(ListNdasQuery)) q: ListNdas) {
    return this.ndas.list(v, s, q);
  }

  @Get('ndas/:id')
  @Requires('nda.read')
  detail(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.ndas.detail(v, s, id);
  }

  /** The client's PM or Admin asks for an NDA for one of the client's contacts. */
  @Post('clients/:id/ndas')
  @Requires('nda.request')
  create(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(CreateNdaInput)) body: CreateNda) {
    return this.ndas.create(v, s, id, body);
  }

  /** The NDA maker uploads the PDF (multipart `file`). */
  @Post('ndas/:id/file')
  @Requires('nda.make')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  upload(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @UploadedFile() file: IncomingFile | undefined) {
    return this.ndas.upload(v, s, id, file);
  }

  @Get('ndas/:id/file')
  @Requires('nda.read')
  async file(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Res() res: Response) {
    const d = await this.ndas.file(v, s, id);
    if (d.kind === 'redirect') return res.redirect(d.url);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(d.size));
    res.setHeader('Cache-Control', 'private, no-store');
    d.stream.pipe(res);
  }

  /** Whoever asked (or Admin) approves; it is emailed to the client contact. */
  @Post('ndas/:id/approve')
  @Requires('nda.read')
  @HttpCode(200)
  approve(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.ndas.approve(v, s, id);
  }

  @Post('ndas/:id/changes')
  @Requires('nda.read')
  @HttpCode(200)
  changes(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(NdaChangesInput)) body: NdaChanges) {
    return this.ndas.changes(v, s, id, body.note);
  }

  @Post('ndas/:id/cancel')
  @Requires('nda.read')
  @HttpCode(200)
  cancel(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.ndas.cancel(v, s, id);
  }
}
