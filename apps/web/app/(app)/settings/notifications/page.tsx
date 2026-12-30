import type { NotificationSettingsView } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { api, isDevAuth } from '@/lib/api';
import { DevOutbox, NotificationPreferences, PushDevice } from './settings-forms';
import { DevTools } from '@/components/dev-tools';

export default async function NotificationSettingsPage() {
  const settings = await api<NotificationSettingsView>('/notifications/settings');
  return (
    <>
      <PageHeader title="Notification settings" description="Alerts always appear in Ops Hub. Choose what else reaches you." />
      <NotificationPreferences initial={settings.preferences} digestTime={settings.digestTime}>
        <PushDevice publicKey={settings.pushPublicKey} devices={settings.pushDevices} />
      </NotificationPreferences>
      {isDevAuth() ? (
        <DevTools className="mt-2">
          <DevOutbox />
        </DevTools>
      ) : null}
    </>
  );
}
