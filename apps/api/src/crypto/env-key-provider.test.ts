// KMS_MODE=env: keyrings from PII_KEYRING / VAULT_KEYRING, rotation by putting a new version first
// and re-wrapping stored data keys (Hosting guide, "Env key mode").
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Env } from '../config/env';
import { CryptoService } from './crypto.service';
import { EnvKeyProvider, LocalKeyProvider } from './key-providers';
import { checkKeyrings, parseKeyring, WELL_KNOWN_TEST_KEYS } from './keyring';
import { type EncryptedRow, rewrapTable, type RewrapTable } from './rewrap';

const key = () => randomBytes(32).toString('base64');
const keys = { piiV1: key(), piiV2: key(), vaultV1: key(), vaultV2: key() };
const pepper = { HASH_PEPPER: 'pepper-for-tests-only' };

const service = (pii: string, vault: string) => {
  const env = { PII_KEYRING: pii, VAULT_KEYRING: vault, ...pepper } as Env;
  return new CryptoService(new EnvKeyProvider(env), env);
};
const v1 = service(`v1:${keys.piiV1}`, `v1:${keys.vaultV1}`);
const v2 = service(`v2:${keys.piiV2},v1:${keys.piiV1}`, `v2:${keys.vaultV2},v1:${keys.vaultV1}`);
const v2Only = service(`v2:${keys.piiV2}`, `v2:${keys.vaultV2}`);

describe('EnvKeyProvider', () => {
  it('round-trips with the first version and records it in the key id', async () => {
    const sealed = await v1.encrypt('priya@demo.example.com', 'pii', 'contact:c1');
    expect(sealed.keyId).toBe('env:pii:v1');
    expect(Buffer.from(sealed.ciphertext).toString('utf8')).not.toContain('priya');
    expect(await v1.decrypt(sealed, 'contact:c1')).toBe('priya@demo.example.com');
    expect((await v1.encrypt('x', 'vault')).keyId).toBe('env:vault:v1');
  });

  it('encrypts with the new first version and still decrypts the old one', async () => {
    const old = await v1.encrypt('GSTIN 27AAAAA0000A1Z5', 'pii', 'client:c1');
    const fresh = await v2.encrypt('new value', 'pii');
    expect(fresh.keyId).toBe('env:pii:v2');
    expect(await v2.decrypt(old, 'client:c1')).toBe('GSTIN 27AAAAA0000A1Z5');
    // Columns without a keyId column pass the current key id; the stored version decides.
    expect(v2.keyIdFor('pii')).toBe('env:pii:v2');
    expect(await v2.decryptWith('pii', old.ciphertext, 'client:c1')).toBe('GSTIN 27AAAAA0000A1Z5');
    expect(v2.wrappedKeyId({ ciphertext: old.ciphertext, keyId: v2.keyIdFor('pii') })).toBe('env:pii:v1');
  });

  it('fails once the old version is removed, without leaking key material', async () => {
    const old = await v1.encrypt('secret', 'pii');
    const err = await v2Only.decrypt(old).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe('Key version v1 for pii is not in the keyring');
  });

  it('keeps PII and vault keyrings apart', async () => {
    const sealed = await v1.encrypt('Hunter2!', 'vault');
    await expect(v1.decrypt({ ...sealed, keyId: 'env:pii:v1' })).rejects.toThrow();
  });

  it('does not open values from another mode', async () => {
    const localEnv = { LOCAL_PII_KEY: key(), LOCAL_VAULT_KEY: key(), ...pepper } as Env;
    const local = await new CryptoService(new LocalKeyProvider(localEnv), localEnv).encrypt('x', 'pii');
    await expect(v1.decrypt(local)).rejects.toThrow();
  });

  it('refuses a bad keyring at construction', () => {
    expect(() => new EnvKeyProvider({ PII_KEYRING: 'v1:short', VAULT_KEYRING: `v1:${keys.vaultV1}` })).toThrow('PII_KEYRING v1 must be exactly 32 bytes');
  });
});

