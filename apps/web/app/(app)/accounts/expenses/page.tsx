// Accounts > Expenses (PRD 4.11): the month's expense sheet.
import { indiaToday, type ExpensesView, type MeView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { NoAccess } from '@/components/no-access';
import { AccountsNav, MonthPicker } from '@/features/accounts/accounts-nav';
import { ExpenseSheet } from '@/features/accounts/expense-sheet';
import { api } from '@/lib/api';

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('accounts.manage')) return <NoAccess title="Accounts" />;
  const { month: raw } = await searchParams;
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(raw ?? '') ? raw! : indiaToday().slice(0, 7);
  const data = await api<ExpensesView>(`/accounts/expenses?month=${month}`);
  return (
    <>
      <PageHeader title="Expenses" description="What SySpree spent in the month, by date of payment." actions={<MonthPicker key={month} month={month} />} />
      <AccountsNav />
      <ExpenseSheet key={month} data={data} month={month} />
    </>
  );
}
