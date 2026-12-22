import type { MeView } from '@opshub/shared';
import { AuthFrame } from '@/components/auth-frame';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe, isPasswordAuth } from '@/lib/api';
import { ChangePasswordForm } from './change-password-form';

// Outside the (app) layout: someone with an Admin's starting password can open only this page.
export default async function ChangePasswordPage() {
  if (!isPasswordAuth()) notFound();
  const me: MeView = await getMe();
  const first = me.mustChangePassword;

  return (
    <AuthFrame
      title={first ? 'Pick your own password' : 'Change password'}
      intro={first ? `Hi ${me.name}. You signed in with a starting password from the Admin. Pick your own to continue.` : 'This signs you out on your other devices.'}
    >
      <ChangePasswordForm first={first} />
      {first ? null : (
        <Link href="/" className="mt-4 inline-block text-[14px] text-muted underline">
          Back to Ops Hub
        </Link>
      )}
    </AuthFrame>
  );
}
