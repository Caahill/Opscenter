// Admin > Incentive rates (PRD 4.10): the sales incentive % per service.
import type { IncentiveRateView, MeView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { NoAccess } from '@/components/no-access';
import { RateList } from '@/features/incentives/incentive-parts';
import { api } from '@/lib/api';

export default async function IncentiveRatesPage() {
  const me = await api<MeView>('/me');
  if (!me.permissions.includes('incentive.manage')) return <NoAccess title="Incentive rates" />;
  const rates = await api<IncentiveRateView[]>('/incentive-rates');
  return (
    <>
      <PageHeader
        title="Incentive rates"
        description="The sales person earns this % of the invoice amount before GST, once the client pays. A new % applies to invoice requests from now on, and to ones that have no % yet."
      />
      <RateList rates={rates} />
    </>
  );
}
