'use client';
import { PasswordInput } from '@/components/password-input';

/** The test site password, with the eye button. Same id and name as before. */
export function PasswordField() {
  return (
    <div className="mt-2">
      <PasswordInput id="staging-password" name="password" autoComplete="current-password" required autoFocus />
    </div>
  );
}
