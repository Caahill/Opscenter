import { Chip } from '@opshub/ui';
import { AuthFrame, AuthHelp } from '@/components/auth-frame';
import type { DevUserView } from '@opshub/shared';
import { isDevAuth, isPasswordAuth } from '@/lib/api';
import { gateHeaders, showDemoLabels } from '@/lib/staging-gate';
import { DevLogin } from './dev-login';
import { PasswordLogin } from './password-login';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

const ERRORS: Record<string, string> = {
  not_invited: 'Your Google account is not on the Ops Hub user list. Ask the Admin to invite you.',
  domain_not_allowed: 'Sign in with your SySpree Google Workspace account.',
  email_unverified: 'Your Google email address is not verified.',
  state_mismatch: 'The sign-in link expired. Please try again.',
  token_invalid: 'Google sign-in failed. Please try again.',
};

async function devUsers(): Promise<DevUserView[]> {
  const res = await fetch(`${API_URL}/api/v1/auth/dev/users`, { cache: 'no-store', headers: gateHeaders() }).catch(() => null);
  return res?.ok ? ((await res.json()) as DevUserView[]) : [];
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const dev = isDevAuth();
  const users = dev ? await devUsers() : [];

  const demo = showDemoLabels();
  return (
    <AuthFrame
      badge={demo ? 'Test site, demo data' : undefined}
      icon={dev ? 'users' : 'lock'}
      title={dev ? 'Choose your name' : 'Welcome to Ops Hub'}
      intro={
        dev
          ? demo
            ? 'This is the demo version with practice data. Please pick only the name you were given, and don’t enter real client details.'
            : 'Please pick only your own name.'
          : isPasswordAuth()
            ? 'Sign in with your work email and your Ops Hub password.'
            : 'Sign in with your SySpree Google Workspace account.'
      }
    >
      {error ? (
        <p role="alert" className="mb-4 rounded-lg border border-error/40 bg-error-soft px-4 py-3 text-[14.5px] text-error-ink">
          {ERRORS[error] ?? 'Sign-in failed. Please try again.'}
        </p>
      ) : null}
      {dev ? (
        <>
          {demo ? (
            <div className="mb-2 flex justify-end">
              <Chip tone="warning">Demo</Chip>
            </div>
          ) : null}
          {users.length > 0 ? (
            <DevLogin users={users} />
          ) : (
            <p className="text-[15px]">
              No users are available right now. Please try again in a minute, or tell the Ops Hub admin.
              <span className="mt-1 block text-[13px] text-muted">
                (For developers: is the API running on {API_URL}, and has <code className="font-mono">pnpm db:seed</code> run?)
              </span>
            </p>
          )}
        </>
      ) : isPasswordAuth() ? (
        <>
          <PasswordLogin />
          <AuthHelp>New here or forgot your password? Ask the Ops Hub Admin for a starting password.</AuthHelp>
        </>
      ) : (
        <a
          href="/api/v1/auth/google"
          className="flex min-h-11 items-center justify-center rounded-xl bg-primary px-[18px] py-3 text-button font-extrabold text-on-primary hover:bg-deep-panel"
        >
          Sign in with Google
        </a>
      )}
    </AuthFrame>
  );
}