describe('parseKeyring / checkKeyrings', () => {
  const all = (pii: string | undefined, vault: string | undefined) => checkKeyrings(pii, vault).map((p) => `${p.variable}: ${p.message}`).join('\n');

  it('accepts one or more entries, first entry first', () => {
    const { entries, problems } = parseKeyring('PII_KEYRING', ` v3:${key()} , v1:${key()}`);
    expect(problems).toEqual([]);
    expect(entries.map((e) => e.version)).toEqual(['v3', 'v1']);
    expect(all(`v2:${keys.piiV2},v1:${keys.piiV1}`, `v1:${keys.vaultV1}`)).toBe('');
  });

  it.each([
    ['missing', undefined, 'PII_KEYRING is required when KMS_MODE=env'],
    ['no version', keys.piiV1, 'PII_KEYRING entry 1 must look like v1:<base64 key>'],
    ['bad version', `version1:${keys.piiV1}`, 'PII_KEYRING entry 1 has an invalid version'],
    ['short key', `v1:${randomBytes(16).toString('base64')}`, 'PII_KEYRING v1 must be exactly 32 bytes'],
    ['long key', `v1:${randomBytes(48).toString('base64')}`, 'PII_KEYRING v1 must be exactly 32 bytes'],
    ['not base64', `v1:${'!'.repeat(44)}`, 'PII_KEYRING v1 must be exactly 32 bytes'],
    ['repeated version', `v1:${keys.piiV1},v1:${keys.piiV2}`, 'PII_KEYRING repeats version v1'],
    ['repeated key', `v2:${keys.piiV1},v1:${keys.piiV1}`, 'PII_KEYRING v1 repeats another key'],
    ['all zeros', `v1:${Buffer.alloc(32).toString('base64')}`, 'PII_KEYRING v1 is a well-known test or demo key'],
    ['test fake', `v1:${WELL_KNOWN_TEST_KEYS[0]!.toString('base64')}`, 'PII_KEYRING v1 is a well-known test or demo key'],
  ])('rejects %s', (_label, pii, message) => {
    const out = all(pii, `v1:${keys.vaultV1}`);
    expect(out).toContain(message);
    for (const k of Object.values(keys)) expect(out).not.toContain(k);
  });

  it('rejects a key shared between the keyrings', () => {
    const out = all(`v2:${keys.piiV2},v1:${keys.piiV1}`, `v1:${keys.piiV1}`);
    expect(out).toContain('VAULT_KEYRING: VAULT_KEYRING v1 is the same key as PII_KEYRING v1');
    expect(out).not.toContain(keys.piiV1);
  });

  it('rejects reuse of a local development key', () => {
    expect(checkKeyrings(`v1:${keys.piiV1}`, `v1:${keys.vaultV1}`, [keys.piiV1]).map((p) => p.message)).toEqual(['PII_KEYRING v1 reuses a local development key']);
  });
});

/** An in-memory table, standing in for Prisma, with the same compare-before-write rule. */
function memoryTable(name: string, purpose: 'pii' | 'vault', rows: EncryptedRow[]): RewrapTable & { rows: EncryptedRow[] } {
  return {
    name,
    purpose,
    rows,
    page: async (after, take) => rows.filter((r) => after === null || r.id > after).slice(0, take),
    update: async (before, values, keyId) => {
      const row = rows.find((r) => r.id === before.id)!;
      const unchanged = Object.entries(before.values).every(([f, v]) => (v === null ? row.values[f] === null : Buffer.from(v).equals(Buffer.from(row.values[f]!))));
      if (!unchanged || row.keyId !== before.keyId) return false;
      Object.assign(row.values, values);
      if (keyId) row.keyId = keyId;
      return true;
    },
  };
}

