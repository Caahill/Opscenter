// Social Media Tracker (PRD 1.5): Admin, PMs on their own clients, the Social Media team, and people
// Admin gave it to.
import type { SocialMonthView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { NoAccess } from '@/components/no-access';
import { SocialTracker } from '@/features/social/social-tracker';
import { apiIfAllowed, getMe } from '@/lib/api';

export default async function SocialPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  const ym = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined;
  const view = await apiIfAllowed<SocialMonthView>(`/social${ym ? `?month=${ym}` : ''}`);
  if (!view) return <NoAccess title="Social Media Tracker" />;
  const me = await getMe();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: me.timezone || 'Asia/Kolkata' }).format(new Date());
  return (
    <div className="grid gap-4">
      <PageHeader
        title="Social Media Tracker"
        description="Each post goes from content plan to client approval, design, review, client approval and posting. Click the button on a post when it moves on."
      />
      <SocialTracker key={view.month} view={view} meId={me.id} today={today} />
    </div>
  );
}
