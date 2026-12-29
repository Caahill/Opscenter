// Admin > Quotation templates (PRD 4.6): plans, scope, client needs and terms per service.
import type { MeView, QuoteTemplateView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { TemplateList } from '@/features/quotes/quote-templates';

export default async function QuoteTemplatesPage() {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('quote.prices')) redirect('/');
  const templates = await api<QuoteTemplateView[]>('/quote-templates');
  return (
    <>
      <PageHeader
        title="Quotation templates"
        description="What each service's quotation says, and the contract terms. Changes apply to new quotations and unsent contracts. Square brackets like [number] mark gaps to fill in before sending."
      />
      <TemplateList templates={templates} />
    </>
  );
}
