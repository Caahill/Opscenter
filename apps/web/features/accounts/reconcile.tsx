'use client';
import { DEBIT_STATE_LABELS, indiaToday, type BankDebitView, type DebitState, type ExpenseView, type ReconcileView } from '@opshub/shared';
import { Button, Card, Chip, EmptyState, FieldLabel, Input, useConfirm } from '@opshub/ui';
import { useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';
import { formatDate, formatMoney, plural } from '@/lib/format';
import { startDay } from './expense-sheet';

const TONE: Record<DebitState, 'warning' | 'danger' | 'success' | 'neutral'> = { OPEN: 'warning', DIFFERENCE: 'danger', MATCHED: 'success', NOT_EXPENSE: 'neutral' };
/** In paise, so adding up on screen stays exact. */
const paise = (s: string) => Math.round(Number(s) * 100);

export function Reconcile({ data, month }: { data: ReconcileView; month: string }) {
  const { run, busy, error } = useAction();
  const [form, setForm] = useState({ debitedOn: startDay(month), description: '', account: '', amount: '' });
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => send('POST', '/accounts/debits', form))) setForm({ ...form, description: '', amount: '' });
  };
  return (
    <div className="grid gap-4">
      <Card>
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[150px_1fr_180px_140px_auto] lg:items-end" aria-label="Add bank debit" onSubmit={add}>
          <label className="grid gap-1">
            <FieldLabel>Debit date</FieldLabel>
            <Input type="date" aria-label="Debit date" required max={indiaToday()} value={form.debitedOn} onChange={(e) => setForm({ ...form, debitedOn: e.target.value })} />
          </label>
          <label className="grid gap-1">
            <FieldLabel>Description on the statement</FieldLabel>
            <Input aria-label="Description on the statement" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label className="grid gap-1">
            <FieldLabel>Bank or card</FieldLabel>
            <Input aria-label="Bank or card" value={form.account} onChange={(e) => setForm({ ...form, account: e.target.value })} />
          </label>
          <label className="grid gap-1">
            <FieldLabel>Amount (INR)</FieldLabel>
            <Input aria-label="Debit amount" required inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </label>
          <Button type="submit" disabled={busy}>
            Add debit
          </Button>
        </form>
        {error ? (
          <p className="mt-2 text-[14px] text-error" role="alert">
            {error}
          </p>
        ) : null}
      </Card>

      {data.debits.length ? (
        <>
          <p className="text-[14px]" data-testid="reconcile-summary">
            {plural(data.debits.length, 'debit')}, {formatMoney(data.debitTotal, 'INR')}.{' '}
            {data.toCheck ? <span className="font-semibold">{data.toCheck} still to check, {formatMoney(data.toCheckTotal, 'INR')}.</span> : <span className="font-semibold">All matched.</span>}
          </p>
          <Card className="p-0">
            <ul className="divide-y divide-surface-alt">
              {data.debits.map((d) => (
                <DebitRow key={d.id} debit={d} openExpenses={data.openExpenses} />
              ))}
            </ul>
          </Card>
        </>
      ) : (
        <EmptyState title="No bank debits in this month" hint="Add them from the bank statement above." />
      )}

      <Card>
        <h2 className="text-[15px] font-semibold">Expenses with no bank debit yet</h2>
        <p className="mt-1 text-[13px] text-muted">From this month and the weeks around it. Cash expenses are left out.</p>
        {data.openExpenses.length === 0 ? <p className="mt-3 text-[14px] text-muted">None.</p> : null}
        <ul className="mt-2 divide-y divide-surface-alt text-[14px]">
          {data.openExpenses.map((e) => (
            <li key={e.id} className="py-2" data-testid="open-expense">
              <ExpenseLine expense={e} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function ExpenseLine({ expense: e }: { expense: ExpenseView }) {
  return (
    <span className="flex flex-1 flex-wrap justify-between gap-2">
      <span>
        {e.particulars}
        {e.vendor ? ` · ${e.vendor}` : ''} <span className="text-[13px] text-muted">{formatDate(e.paidOn)}</span>
      </span>
      <span className="font-mono">{formatMoney(e.amount, e.currency)}</span>
    </span>
  );
}

function DebitRow({ debit: d, openExpenses }: { debit: BankDebitView; openExpenses: ExpenseView[] }) {
  const { run, busy, error } = useAction();
  const [confirm, dialog] = useConfirm();
  const [matching, setMatching] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  // The same amount first: most debits pay one expense.
  const choices = [...d.expenses, ...[...openExpenses].sort((a, b) => Number(b.amount === d.amount) - Number(a.amount === d.amount))];
  const left = paise(d.amount) - choices.filter((e) => ticked.includes(e.id)).reduce((sum, e) => sum + paise(e.amount), 0);
  const match = (body: { expenseIds?: string[]; notExpense?: boolean }) => run(() => send('PUT', `/accounts/debits/${d.id}/match`, body));
  return (
    <li className="grid gap-2 px-4 py-3 text-[14px]" data-testid="debit-row">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{d.description}</p>
          <p className="text-[13px] text-muted">
            {formatDate(d.debitedOn)}
            {d.account ? ` · ${d.account}` : ''}
          </p>
        </div>
        <span className="font-mono font-semibold">{formatMoney(d.amount, d.currency)}</span>
        <Chip tone={TONE[d.state]}>{DEBIT_STATE_LABELS[d.state]}</Chip>
      </div>
      {!matching && d.expenses.length ? (
        <ul className="grid gap-1 border-l border-border pl-3">
          {d.expenses.map((e) => (
            <li key={e.id} className="flex">
              <ExpenseLine expense={e} />
            </li>
          ))}
        </ul>
      ) : null}
      {!matching && d.state === 'DIFFERENCE' ? <p className="text-[13px] text-error">The debit and its expenses differ by {formatMoney(d.difference.replace('-', ''), d.currency)}.</p> : null}
      {matching ? (
        <form
          className="grid gap-2 rounded-md border border-border p-3"
          aria-label="Match expenses"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await match({ expenseIds: ticked })) setMatching(false);
          }}
        >
          {choices.length === 0 ? <p className="text-muted">No expenses to match. Add the expense under Expenses first.</p> : null}
          <div className="grid max-h-72 gap-1 overflow-y-auto">
            {choices.map((e) => (
              <label key={e.id} className="flex items-center gap-2">
                <input type="checkbox" checked={ticked.includes(e.id)} onChange={(ev) => setTicked(ev.target.checked ? [...ticked, e.id] : ticked.filter((x) => x !== e.id))} />
                <ExpenseLine expense={e} />
              </label>
            ))}
          </div>
          <p className={left === 0 ? 'font-semibold' : 'text-muted'}>
            {left === 0 ? 'The amounts agree.' : left > 0 ? `${formatMoney(String(left / 100), d.currency)} of the debit is still to match.` : `The expenses are ${formatMoney(String(-left / 100), d.currency)} more than the debit.`}
          </p>
          <div className="flex gap-2">
            <Button type="submit" variant="tertiary" disabled={busy}>
              Save match
            </Button>
            <Button type="button" variant="ghost" onClick={() => setMatching(false)}>
              Back
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {d.state === 'NOT_EXPENSE' ? (
            <Button size="sm" variant="tertiary" disabled={busy} onClick={() => void match({ notExpense: false })}>
              It is an expense
            </Button>
          ) : (
            <Button
              size="sm"
              variant="tertiary"
              onClick={() => {
                setTicked(d.expenses.map((e) => e.id));
                setMatching(true);
              }}
            >
              {d.expenses.length ? 'Change match' : 'Match expenses'}
            </Button>
          )}
          {d.state === 'OPEN' ? (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void match({ notExpense: true })}>
              Not an expense
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={async () => {
              if (await confirm({ title: 'Delete this bank debit?', description: 'Its expenses stay and become not matched. This cannot be undone.', confirmLabel: 'Delete' })) void run(() => send('DELETE', `/accounts/debits/${d.id}`));
            }}
          >
            Delete
          </Button>
        </div>
      )}
      {error ? (
        <p className="text-error" role="alert">
          {error}
        </p>
      ) : null}
      {dialog}
    </li>
  );
}
