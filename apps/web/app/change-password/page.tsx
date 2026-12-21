import type { MeView } from '@opshub/shared';
import { Card } from '@opshub/ui';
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
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-4 py-12">
      <h1 className="font-display text-[30px] font-[650] leading-tight tracking-[-0.035em]">{first ? 'Pick your own password' : 'Change password'}</h1>
      <p className="mt-2 text-muted">
        {first
          ? `Hi ${me.name}. You signed in with a starting password from the Admin. Pick your own to continue.`
          : 'This signs you out on your other devices.'}
      </p>
      <Card className="mt-6">
        <ChangePasswordForm first={first} />
      </Card>
      {first ? null : (
        <Link href="/" className="mt-4 text-[14px] text-muted underline">
          Back to Ops Hub
        </Link>
      )}
    </main>
  );
}
