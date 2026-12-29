// Accounts > Reconcile (PRD 4.11): match each bank debit to the expenses it paid.
import { indiaToday, type MeView, type ReconcileView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { NoAccess } from '@/components/no-access';
import { AccountsNav, MonthPicker } from '@/features/accounts/accounts-nav';
import { Reconcile } from '@/features/accounts/reconcile';
import { api } from '@/lib/api';

export default async function ReconcilePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('accounts.manage')) return <NoAccess title="Accounts" />;
  const { month: raw } = await searchParams;
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(raw ?? '') ? raw! : indiaToday().slice(0, 7);
  const data = await api<ReconcileView>(`/accounts/reconcile?month=${month}`);
  return (
    <>
      <PageHeader title="Reconcile" description="Add each debit from the bank statement, then tick the expenses it paid." actions={<MonthPicker key={month} month={month} />} />
      <AccountsNav />
      <Reconcile key={month} data={data} month={month} />
    </>
  );
}
