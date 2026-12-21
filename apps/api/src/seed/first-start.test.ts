import { describe, expect, it } from 'vitest';
import { firstAdminProblem } from './first-start';

const env = { GOOGLE_ALLOWED_DOMAINS: ['syspreedigital.com', 'syspreesolutions.com'] };

describe('first Admin settings (production first start)', () => {
  it('accepts a staff email on an allowed domain with a name', () => {
    expect(firstAdminProblem(env, 'Owner@SySpreeDigital.com', 'Owner Name')).toBeNull();
  });
  it('names what is missing or wrong, without echoing the value', () => {
    expect(firstAdminProblem(env, undefined, 'x')).toBe('FIRST_ADMIN_EMAIL is not set');
    expect(firstAdminProblem(env, 'not-an-email', 'x')).toBe('FIRST_ADMIN_EMAIL is not an email address');
    const other = firstAdminProblem(env, 'someone@example.com', 'x');
    expect(other).toContain('GOOGLE_ALLOWED_DOMAINS');
    expect(other).not.toContain('example.com');
    expect(firstAdminProblem(env, 'a@syspreedigital.com', '  ')).toBe('FIRST_ADMIN_NAME is not set');
  });
});