describe('rewrap', () => {
  it('moves data keys to the new version without changing the data', async () => {
    const contacts = [];
    for (const id of ['c1', 'c2', 'c3']) {
      const aad = `contact:${id}`;
      const name = await v1.encrypt(`Name ${id}`, 'pii', aad);
      const email = id === 'c2' ? null : await v1.encrypt(`${id}@demo.example.com`, 'pii', aad);
      contacts.push({ id, keyId: name.keyId, values: { nameEnc: name.ciphertext, emailEnc: email?.ciphertext ?? null } });
    }
    const already = await v2.encrypt('Name c4', 'pii', 'contact:c4');
    contacts.push({ id: 'c4', keyId: already.keyId, values: { nameEnc: already.ciphertext, emailEnc: null } });
    const table = memoryTable('Contact', 'pii', contacts);
    const leaves = memoryTable('Leave.reasonEnc', 'pii', [{ id: 'l1', values: { reasonEnc: (await v1.encrypt('Family', 'pii', 'leave:l1')).ciphertext } }]);

    expect(await rewrapTable(table, v2, { write: false })).toEqual({ table: 'Contact', values: 6, rewrapped: 0, remaining: 5, failed: 0 });
    const bodyBefore = Buffer.from(table.rows[0]!.values.nameEnc!).subarray(-20);

    expect(await rewrapTable(table, v2, { write: true, pageSize: 2 })).toEqual({ table: 'Contact', values: 6, rewrapped: 5, remaining: 0, failed: 0 });
    expect(await rewrapTable(leaves, v2, { write: true })).toMatchObject({ rewrapped: 1, remaining: 0 });
    expect(await rewrapTable(table, v2, { write: false })).toMatchObject({ remaining: 0 });

    // Same encrypted value, new wrapped key; the keyId column follows.
    expect(Buffer.from(table.rows[0]!.values.nameEnc!).subarray(-20).equals(bodyBefore)).toBe(true);
    expect(table.rows.map((r) => r.keyId)).toEqual(['env:pii:v2', 'env:pii:v2', 'env:pii:v2', 'env:pii:v2']);
    for (const r of table.rows) expect(await v2Only.decrypt({ ciphertext: r.values.nameEnc!, keyId: r.keyId! }, `contact:${r.id}`)).toBe(`Name ${r.id}`);
    expect(await v2Only.decrypt({ ciphertext: table.rows[0]!.values.emailEnc!, keyId: 'env:pii:v2' }, 'contact:c1')).toBe('c1@demo.example.com');
    expect(await v2Only.decryptWith('pii', leaves.rows[0]!.values.reasonEnc!, 'leave:l1')).toBe('Family');
  });

  it('counts values it cannot move and leaves them alone', async () => {
    const orphan = await service(`v9:${key()}`, `v9:${key()}`).encrypt('lost', 'vault');
    const table = memoryTable('Credential', 'vault', [{ id: 'k1', keyId: orphan.keyId, values: { secretEnc: orphan.ciphertext } }]);
    expect(await rewrapTable(table, v2, { write: true })).toEqual({ table: 'Credential', values: 1, rewrapped: 0, remaining: 1, failed: 1 });
    expect(table.rows[0]!.keyId).toBe('env:vault:v9');
  });

  it('skips a row that changed while it was being re-wrapped', async () => {
    const sealed = await v1.encrypt('a', 'pii');
    const table = memoryTable('Client.taxIdEnc', 'pii', [{ id: 'x', values: { taxIdEnc: sealed.ciphertext } }]);
    const page = table.page;
    table.page = async (after, take) => {
      const rows = (await page(after, take)).map((r) => ({ ...r, values: { ...r.values } }));
      table.rows[0]!.values.taxIdEnc = (await v2.encrypt('b', 'pii')).ciphertext;
      return rows;
    };
    expect(await rewrapTable(table, v2, { write: true })).toMatchObject({ rewrapped: 0, remaining: 1 });
    expect(await v2.decryptWith('pii', table.rows[0]!.values.taxIdEnc!)).toBe('b');
  });

  it('needs KMS_MODE=env', async () => {
    const localEnv = { LOCAL_PII_KEY: key(), LOCAL_VAULT_KEY: key(), ...pepper } as Env;
    const local = new CryptoService(new LocalKeyProvider(localEnv), localEnv);
    await expect(local.rewrap(await local.encrypt('x', 'pii'))).rejects.toThrow('Re-wrapping needs KMS_MODE=env');
  });
});
