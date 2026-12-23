// Design Tracker (asked for by Vedika on 23 Dec 2026): the designer's board over the Social Media
// Tracker's posts, plus design work that is not a post. Same access as the Social Media Tracker.
import type { SocialMonthView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { NoAccess } from '@/components/no-access';
import { DesignTracker } from '@/features/social/design-tracker';
import { apiIfAllowed, getMe } from '@/lib/api';

export default async function DesignPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  const ym = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined;
  const view = await apiIfAllowed<SocialMonthView>(`/social${ym ? `?month=${ym}` : ''}`);
  if (!view) return <NoAccess title="Design Tracker" />;
  const me = await getMe();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: me.timezone || 'Asia/Kolkata' }).format(new Date());
  return (
    <div className="grid gap-4">
      <PageHeader
        title="Design Tracker"
        description="New content and changes land here with an alert. Send the design to your reviewer when it is ready; they send it to the client and back to you if the client wants changes."
      />
      <DesignTracker key={view.month} view={view} meId={me.id} today={today} />
    </div>
  );
}
