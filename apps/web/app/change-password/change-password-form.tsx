'use client';
import { PASSWORD_MIN_LENGTH } from '@opshub/shared';
import { Button } from '@opshub/ui';
import { PasswordInput } from '@/components/password-input';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { send } from '@/lib/client';

export function ChangePasswordForm({ first }: { first: boolean }) {
  const router = useRouter();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== repeat) return setError('The two new passwords are not the same.');
    setBusy(true);
    try {
      await send('POST', '/auth/password/change', { currentPassword, newPassword });
      setDone(true);
      router.push('/');
      router.refresh();
    } catch (err) {
      // API checks come as "field: message"; show just the message.
      const msg = err instanceof Error ? err.message.replace(/^[A-Za-z]+: /, '') : 'Could not change the password. Please try again.';
      setError(msg.charAt(0).toUpperCase() + msg.slice(1));
      setBusy(false);
    }
  }

  if (done) return <p className="text-[15px]">Password changed. Opening Ops Hub...</p>;

  return (
    <form onSubmit={submit} className="grid gap-4">
      <label className="grid gap-1.5 text-[14px] font-semibold">
        {first ? 'Starting password from the Admin' : 'Current password'}
        <PasswordInput autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} required autoFocus />
      </label>
      <label className="grid gap-1.5 text-[14px] font-semibold">
        New password
        <PasswordInput autoComplete="new-password" minLength={PASSWORD_MIN_LENGTH} value={newPassword} onChange={(e) => setNew(e.target.value)} required />
        <span className="text-[13px] font-normal text-muted">At least {PASSWORD_MIN_LENGTH} characters. A short sentence is easy to remember.</span>
      </label>
      <label className="grid gap-1.5 text-[14px] font-semibold">
        New password again
        <PasswordInput autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
      </label>
      {error ? (
        <p role="alert" className="text-[14px] text-error">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={busy}>
        {busy ? 'Saving...' : 'Save new password'}
      </Button>
    </form>
  );
}
