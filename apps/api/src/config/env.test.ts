// APP_ENV rules: staging (the demo site) may use local keys, fakes, dev login and file mail behind
// STAGING_PASSWORD; production keeps every check, and a deployed build must say which it is.
import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isDevAuth, isStaging, loadEnv } from './env';

const k = () => randomBytes(32).toString('base64');

/** A deployed environment that uses everything staging is allowed and production is not. */
const demoSite = (over: Record<string, string | undefined> = {}) => ({
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://example.com/opshub',
  KMS_MODE: 'local',
  LOCAL_PII_KEY: k(),
  LOCAL_VAULT_KEY: k(),
  HASH_PEPPER: k(),
  STORAGE_DRIVER: 's3',
  S3_ENDPOINT: 'https://storage.example.com',
  PUSH_VAPID_PUBLIC_KEY: 'pub',
  PUSH_VAPID_PRIVATE_KEY: 'priv',
  AUTH_MODE: 'dev',
  GMAIL_MODE: 'fake',
  WHATSAPP_MODE: 'fake',
  AI_MODE: 'fake',
  MAIL_MODE: 'file',
  ...over,
});

const problems = (source: Record<string, string | undefined>) => {
  try {
    loadEnv(source as NodeJS.ProcessEnv);
    return '';
  } catch (err) {
    return (err as Error).message;
  }
};

describe('APP_ENV', () => {
  it('is required when NODE_ENV=production', () => {
    expect(problems(demoSite({ APP_ENV: undefined }))).toContain('APP_ENV: required when NODE_ENV=production');
  });

  it('treats a blank value as unset', () => {
    expect(problems(demoSite({ APP_ENV: '' }))).toContain('APP_ENV: required');
  });

  it('without it, every production check still applies', () => {
    const msg = problems(demoSite({ APP_ENV: undefined }));
    for (const key of ['MAIL_MODE', 'GMAIL_MODE', 'WHATSAPP_MODE', 'AI_MODE', 'AUTH_MODE', 'KMS_MODE']) expect(msg).toContain(`${key}:`);
  });
});

describe('APP_ENV=staging', () => {
  const password = 'a-long-staging-password';

  it('allows local keys, fakes, dev login and file mail behind the password', () => {
    const env = loadEnv(demoSite({ APP_ENV: 'staging', STAGING_PASSWORD: password }) as NodeJS.ProcessEnv);
    expect(isStaging(env)).toBe(true);
    expect(isDevAuth(env)).toBe(true);
  });

  it('needs STAGING_PASSWORD of at least 16 characters', () => {
    expect(problems(demoSite({ APP_ENV: 'staging' }))).toContain('STAGING_PASSWORD: required on staging');
    expect(problems(demoSite({ APP_ENV: 'staging', STAGING_PASSWORD: 'short' }))).toContain('STAGING_PASSWORD');
  });

  it('still refuses local file storage and missing push keys', () => {
    const msg = problems(demoSite({ APP_ENV: 'staging', STAGING_PASSWORD: password, STORAGE_DRIVER: 'fs', PUSH_VAPID_PUBLIC_KEY: undefined }));
    expect(msg).toContain('STORAGE_DRIVER: local file storage is not allowed');
    expect(msg).toContain('PUSH_VAPID_PUBLIC_KEY');
  });
});

describe('APP_ENV=production keeps every check', () => {
  const msg = problems(demoSite({ APP_ENV: 'production', STAGING_PASSWORD: 'a-long-staging-password' }));
  it.each([
    ['MAIL_MODE', 'email must go out over SMTP in production'],
    ['GMAIL_MODE', 'fakes are not allowed in production'],
    ['WHATSAPP_MODE', 'fakes are not allowed in production'],
    ['AI_MODE', 'fakes are not allowed in production'],
    ['AUTH_MODE', 'dev login is not allowed in production'],
    ['KMS_MODE', 'local keys are not allowed in production'],
  ])('%s', (key, message) => {
    expect(msg).toContain(`${key}: ${message}`);
  });

  it('accepts WhatsApp off (not set up yet), but never fake', () => {
    expect(problems(demoSite({ APP_ENV: 'production', WHATSAPP_MODE: 'off' }))).not.toContain('WHATSAPP_MODE');
  });

  it('has no dev login even if AUTH_MODE slipped through', () => {
    const env = loadEnv({ ...demoSite({ APP_ENV: 'production' }), NODE_ENV: 'development' } as NodeJS.ProcessEnv);
    expect(isDevAuth({ ...env, NODE_ENV: 'production' })).toBe(false);
  });

  it('errors name variables, never values', () => {
    const secret = 'a-long-staging-password';
    expect(problems(demoSite({ APP_ENV: 'staging', STAGING_PASSWORD: secret, STORAGE_DRIVER: 'fs' }))).not.toContain(secret);
  });
});

