import type { AddOnView, MeView, QuoteClientOption, QuotePriceView, QuoteTemplateView, UserView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { QuoteForm } from '@/features/quotes/quote-parts';

export default async function NewQuotePage({ searchParams }: { searchParams: Promise<{ clientId?: string; addOn?: string }> }) {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('quote.create')) redirect('/quotes');
  const { clientId, addOn: addOnId } = await searchParams;
  const addOn = addOnId && me.permissions.includes('addon.handle') ? await api<AddOnView>(`/add-ons/${encodeURIComponent(addOnId)}`).catch(() => undefined) : undefined;
  const [clients, prices, templates, users] = await Promise.all([api<QuoteClientOption[]>('/quote-clients'), api<QuotePriceView[]>('/quote-prices'), api<QuoteTemplateView[]>('/quote-templates'), api<UserView[]>('/users')]);
  const pms = users.filter((u) => u.roles.includes('PM'));
  return (
    <>
      <PageHeader title="New quotation" description="Pick the lead or client, add services from the price list and change prices or timelines for this quotation." />
      <QuoteForm clients={clients} prices={prices} templates={templates} pms={pms} me={me.id} defaultClientId={addOn?.clientId ?? clientId} addOn={addOn?.status === 'OPEN' ? addOn : undefined} />
    </>
  );
}
