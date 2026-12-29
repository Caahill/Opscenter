import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  ListOutstandingQuery,
  MatchDebitInput,
  MonthQuery,
  RecordPaymentInput,
  SaveBankDebitInput,
  SaveExpenseInput,
  UpdateLedgerInput,
  type ListOutstandingQuery as ListOutstanding,
  type MatchDebitInput as MatchDebit,
  type MonthQuery as Month,
  type RecordPaymentInput as RecordPayment,
  type SaveBankDebitInput as SaveBankDebit,
  type SaveExpenseInput as SaveExpense,
  type UpdateLedgerInput as UpdateLedger,
} from '@opshub/shared';
import { CurrentViewer, Requires } from '../auth/access.decorators';
import type { AuthedViewer } from '../common/request';
import { ZodPipe } from '../common/zod.pipe';
import { ExpensesService } from './expenses.service';
import { PaymentsService } from './payments.service';

/** Accounts (PRD 4.11): Accounts and Admin only. */
@Controller()
export class AccountsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly expenses: ExpensesService,
  ) {}

  @Get('accounts/outstanding')
  @Requires('accounts.manage')
  outstanding(@Query(new ZodPipe(ListOutstandingQuery)) q: ListOutstanding) {
    return this.payments.outstanding(q);
  }

  @Post('billing-requests/:id/payments')
  @Requires('accounts.manage')
  record(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(RecordPaymentInput)) body: RecordPayment) {
    return this.payments.record(v, id, body);
  }

  @Delete('billing-requests/:id/payments/:paymentId')
  @Requires('accounts.manage')
  removePayment(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Param('paymentId') paymentId: string) {
    return this.payments.remove(v, id, paymentId);
  }

  @Patch('billing-requests/:id/ledger')
  @Requires('accounts.manage')
  ledger(@CurrentViewer() v: AuthedViewer, @Param('id') id: string, @Body(new ZodPipe(UpdateLedgerInput)) body: UpdateLedger) {
    return this.payments.updateLedger(v, id, body);
  }

  @Get('accounts/expenses')
  @Requires('accounts.manage')
  listExpenses(@Query(new ZodPipe(MonthQuery)) q: Month) {
    return this.expenses.list(q.month);
  }

  @Post('accounts/expenses')
  @Requires('accounts.manage')
  createExpense(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(SaveExpenseInput)) body: SaveExpense) {
    return this.expenses.create(v, body);
  }

  @Put('accounts/expenses/:id')
  @Requires('accounts.manage')
  updateExpense(@Param('id') id: string, @Body(new ZodPipe(SaveExpenseInput)) body: SaveExpense) {
    return this.expenses.update(id, body);
  }

  @Delete('accounts/expenses/:id')
  @Requires('accounts.manage')
  @HttpCode(200)
  removeExpense(@CurrentViewer() v: AuthedViewer, @Param('id') id: string) {
    return this.expenses.remove(v, id);
  }

  @Get('accounts/reconcile')
  @Requires('accounts.manage')
  reconcile(@Query(new ZodPipe(MonthQuery)) q: Month) {
    return this.expenses.reconcile(q.month);
  }

  @Post('accounts/debits')
  @Requires('accounts.manage')
  createDebit(@CurrentViewer() v: AuthedViewer, @Body(new ZodPipe(SaveBankDebitInput)) body: SaveBankDebit) {
    return this.expenses.createDebit(v, body);
  }

  @Delete('accounts/debits/:id')
  @Requires('accounts.manage')
  removeDebit(@CurrentViewer() v: AuthedViewer, @Param('id') id: string) {
    return this.expenses.removeDebit(v, id);
  }

  @Put('accounts/debits/:id/match')
  @Requires('accounts.manage')
  match(@Param('id') id: string, @Body(new ZodPipe(MatchDebitInput)) body: MatchDebit) {
    return this.expenses.match(id, body);
  }
}
