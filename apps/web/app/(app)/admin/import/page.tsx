// Admin > Import: the one-time moves into Ops Hub on one screen (staff list, ClickUp export, Loop
// Content Tracker files). Admin only.
import { PageHeader } from '@opshub/ui';
import { NoAccess } from '@/components/no-access';
import { getMe } from '@/lib/api';
import { ImportAll } from './import-all';

export default async function ImportPage() {
  const me = await getMe();
  if (!me.permissions.includes('data.import')) return <NoAccess title="Import" />;
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <PageHeader title="Import" description="Bring everything in at once: the staff list, the ClickUp export and Loop's Content Tracker files. Check the preview, then press Import." />
      <ImportAll />
    </div>
  );
}
