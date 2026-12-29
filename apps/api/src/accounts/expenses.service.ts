// Office expenses and bank debits (PRD 4.11): Accounts enters both and ticks which expenses each debit paid.
import { Injectable } from '@nestjs/common';
import { present } from '@opshub/policy';
import type { MatchDebitInput, SaveBankDebitInput, SaveExpenseInput } from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { AckDto } from '../policy/dtos';
import { PrismaService } from '../prisma/prisma.service';
import { ExpensesDto, ReconcileDto, debitState, presentDebit, presentExpense } from './accounts.dto';
import { addUp } from './ledger';

const date = (s: string) => new Date(`${s}T00:00:00.000Z`);
const DAY_MS = 86_400_000;
/** First day of the month and of the next one. */
function range(month: string) {
  const from = date(`${month}-01`);
  return { from, to: new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1)) };
}
const ok = () => present(AckDto, { ok: true });

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(month: string) {
    const { from, to } = range(month);
    const [rows, categories, sources] = await Promise.all([
      this.prisma.expense.findMany({ where: { paidOn: { gte: from, lt: to } }, orderBy: [{ paidOn: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.expense.findMany({ distinct: ['category'], select: { category: true }, orderBy: { category: 'asc' }, take: 100 }),
      this.prisma.expense.findMany({ where: { source: { not: null } }, distinct: ['source'], select: { source: true }, orderBy: { source: 'asc' }, take: 100 }),
    ]);
    return present(ExpensesDto, {
      rows: rows.map(presentExpense),
      total: addUp(rows.map((r) => r.amount)).toFixed(2),
      operations: addUp(rows.map((r) => r.operations)).toFixed(2),
      sales: addUp(rows.map((r) => r.sales)).toFixed(2),
      categories: categories.map((c) => c.category),
      sources: sources.map((s) => s.source!),
    });
  }

  async create(v: AuthedViewer, input: SaveExpenseInput) {
    return presentExpense(await this.prisma.expense.create({ data: { ...input, paidOn: date(input.paidOn), createdById: v.userId } }));
  }

  async update(id: string, input: SaveExpenseInput) {
    const e = await this.prisma.expense.findUnique({ where: { id } });
    if (!e) throw Errors.notFound('Expense');
    // Checked in the write too, so a match made a moment ago is not left on a cash expense.
    const done = await this.prisma.expense.updateMany({ where: { id, ...(input.inCash ? { bankDebitId: null } : {}) }, data: { ...input, paidOn: date(input.paidOn) } });
    if (!done.count) throw Errors.invalidState('This expense is matched to a bank debit, so it was not paid in cash. Take it off the debit first.');
    return presentExpense(await this.prisma.expense.findUniqueOrThrow({ where: { id } }));
  }

  async remove(v: AuthedViewer, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const gone = await tx.expense.deleteMany({ where: { id } });
      if (!gone.count) throw Errors.notFound('Expense');
      await this.audit.record(v.userId, 'EXPENSE_DELETED', 'Expense', id, {}, tx);
    });
    return ok();
  }

  // ---- Bank debits ----

  async reconcile(month: string) {
    const { from, to } = range(month);
    const [debits, open] = await Promise.all([
      this.prisma.bankDebit.findMany({ where: { debitedOn: { gte: from, lt: to } }, include: { expenses: { orderBy: { paidOn: 'asc' } } }, orderBy: [{ debitedOn: 'asc' }, { createdAt: 'asc' }] }),
      // A payment can reach the bank some days later, so the months either side count too.
      this.prisma.expense.findMany({ where: { bankDebitId: null, inCash: false, paidOn: { gte: new Date(from.getTime() - 45 * DAY_MS), lt: new Date(to.getTime() + 15 * DAY_MS) } }, orderBy: { paidOn: 'asc' } }),
    ]);
    const toCheck = debits.filter((d) => ['OPEN', 'DIFFERENCE'].includes(debitState(d)));
    return present(ReconcileDto, {
      debits: debits.map(presentDebit),
      openExpenses: open.map(presentExpense),
      debitTotal: addUp(debits.map((d) => d.amount)).toFixed(2),
      toCheckTotal: addUp(toCheck.map((d) => d.amount)).toFixed(2),
      toCheck: toCheck.length,
    });
  }

  async createDebit(v: AuthedViewer, input: SaveBankDebitInput) {
    return presentDebit(await this.prisma.bankDebit.create({ data: { ...input, debitedOn: date(input.debitedOn), createdById: v.userId }, include: { expenses: true } }));
  }

  /** Its expenses stay, no longer matched. */
  async removeDebit(v: AuthedViewer, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const gone = await tx.bankDebit.deleteMany({ where: { id } });
      if (!gone.count) throw Errors.notFound('Bank debit');
      await this.audit.record(v.userId, 'BANK_DEBIT_DELETED', 'BankDebit', id, {}, tx);
    });
    return ok();
  }

  /** Replaces what the debit is matched to. An expense belongs to one debit. */
  async match(id: string, input: MatchDebitInput) {
    const ids = [...new Set(input.expenseIds)];
    const debit = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "BankDebit" WHERE "id" = ${id} FOR UPDATE`;
      if (!(await tx.bankDebit.count({ where: { id } }))) throw Errors.notFound('Bank debit');
      await tx.expense.updateMany({ where: { bankDebitId: id, id: { notIn: ids } }, data: { bankDebitId: null } });
      const put = await tx.expense.updateMany({ where: { id: { in: ids }, inCash: false, OR: [{ bankDebitId: null }, { bankDebitId: id }] }, data: { bankDebitId: id } });
      if (put.count !== ids.length) throw Errors.conflict('Some of these expenses are on another debit or were paid in cash. Refresh and try again.');
      return tx.bankDebit.update({ where: { id }, data: { notExpense: input.notExpense }, include: { expenses: { orderBy: { paidOn: 'asc' } } } });
    });
    return presentDebit(debit);
  }
}
