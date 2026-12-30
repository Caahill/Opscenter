'use client';
import { indiaToday, type ExpensesView, type ExpenseView } from '@opshub/shared';
import { Button, Card, Chip, EmptyState, FieldLabel, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useConfirm } from '@opshub/ui';
import { useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';
import { formatDate, formatMoney } from '@/lib/format';

/** The day a new row starts on: today, or the last day of an earlier month. */
export function startDay(month: string) {
  const today = indiaToday();
  if (month >= today.slice(0, 7)) return today;
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
}

const blank = (month: string) => ({ paidOn: startDay(month), category: '', particulars: '', vendor: '', amount: '', operations: '', sales: '', remarks: '', source: '', inCash: false });
type Form = ReturnType<typeof blank>;
const from = (e: ExpenseView): Form => ({
  paidOn: e.paidOn.slice(0, 10),
  category: e.category,
  particulars: e.particulars,
  vendor: e.vendor ?? '',
  amount: e.amount,
  operations: e.operations ?? '',
  sales: e.sales ?? '',
  remarks: e.remarks ?? '',
  source: e.source ?? '',
  inCash: e.inCash,
});

export function ExpenseSheet({ data, month }: { data: ExpensesView; month: string }) {
  const { run, busy, error } = useAction();
  const [confirm, dialog] = useConfirm();
  /** null: closed; '': a new one; else the id being changed. */
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(blank(month));
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const body = { ...form, operations: form.operations.trim() || null, sales: form.sales.trim() || null };
    const done = await run(() => (open ? send('PUT', `/accounts/expenses/${open}`, body) : send('POST', '/accounts/expenses', body)));
    if (!done) return;
    // Adding: keep the date and source, ready for the next row of the sheet.
    if (open) setOpen(null);
    else setForm({ ...blank(month), paidOn: form.paidOn, source: form.source, inCash: form.inCash });
  };
  const n = 'whitespace-nowrap text-right';
  // Stays in view while the wide table scrolls sideways.
  const last = 'sticky right-0 whitespace-nowrap border-l border-border bg-canvas';
  const text = (key: 'category' | 'particulars' | 'vendor' | 'amount' | 'operations' | 'sales' | 'remarks' | 'source', label: string, extra: { required?: boolean; list?: string; money?: boolean } = {}) => (
    <label className="grid gap-1">
      <FieldLabel>{label}</FieldLabel>
      <Input aria-label={label} required={extra.required} list={extra.list} inputMode={extra.money ? 'decimal' : undefined} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} />
    </label>
  );
  return (
    <div className="grid gap-4">
      {open === null ? (
        <div>
          <Button
            onClick={() => {
              setForm(blank(month));
              setOpen('');
            }}
          >
            Add expense
          </Button>
        </div>
      ) : (
        <Card>
          <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label={open ? 'Change expense' : 'Add expense'} onSubmit={save}>
            <label className="grid gap-1">
              <FieldLabel>Date of payment</FieldLabel>
              <Input type="date" aria-label="Date of payment" required max={indiaToday()} value={form.paidOn} onChange={(e) => set({ paidOn: e.target.value })} />
            </label>
            {text('category', 'Office expense', { required: true, list: 'expense-categories' })}
            {text('particulars', 'Particulars', { required: true })}
            {text('vendor', 'Vendor / Department')}
            {text('amount', 'Paid amount (INR)', { required: true, money: true })}
            {text('operations', 'Operations (INR)', { money: true })}
            {text('sales', 'Sales (INR)', { money: true })}
            {text('source', 'Payment source', { list: 'expense-sources' })}
            <div className="sm:col-span-2">{text('remarks', 'Remarks (if any)')}</div>
            <label className="flex items-center gap-2 text-[14px] sm:col-span-2">
              <input type="checkbox" checked={form.inCash} onChange={(e) => set({ inCash: e.target.checked })} />
              Paid in cash, so there is no bank debit
            </label>
            <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
              <Button type="submit" disabled={busy}>
                {open ? 'Save changes' : 'Save expense'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setOpen(null)}>
                Close
              </Button>
            </div>
            <datalist id="expense-categories">
              {data.categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <datalist id="expense-sources">
              {data.sources.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </form>
        </Card>
      )}
      {error ? (
        <p className="text-[14px] text-error" role="alert">
          {error}
        </p>
      ) : null}
      {data.rows.length === 0 ? (
        <EmptyState title="No expenses in this month" hint="Add the first one, or pick another month." />
      ) : (
        <Card className="relative overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Office expense</TableHead>
                <TableHead>Particulars</TableHead>
                <TableHead>Vendor / Department</TableHead>
                <TableHead className={n}>Paid amount</TableHead>
                <TableHead className={n}>Operations</TableHead>
                <TableHead className={n}>Sales</TableHead>
                <TableHead>Remarks</TableHead>
                <TableHead>Date of payment</TableHead>
                <TableHead>Payment source</TableHead>
                <TableHead>Bank</TableHead>
                <TableHead className={last}>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((r) => (
                <TableRow key={r.id} data-testid="expense-row">
                  <TableCell>{r.category}</TableCell>
                  <TableCell className="min-w-40">{r.particulars}</TableCell>
                  <TableCell>{r.vendor}</TableCell>
                  <TableCell className={`${n} font-semibold`}>{formatMoney(r.amount, r.currency)}</TableCell>
                  <TableCell className={n}>{formatMoney(r.operations, r.currency)}</TableCell>
                  <TableCell className={n}>{formatMoney(r.sales, r.currency)}</TableCell>
                  <TableCell>{r.remarks}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(r.paidOn)}</TableCell>
                  <TableCell>{r.source}</TableCell>
                  <TableCell>
                    <Chip tone={r.matched ? 'success' : r.inCash ? 'neutral' : 'warning'}>{r.matched ? 'Matched' : r.inCash ? 'Cash' : 'Not matched'}</Chip>
                  </TableCell>
                  <TableCell className={last}>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setForm(from(r));
                        setOpen(r.id);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={async () => {
                        if (await confirm({ title: `Delete "${r.particulars}"?`, description: 'This cannot be undone.', confirmLabel: 'Delete' })) void run(() => send('DELETE', `/accounts/expenses/${r.id}`));
                      }}
                    >
                      Delete
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              <TableRow data-testid="expense-total">
                <TableCell colSpan={3} className="font-semibold">
                  Total
                </TableCell>
                <TableCell className={`${n} font-semibold`}>{formatMoney(data.total, 'INR')}</TableCell>
                <TableCell className={`${n} font-semibold`}>{formatMoney(data.operations, 'INR')}</TableCell>
                <TableCell className={`${n} font-semibold`}>{formatMoney(data.sales, 'INR')}</TableCell>
                <TableCell colSpan={5} />
              </TableRow>
            </TableBody>
          </Table>
        </Card>
      )}
      {dialog}
    </div>
  );
}
