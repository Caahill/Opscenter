// Keyrings for KMS_MODE=env: master keys from PII_KEYRING and VAULT_KEYRING (Hosting guide,
// "Env key mode"). Format: `v2:<base64 32 bytes>,v1:<base64 32 bytes>`. The first entry wraps new
// data keys; every entry can unwrap. Messages name the variable and entry, never a key value.
import { createHash } from 'node:crypto';

export interface KeyringEntry {
  version: string;
  key: Buffer;
}

export type KeyringVariable = 'PII_KEYRING' | 'VAULT_KEYRING';

const VERSION_RE = /^v[1-9][0-9]{0,5}$/;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Keys that are public: the fixed fakes the API tests and e2e stack derive from
 * `opshub-test-only:<label>` (apps/api/test/helpers.ts, apps/web/e2e/env.mts). A keyring holding one
 * of them protects nothing.
 */
const testOnlyKey = (label: string) => createHash('sha256').update(`opshub-test-only:${label}`).digest();
export const WELL_KNOWN_TEST_KEYS: readonly Buffer[] = ['pii', 'vault', 'pepper'].map(testOnlyKey);

/** True for keys anyone could guess: the published test fakes, or one byte repeated (all zeros). */
export function isWellKnownKey(key: Buffer): boolean {
  if (key.every((b) => b === key[0])) return true;
  return WELL_KNOWN_TEST_KEYS.some((k) => k.equals(key));
}

/** Parses a keyring. Returns the entries, or problems that never include key material. */
export function parseKeyring(name: KeyringVariable, raw: string | undefined): { entries: KeyringEntry[]; problems: string[] } {
  const problems: string[] = [];
  const entries: KeyringEntry[] = [];
  const value = (raw ?? '').trim();
  if (!value) return { entries, problems: [`${name} is required when KMS_MODE=env (pnpm keys:generate --railway)`] };

  const seen = new Set<string>();
  value.split(',').forEach((part, i) => {
    const n = i + 1;
    const trimmed = part.trim();
    const colon = trimmed.indexOf(':');
    if (colon < 0) {
      problems.push(`${name} entry ${n} must look like v1:<base64 key>`);
      return;
    }
    const version = trimmed.slice(0, colon).trim();
    const encoded = trimmed.slice(colon + 1).trim();
    if (!VERSION_RE.test(version)) {
      problems.push(`${name} entry ${n} has an invalid version (use v1, v2, ...)`);
      return;
    }
    if (seen.has(version)) problems.push(`${name} repeats version ${version}`);
    seen.add(version);
    const key = BASE64_RE.test(encoded) ? Buffer.from(encoded, 'base64') : Buffer.alloc(0);
    if (key.length !== 32) {
      problems.push(`${name} ${version} must be exactly 32 bytes, base64`);
      return;
    }
    if (isWellKnownKey(key)) {
      problems.push(`${name} ${version} is a well-known test or demo key; generate a fresh one`);
      return;
    }
    if (entries.some((e) => e.key.equals(key))) problems.push(`${name} ${version} repeats another key in the same keyring`);
    entries.push({ version, key });
  });
  return { entries, problems };
}

/**
 * Checks both keyrings together, as env.ts does at startup. `otherKeys` are keys the keyrings must
 * not reuse (the local dev keys, when set).
 */
export function checkKeyrings(
  pii: string | undefined,
  vault: string | undefined,
  otherKeys: Array<string | undefined> = [],
): Array<{ variable: KeyringVariable; message: string }> {
  const a = parseKeyring('PII_KEYRING', pii);
  const b = parseKeyring('VAULT_KEYRING', vault);
  const out = [
    ...a.problems.map((message) => ({ variable: 'PII_KEYRING' as const, message })),
    ...b.problems.map((message) => ({ variable: 'VAULT_KEYRING' as const, message })),
  ];
  for (const v of b.entries) {
    const shared = a.entries.find((p) => p.key.equals(v.key));
    if (shared) out.push({ variable: 'VAULT_KEYRING', message: `VAULT_KEYRING ${v.version} is the same key as PII_KEYRING ${shared.version}; the keyrings must share no key` });
  }
  const others = otherKeys.filter((k): k is string => !!k).map((k) => Buffer.from(k, 'base64'));
  for (const [variable, ring] of [['PII_KEYRING', a], ['VAULT_KEYRING', b]] as const) {
    for (const e of ring.entries) {
      if (others.some((o) => o.equals(e.key))) out.push({ variable, message: `${variable} ${e.version} reuses a local development key` });
    }
  }
  return out;
}
