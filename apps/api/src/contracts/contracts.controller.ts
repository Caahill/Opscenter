import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Scope } from '@opshub/policy';
import {
  CancelContractInput,
  ListContractsQuery,
  SignContractInput,
  SignLinkInput,
  SignedContractInput,
  UpdateContractInput,
  type CancelContractInput as CancelContract,
  type ListContractsQuery as ListContracts,
  type SignContractInput as SignContract,
  type SignLinkInput as SignLink,
  type SignedContractInput as SignedContract,
  type UpdateContractInput as UpdateContract,
} from '@opshub/shared';
import type { Response } from 'express';
import { CurrentViewer, GrantedScopes, Public, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { uploadLimits } from '../projects/projects.controller';
import type { IncomingFile } from '../projects/projects.service';
import { ContractsService } from './contracts.service';

function sendPdf(res: Response, d: { buffer: Buffer; fileName: string }, inline: string | undefined) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', String(d.buffer.length));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', `${inline === '1' ? 'inline' : 'attachment'}; filename="${d.fileName.replace(/"/g, '')}"`);
  res.end(d.buffer);
}

/** Contracts (PRD 4.9): same access as the quotation they come from. */
@Controller('contracts')
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get()
  @Requires('quote.read')
  list(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(ListContractsQuery)) q: ListContracts) {
    return this.contracts.list(v, s, q);
  }

  @Get(':id')
  @Requires('quote.read')
  detail(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.contracts.detail(v, s, id);
  }

  /** Drafts: who it goes to, start date, months and terms. */
  @Patch(':id')
  @Requires('quote.create')
  update(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(UpdateContractInput)) body: UpdateContract) {
    return this.contracts.update(v, s, id, body);
  }

  /** The PDF; `?inline=1` opens it in the browser. Admin, the client's PM or whoever made the quotation. */
  @Get(':id/pdf')
  @Requires('quote.read')
  async pdf(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Query('inline') inline: string | undefined, @Res() res: Response) {
    sendPdf(res, await this.contracts.pdf(v, s, id), inline);
  }

  /** The signed PDF the client sent back. */
  @Get(':id/signed')
  @Requires('quote.read')
  async signedPdf(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Query('inline') inline: string | undefined, @Res() res: Response) {
    sendPdf(res, await this.contracts.signedPdf(v, s, id), inline);
  }

  /** Emails the PDF to the contract's contact from the shared mailbox, once. */
  @Post(':id/send')
  @Requires('quote.create')
  @HttpCode(200)
  send(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.contracts.send(v, s, id);
  }

  /** Uploads the signed PDF (multipart `file`, `signedOn`); the contract becomes signed. */
  @Post(':id/signed')
  @Requires('quote.create')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  signed(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @Body(new ZodPipe(SignedContractInput)) body: SignedContract,
    @UploadedFile() file: IncomingFile | undefined,
  ) {
    return this.contracts.signed(v, s, id, body.signedOn, file);
  }

  /** Emails the contact a fresh signing link; any earlier link stops working. */
  @Post(':id/link')
  @Requires('quote.create')
  @HttpCode(200)
  link(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.contracts.sendLink(v, s, id);
  }

  @Post(':id/reopen')
  @Requires('quote.create')
  @HttpCode(200)
  reopen(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.contracts.reopen(v, s, id);
  }

  @Post(':id/cancel')
  @Requires('quote.create')
  @HttpCode(200)
  cancel(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(CancelContractInput)) body: CancelContract) {
    return this.contracts.cancel(v, s, id, body.reason);
  }
}

/**
 * The client's signing page (PRD 4.9). The one place a client uses Ops Hub: no account, one contract, and
 * only with the secret from the emailed link. The secret comes in the body so it is never in a logged
 * address; a wrong, old or replaced link always gets the same "not found".
 */
@Controller('sign')
export class SigningController {
  constructor(private readonly contracts: ContractsService) {}

  @Post('contract')
  @Public()
  @HttpCode(200)
  open(@Body(new ZodPipe(SignLinkInput)) body: SignLink) {
    return this.contracts.signingView(body.token);
  }

  /** The contract as sent; once signed, the signed copy. */
  @Post('pdf')
  @Public()
  @HttpCode(200)
  async pdf(@Body(new ZodPipe(SignLinkInput)) body: SignLink, @Res() res: Response) {
    sendPdf(res, await this.contracts.signingPdf(body.token), '1');
  }

  @Post()
  @Public()
  @HttpCode(200)
  sign(@Body(new ZodPipe(SignContractInput)) body: SignContract) {
    return this.contracts.signOnline(body);
  }
}
