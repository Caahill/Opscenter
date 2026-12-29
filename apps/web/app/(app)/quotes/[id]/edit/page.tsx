import type { MeView, QuoteClientOption, QuotePriceView, QuoteTemplateView, QuoteView, UserView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { QuoteForm } from '@/features/quotes/quote-parts';

export default async function EditQuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, q] = await Promise.all([api<MeView>('/me'), api<QuoteView>(`/quotes/${id}`)]);
  if (!q.can.includes('EDIT')) redirect(`/quotes/${id}`);
  const [clients, prices, templates, users] = await Promise.all([api<QuoteClientOption[]>('/quote-clients'), api<QuotePriceView[]>('/quote-prices'), api<QuoteTemplateView[]>('/quote-templates'), api<UserView[]>('/users')]);
  return (
    <>
      <PageHeader title={`Edit ${q.number}`} description={q.clientName} />
      <QuoteForm clients={clients} prices={prices} templates={templates} pms={users.filter((u) => u.roles.includes('PM'))} me={me.id} quote={q} />
    </>
  );
}
