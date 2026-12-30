import { Button, Label } from '@opshub/ui';
import { AuthFrame, AuthHelp } from '@/components/auth-frame';
import { notFound } from 'next/navigation';
import { isStaging, safeNext } from '@/lib/staging-gate';
import { PasswordField } from './password-field';

export default async function GatePage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  if (!isStaging()) notFound();
  const { next, error } = await searchParams;
  return (
    <AuthFrame badge="Test site, demo data" title="Welcome to the test site" intro="This is the practice copy of Ops Hub, with demo data only. Type the test site password your team gave you.">
      {error ? (
        <p role="alert" className="mb-4 rounded-lg border border-error/40 bg-error-soft px-4 py-3 text-[14.5px] text-error-ink">
          That password is not right. Try again.
        </p>
      ) : null}
      <form method="post" action="/gate/unlock">
        <input type="hidden" name="next" value={safeNext(next)} />
        <label htmlFor="staging-password">
          <Label>Test site password</Label>
        </label>
        <PasswordField />
        <Button type="submit" className="mt-4 w-full rounded-xl px-[18px]">
          Continue →
        </Button>
      </form>
      <AuthHelp>Don&apos;t have the password? Ask your team leader or the Ops Hub Admin.</AuthHelp>
    </AuthFrame>
  );
}
