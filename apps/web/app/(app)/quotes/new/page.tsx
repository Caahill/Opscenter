import type { MeView, QuoteClientOption, QuotePriceView, UserView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { QuoteForm } from '@/features/quotes/quote-parts';

export default async function NewQuotePage({ searchParams }: { searchParams: Promise<{ clientId?: string }> }) {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('quote.create')) redirect('/quotes');
  const { clientId } = await searchParams;
  const [clients, prices, users] = await Promise.all([api<QuoteClientOption[]>('/quote-clients'), api<QuotePriceView[]>('/quote-prices'), api<UserView[]>('/users')]);
  const pms = users.filter((u) => u.roles.includes('PM'));
  return (
    <>
      <PageHeader title="New quotation" description="Pick the lead or client, add services from the price list and change prices or timelines for this quotation." />
      <QuoteForm clients={clients} prices={prices} pms={pms} me={me.id} defaultClientId={clientId} />
    </>
  );
}
