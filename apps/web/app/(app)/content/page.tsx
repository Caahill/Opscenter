// Content Tracker (PRD 1.5, from Loop): Admin, the SEO and Advanced SEO teams, and people Admin gave it to.
import type { ContentMonthView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { NoAccess } from '@/components/no-access';
import { ContentTracker } from '@/features/content/content-tracker';
import { LoopImport } from '@/features/content/loop-import';
import { apiIfAllowed, getMe } from '@/lib/api';

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  const ym = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined;
  const view = await apiIfAllowed<ContentMonthView>(`/content${ym ? `?month=${ym}` : ''}`);
  if (!view) return <NoAccess title="Content Tracker" />;
  const me = await getMe();
  const tz = me.timezone || 'Asia/Kolkata';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
  // The SEO teams ask for content, so the Add form fills them in as "Asked by".
  const asks = view.askers.some((a) => a.id === me.id) && !view.writers.some((w) => w.id === me.id);
  return (
    <div className="mx-auto grid max-w-6xl gap-4">
      <PageHeader
        title="Content Tracker"
        description="Each client's blogs and pages for the month. Click the button next to a blog when it moves to the next step."
        actions={me.permissions.includes('content.import') ? <LoopImport /> : null}
      />
      <ContentTracker key={view.month} view={view} meId={me.id} today={today} askedByDefault={asks ? me.id : undefined} />
    </div>
  );
}
