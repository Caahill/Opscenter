import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import type { Scope } from '@opshub/policy';
import {
  BillingMessageInput,
  ConfirmBillableInput,
  CreateBillingRequestInput,
  FlagBillableInput,
  InvoiceChangesInput,
  ListBillingQuery,
  ListRenewalsQuery,
  RenewalDecisionInput,
  UpdateBillingRequestInput,
  UploadInvoiceInput,
  type BillingMessageInput as BillingMessage,
  type ConfirmBillableInput as ConfirmBillable,
  type CreateBillingRequestInput as CreateBilling,
  type FlagBillableInput as FlagBillable,
  type InvoiceChangesInput as InvoiceChanges,
  type ListBillingQuery as ListBilling,
  type ListRenewalsQuery as ListRenewals,
  type RenewalDecisionInput as RenewalDecision,
  type UpdateBillingRequestInput as UpdateBilling,
  type UploadInvoiceInput as UploadInvoice,
} from '@opshub/shared';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { uploadLimits } from '../projects/projects.controller';
import type { IncomingFile } from '../projects/projects.service';
import { BillingService } from './billing.service';
import { RenewalsService } from './renewals.service';

@Controller()
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly renewals: RenewalsService,
  ) {}

  @Get('billing-requests')
  @Requires('billing.read')
  list(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(ListBillingQuery)) q: ListBilling) {
    return this.billing.list(v, s, q);
  }

  @Post('billing-requests')
  @Requires('billing.create')
  create(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Body(new ZodPipe(CreateBillingRequestInput)) body: CreateBilling) {
    return this.billing.create(v, s, body);
  }

  /** Clients and projects the viewer may raise a request on (Pre-Sales: every active client). */
  @Get('billing-requests/options')
  @Requires('billing.create')
  options(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[]) {
    return this.billing.options(v, s);
  }

  @Get('billing-requests/:id')
  @Requires('billing.read')
  detail(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.billing.detail(v, s, id);
  }

  /** Accounts: invoice and payment; the client's PM: edit or cancel while Requested (TechSpec 9.4). */
  @Patch('billing-requests/:id')
  @Requires('billing.update')
  update(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(UpdateBillingRequestInput)) body: UpdateBilling) {
    return this.billing.update(v, s, id, body);
  }

  @Post('billing-requests/:id/messages')
  @Requires('billing.read')
  message(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(BillingMessageInput)) body: BillingMessage) {
    return this.billing.message(v, s, id, body.body);
  }

  /** PRD 4.4: Accounts uploads the invoice PDF; it then waits for the requester's approval. */
  @Post('billing-requests/:id/invoice')
  @Requires('billing.update')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: uploadLimits() }))
  upload(
    @CurrentViewer() v: AuthedViewer,
    @GrantedScopes() s: Scope[],
    @Param('id') id: string,
    @Body(new ZodPipe(UploadInvoiceInput)) body: UploadInvoice,
    @UploadedFile() file: IncomingFile | undefined,
  ) {
    return this.billing.uploadInvoice(v, s, id, body, file);
  }

  /** The invoice PDF, for anyone who can see the request. */
  @Get('billing-requests/:id/invoice')
  @Requires('billing.read')
  async invoice(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Query('inline') inline: string | undefined, @Res() res: Response) {
    const d = await this.billing.invoiceFile(v, s, id, inline === '1');
    if (d.kind === 'redirect') return res.redirect(d.url);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(d.size));
    res.setHeader('Cache-Control', 'private, no-store');
    d.stream.pipe(res);
  }

  /** Whoever asked (or Admin) approves; Accounts is then told to send it to the client. */
  @Post('billing-requests/:id/approve')
  @Requires('billing.read')
  @HttpCode(200)
  approve(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.billing.approveInvoice(v, s, id);
  }

  /** Accounts sent the approved invoice to the client (from Gmail) and marks it sent. */
  @Post('billing-requests/:id/sent')
  @Requires('billing.update')
  @HttpCode(200)
  sent(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.billing.markSent(v, s, id);
  }

  /** Whoever asked sends the invoice back to Accounts with what to change. */
  @Post('billing-requests/:id/changes')
  @Requires('billing.read')
  @HttpCode(200)
  changes(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(InvoiceChangesInput)) body: InvoiceChanges) {
    return this.billing.invoiceChanges(v, s, id, body.note);
  }

  /** PRD 4.1: anyone who can see the task. */
  @Post('tasks/:id/flag-billable')
  @Requires('task.read')
  flag(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(FlagBillableInput)) body: FlagBillable) {
    return this.billing.flag(v, id, body);
  }

  /** The client's PM (project.manage on the task's project). */
  @Post('tasks/:id/confirm-billable')
  @Requires('project.manage')
  confirm(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(ConfirmBillableInput)) body: ConfirmBillable) {
    return this.billing.confirm(v, id, body);
  }

  @Get('renewals')
  @Requires('renewal.read')
  renewalsDue(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(ListRenewalsQuery)) q: ListRenewals) {
    return this.renewals.list(v, s, q);
  }

  @Post('projects/:id/renewal')
  @Requires('project.manage')
  decide(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(RenewalDecisionInput)) body: RenewalDecision) {
    return this.renewals.decide(v, s, id, body);
  }
}
