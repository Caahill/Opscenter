import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { DecryptCommand, GenerateDataKeyCommand, KMSClient } from '@aws-sdk/client-kms';
import type { Env } from '../config/env';
import { type KeyringEntry, parseKeyring } from './keyring';

/** PII (contacts, messages, tax ids, leave reasons) and the credential vault use separate keys. */
export type KeyPurpose = 'pii' | 'vault';

export interface DataKey {
  plaintext: Buffer;
  wrapped: Buffer;
  keyId: string;
}

export interface KeyProvider {
  generateDataKey(purpose: KeyPurpose): Promise<DataKey>;
  unwrap(wrapped: Buffer, keyId: string): Promise<Buffer>;
  keyIdFor(purpose: KeyPurpose): string;
  /**
   * Keyring providers only (KMS_MODE=env): the key id that actually wrapped this data key, and a
   * re-wrap under the current version (null when it is already current). Data is not re-encrypted.
   */
  wrappedKeyId?(wrapped: Buffer, keyId: string): string;
  rewrap?(wrapped: Buffer, keyId: string): Promise<DataKey | null>;
}

/** Local development only: key-encryption keys come from .env (KMS_MODE=local). */
export class LocalKeyProvider implements KeyProvider {
  private readonly keks: Record<string, Buffer>;

  constructor(env: Pick<Env, 'LOCAL_PII_KEY' | 'LOCAL_VAULT_KEY'>) {
    this.keks = {
      'local:pii': Buffer.from(env.LOCAL_PII_KEY ?? '', 'base64'),
      'local:vault': Buffer.from(env.LOCAL_VAULT_KEY ?? '', 'base64'),
    };
  }

  async generateDataKey(purpose: KeyPurpose): Promise<DataKey> {
    const keyId = `local:${purpose}`;
    const plaintext = randomBytes(32);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.kek(keyId), iv);
    const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return { plaintext, wrapped: Buffer.concat([iv, cipher.getAuthTag(), ct]), keyId };
  }

  async unwrap(wrapped: Buffer, keyId: string): Promise<Buffer> {
    const decipher = createDecipheriv('aes-256-gcm', this.kek(keyId), wrapped.subarray(0, 12));
    decipher.setAuthTag(wrapped.subarray(12, 28));
    return Buffer.concat([decipher.update(wrapped.subarray(28)), decipher.final()]);
  }

  keyIdFor(purpose: KeyPurpose): string {
    return `local:${purpose}`;
  }

  private kek(keyId: string): Buffer {
    const key = this.keks[keyId];
    if (!key || key.length !== 32) throw new Error(`Unknown local key ${keyId}`);
    return key;
  }
}

/**
 * Production on Railway (KMS_MODE=env): master keys from PII_KEYRING / VAULT_KEYRING. The first entry
 * wraps new data keys; every entry unwraps. Key ids are `env:<purpose>:<version>`.
 *
 * The wrapped data key records its own version, so values in columns without a keyId column
 * (Client.taxIdEnc, Leave.reasonEnc, ...) stay readable after rotation.
 * Wrapped layout: [u8 version length][version ascii][iv 12][tag 16][wrapped key 32], with the
 * key id as associated data so a PII-wrapped key never opens under the vault keyring.
 */
export class EnvKeyProvider implements KeyProvider {
  private readonly rings: Record<KeyPurpose, KeyringEntry[]>;

  constructor(env: Pick<Env, 'PII_KEYRING' | 'VAULT_KEYRING'>) {
    const pii = parseKeyring('PII_KEYRING', env.PII_KEYRING);
    const vault = parseKeyring('VAULT_KEYRING', env.VAULT_KEYRING);
    const problems = [...pii.problems, ...vault.problems];
    if (problems.length) throw new Error(`Invalid keyring:\n  ${problems.join('\n  ')}`);
    this.rings = { pii: pii.entries, vault: vault.entries };
  }

  keyIdFor(purpose: KeyPurpose): string {
    return `env:${purpose}:${this.rings[purpose][0]!.version}`;
  }

  async generateDataKey(purpose: KeyPurpose): Promise<DataKey> {
    const plaintext = randomBytes(32);
    return { plaintext, ...this.wrap(purpose, this.rings[purpose][0]!, plaintext) };
  }

