// Admin > Quotation prices (PRD 4.6): starting price and usual timeline per service and type.
import type { MeView, QuotePriceView, QuoteTemplateView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { PriceList } from '@/features/quotes/quote-parts';

export default async function QuotePricesPage() {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('quote.prices')) redirect('/');
  const [prices, templates] = await Promise.all([api<QuotePriceView[]>('/quote-prices'), api<QuoteTemplateView[]>('/quote-templates')]);
  return (
    <>
      <PageHeader title="Quotation prices" description="Starting prices and usual timelines. They fill in new quotations, where they can be changed for that client." />
      <PriceList prices={prices} templates={templates} />
    </>
  );
}