describe('PORT', () => {
  it('comes from the platform when set', () => {
    expect(loadEnv(demoSite({ APP_ENV: 'staging', STAGING_PASSWORD: 'a-long-staging-password', PORT: '8080' }) as NodeJS.ProcessEnv).PORT).toBe(8080);
  });
});

describe('KMS_MODE=env', () => {
  /** A production deployment with every check satisfied, using env keyrings. */
  const production = (over: Record<string, string | undefined> = {}) =>
    demoSite({
      APP_ENV: 'production',
      KMS_MODE: 'env',
      LOCAL_PII_KEY: undefined,
      LOCAL_VAULT_KEY: undefined,
      PII_KEYRING: `v2:${k()},v1:${k()}`,
      VAULT_KEYRING: `v1:${k()}`,
      AUTH_MODE: 'google',
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
      GOOGLE_ALLOWED_DOMAINS: 'syspree.example',
      GMAIL_MODE: 'live',
      GMAIL_PUBSUB_TOPIC: 'projects/p/topics/t',
      GMAIL_PUBSUB_SERVICE_ACCOUNT: 'push@example.com',
      WHATSAPP_MODE: 'live',
      WHATSAPP_PHONE_NUMBER_ID: '1',
      WHATSAPP_ACCESS_TOKEN: 'token',
      WHATSAPP_APP_SECRET: 'secret',
      WHATSAPP_VERIFY_TOKEN: 'verify',
      AI_MODE: 'live',
      ANTHROPIC_API_KEY: 'test-key',
      MAIL_MODE: 'smtp',
      ...over,
    });

  it('is accepted in production', () => {
    expect(problems(production())).toBe('');
    expect(loadEnv(production() as NodeJS.ProcessEnv).KMS_MODE).toBe('env');
  });

  it('accepts AI off in production, without an Anthropic key', () => {
    expect(problems(production({ AI_MODE: 'off', ANTHROPIC_API_KEY: undefined }))).toBe('');
    expect(problems(production({ AI_MODE: 'live', ANTHROPIC_API_KEY: undefined }))).toContain('ANTHROPIC_API_KEY');
  });

  it('accepts password sign-in in production, without Google sign-in settings', () => {
    expect(problems(production({ AUTH_MODE: 'password', GOOGLE_ALLOWED_DOMAINS: undefined }))).toBe('');
  });

  it('production still refuses KMS_MODE=local', () => {
    expect(problems(production({ KMS_MODE: 'local', LOCAL_PII_KEY: k(), LOCAL_VAULT_KEY: k() }))).toContain('KMS_MODE: local keys are not allowed in production');
  });

  it('still needs HASH_PEPPER', () => {
    expect(problems(production({ HASH_PEPPER: undefined }))).toContain('HASH_PEPPER');
  });

  it('needs both keyrings', () => {
    const msg = problems(production({ PII_KEYRING: undefined, VAULT_KEYRING: '' }));
    expect(msg).toContain('PII_KEYRING: PII_KEYRING is required when KMS_MODE=env');
    expect(msg).toContain('VAULT_KEYRING: VAULT_KEYRING is required when KMS_MODE=env');
  });

  it('rejects bad keyrings, naming the variable and never printing a key', () => {
    const shared = k();
    const short = randomBytes(31).toString('base64');
    const testFake = createHash('sha256').update('opshub-test-only:pii').digest('base64');
    const cases: Array<[Record<string, string>, string, string[]]> = [
      [{ PII_KEYRING: `v1:${short}` }, 'PII_KEYRING: PII_KEYRING v1 must be exactly 32 bytes', [short]],
      [{ PII_KEYRING: `v1:${shared}`, VAULT_KEYRING: `v1:${shared}` }, 'VAULT_KEYRING: VAULT_KEYRING v1 is the same key as PII_KEYRING v1', [shared]],
      [{ VAULT_KEYRING: `v1:${shared},v1:${short}` }, 'VAULT_KEYRING: VAULT_KEYRING repeats version v1', [shared, short]],
      [{ PII_KEYRING: `v1:${testFake}` }, 'PII_KEYRING: PII_KEYRING v1 is a well-known test or demo key', [testFake]],
    ];
    for (const [over, message, secrets] of cases) {
      const msg = problems(production(over));
      expect(msg).toContain(message);
      for (const secret of secrets) expect(msg).not.toContain(secret);
    }
  });
});