  async unwrap(wrapped: Buffer, keyId: string): Promise<Buffer> {
    const purpose = purposeOf(keyId);
    const { version, rest } = splitVersion(wrapped);
    const entry = this.rings[purpose].find((e) => e.version === version);
    if (!entry) throw new Error(`Key version ${version} for ${purpose} is not in the keyring`);
    const decipher = createDecipheriv('aes-256-gcm', entry.key, rest.subarray(0, 12));
    decipher.setAAD(Buffer.from(`env:${purpose}:${version}`));
    decipher.setAuthTag(rest.subarray(12, 28));
    return Buffer.concat([decipher.update(rest.subarray(28)), decipher.final()]);
  }

  wrappedKeyId(wrapped: Buffer, keyId: string): string {
    return `env:${purposeOf(keyId)}:${splitVersion(wrapped).version}`;
  }

  async rewrap(wrapped: Buffer, keyId: string): Promise<DataKey | null> {
    const purpose = purposeOf(keyId);
    if (this.wrappedKeyId(wrapped, keyId) === this.keyIdFor(purpose)) return null;
    const plaintext = await this.unwrap(wrapped, keyId);
    return { plaintext, ...this.wrap(purpose, this.rings[purpose][0]!, plaintext) };
  }

  private wrap(purpose: KeyPurpose, entry: KeyringEntry, plaintext: Buffer): { wrapped: Buffer; keyId: string } {
    const keyId = `env:${purpose}:${entry.version}`;
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', entry.key, iv);
    cipher.setAAD(Buffer.from(keyId));
    const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const version = Buffer.from(entry.version, 'ascii');
    return { wrapped: Buffer.concat([Buffer.from([version.length]), version, iv, cipher.getAuthTag(), ct]), keyId };
  }
}

function purposeOf(keyId: string): KeyPurpose {
  const [mode, purpose] = keyId.split(':');
  if (mode !== 'env' || (purpose !== 'pii' && purpose !== 'vault')) throw new Error('Key id is not from the env keyring');
  return purpose;
}

function splitVersion(wrapped: Buffer): { version: string; rest: Buffer } {
  const len = wrapped.readUInt8(0);
  if (len === 0 || wrapped.length < 1 + len + 28) throw new Error('Malformed wrapped key');
  return { version: wrapped.subarray(1, 1 + len).toString('ascii'), rest: wrapped.subarray(1 + len) };
}

/** Staging and production: data keys generated and unwrapped by AWS KMS (Hosting guide 3, 4). */
export class AwsKmsKeyProvider implements KeyProvider {
  constructor(
    private readonly env: Pick<Env, 'KMS_PII_KEY_ID' | 'KMS_VAULT_KEY_ID'>,
    private readonly kms: Pick<KMSClient, 'send'>,
  ) {}

  keyIdFor(purpose: KeyPurpose): string {
    const keyId = purpose === 'pii' ? this.env.KMS_PII_KEY_ID : this.env.KMS_VAULT_KEY_ID;
    if (!keyId) throw new Error(`KMS key id for ${purpose} is not configured`);
    return keyId;
  }

  async generateDataKey(purpose: KeyPurpose): Promise<DataKey> {
    const keyId = this.keyIdFor(purpose);
    const out = await this.kms.send(new GenerateDataKeyCommand({ KeyId: keyId, KeySpec: 'AES_256' }));
    if (!out.Plaintext || !out.CiphertextBlob) throw new Error('KMS returned no data key');
    return { plaintext: Buffer.from(out.Plaintext), wrapped: Buffer.from(out.CiphertextBlob), keyId };
  }

  async unwrap(wrapped: Buffer, keyId: string): Promise<Buffer> {
    const out = await this.kms.send(new DecryptCommand({ CiphertextBlob: wrapped, KeyId: keyId }));
    if (!out.Plaintext) throw new Error('KMS returned no plaintext');
    return Buffer.from(out.Plaintext);
  }
}

export function createKeyProvider(env: Env): KeyProvider {
  if (env.KMS_MODE === 'aws') {
    return new AwsKmsKeyProvider(env, new KMSClient({ region: env.AWS_REGION }));
  }
  if (env.KMS_MODE === 'env') return new EnvKeyProvider(env);
  return new LocalKeyProvider(env);
}
