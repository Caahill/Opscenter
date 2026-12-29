import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Scope } from '@opshub/policy';
import {
  CreateLeadInput,
  CreateQuoteInput,
  ListQuotesQuery,
  QuoteLostInput,
  QuotePriceInput,
  QuoteTemplateInput,
  UpdateQuoteInput,
  UpdateQuotePriceInput,
  UpdateQuoteTemplateInput,
  type CreateLeadInput as CreateLead,
  type CreateQuoteInput as CreateQuote,
  type ListQuotesQuery as ListQuotes,
  type QuoteLostInput as QuoteLost,
  type QuotePriceInput as QuotePrice,
  type QuoteTemplateInput as QuoteTemplate,
  type UpdateQuoteInput as UpdateQuote,
  type UpdateQuotePriceInput as UpdateQuotePrice,
  type UpdateQuoteTemplateInput as UpdateQuoteTemplate,
} from '@opshub/shared';
import type { Response } from 'express';
import { CurrentViewer, GrantedScopes, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { QuotesService } from './quotes.service';

/** Quotations (PRD 4.6). */
@Controller()
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  // ---- Price list: everyone who makes quotations reads it, Admin edits it ----

  @Get('quote-prices')
  @Requires('quote.read')
  prices(@CurrentViewer() v: AuthedViewer) {
    return this.quotes.prices(v);
  }

  @Post('quote-prices')
  @Requires('quote.prices')
  createPrice(@Body(new ZodPipe(QuotePriceInput)) body: QuotePrice) {
    return this.quotes.createPrice(body);
  }

  @Patch('quote-prices/:id')
  @Requires('quote.prices')
  updatePrice(@Param('id') id: string, @Body(new ZodPipe(UpdateQuotePriceInput)) body: UpdateQuotePrice) {
    return this.quotes.updatePrice(id, body);
  }

  // ---- Templates per service: quotation makers read them, Admin edits them ----

  @Get('quote-templates')
  @Requires('quote.read')
  templates(@CurrentViewer() v: AuthedViewer) {
    return this.quotes.templates(v);
  }

  @Post('quote-templates')
  @Requires('quote.prices')
  createTemplate(@Body(new ZodPipe(QuoteTemplateInput)) body: QuoteTemplate) {
    return this.quotes.createTemplate(body);
  }

  @Patch('quote-templates/:id')
  @Requires('quote.prices')
  updateTemplate(@Param('id') id: string, @Body(new ZodPipe(UpdateQuoteTemplateInput)) body: UpdateQuoteTemplate) {
    return this.quotes.updateTemplate(id, body);
  }

  // ---- Clients and leads to quote for ----

  @Get('quote-clients')
  @Requires('quote.create')
  clients(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[]) {
    return this.quotes.clientOptions(v, s);
  }

  /** A new lead (client with status Lead) and its contact. */
  @Post('leads')
  @Requires('quote.create')
  lead(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Body(new ZodPipe(CreateLeadInput)) body: CreateLead) {
    return this.quotes.createLead(v, s, body);
  }

  // ---- Quotations ----

  @Get('quotes')
  @Requires('quote.read')
  list(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Query(new ZodPipe(ListQuotesQuery)) q: ListQuotes) {
    return this.quotes.list(v, s, q);
  }

  @Get('quotes/:id')
  @Requires('quote.read')
  detail(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.quotes.detail(v, s, id);
  }

  @Post('quotes')
  @Requires('quote.create')
  create(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Body(new ZodPipe(CreateQuoteInput)) body: CreateQuote) {
    return this.quotes.create(v, s, body);
  }

  @Patch('quotes/:id')
  @Requires('quote.create')
  update(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(UpdateQuoteInput)) body: UpdateQuote) {
    return this.quotes.update(v, s, id, body);
  }

  /** The PDF; `?inline=1` opens it in the browser. Admin, the client's PM or whoever made it. */
  @Get('quotes/:id/pdf')
  @Requires('quote.read')
  async pdf(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Query('inline') inline: string | undefined, @Res() res: Response) {
    const d = await this.quotes.pdf(v, s, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(d.buffer.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `${inline === '1' ? 'inline' : 'attachment'}; filename="${d.fileName.replace(/"/g, '')}"`);
    res.end(d.buffer);
  }

  /** Emails the PDF to the quotation's contact from the shared mailbox, once. */
  @Post('quotes/:id/send')
  @Requires('quote.create')
  @HttpCode(200)
  send(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.quotes.send(v, s, id);
  }

  @Post('quotes/:id/won')
  @Requires('quote.create')
  @HttpCode(200)
  won(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.quotes.won(v, s, id);
  }

  @Post('quotes/:id/contract')
  @Requires('quote.create')
  @HttpCode(200)
  contract(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.quotes.makeContract(v, s, id);
  }

  @Post('quotes/:id/lost')
  @Requires('quote.create')
  @HttpCode(200)
  lost(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string, @Body(new ZodPipe(QuoteLostInput)) body: QuoteLost) {
    return this.quotes.lost(v, s, id, body.reason);
  }

  @Post('quotes/:id/cancel')
  @Requires('quote.create')
  @HttpCode(200)
  cancel(@CurrentViewer() v: AuthedViewer, @GrantedScopes() s: Scope[], @Param('id') id: string) {
    return this.quotes.cancel(v, s, id);
  }
}
