// Key rotation for KMS_MODE=env (Hosting guide, "Env key mode"): re-wraps each stored data key under
// the first keyring version. Values are never decrypted or re-encrypted, only their data keys are.
// Every column in this file uses CryptoService's envelope format, so a pure re-wrap works for all.
import type { PrismaClient } from '@opshub/db';
import type { CryptoService } from './crypto.service';
import type { KeyPurpose } from './key-providers';

export interface EncryptedRow {
  id: string;
  values: Record<string, Uint8Array | null>;
  /** Tables with their own keyId column (Contact, Credential). */
  keyId?: string;
}

export interface RewrapTable {
  name: string;
  purpose: KeyPurpose;
  /** Rows after `afterId` in id order. */
  page(afterId: string | null, take: number): Promise<EncryptedRow[]>;
  /**
   * Writes the re-wrapped values only if the row still holds what was read (a concurrent edit wins;
   * the app wrote that edit under the current version anyway). Returns false when skipped.
   */
  update(before: EncryptedRow, values: Record<string, Uint8Array<ArrayBuffer>>, keyId?: string): Promise<boolean>;
}

export interface TableReport {
  table: string;
  values: number;
  rewrapped: number;
  /** Values on an old version: after a rewrap pass, the ones that could not be moved. */
  remaining: number;
  /** Values that could not be read or re-wrapped; on a rewrap pass also counted in `remaining`. */
  failed: number;
}

/**
 * One pass over a table. `write: false` only counts values not on the current version.
 * Failures (a version no longer in the keyring, a malformed value) are counted, never logged with
 * content.
 */
export async function rewrapTable(table: RewrapTable, crypto: CryptoService, opts: { write: boolean; pageSize?: number }): Promise<TableReport> {
  const current = crypto.keyIdFor(table.purpose);
  const report: TableReport = { table: table.name, values: 0, rewrapped: 0, remaining: 0, failed: 0 };
  let after: string | null = null;
  for (;;) {
    const rows = await table.page(after, opts.pageSize ?? 200);
    if (rows.length === 0) break;
    after = rows[rows.length - 1]!.id;
    for (const row of rows) {
      const keyId = row.keyId ?? current;
      const next: Record<string, Uint8Array<ArrayBuffer>> = {};
      let old = 0;
      for (const [field, ciphertext] of Object.entries(row.values)) {
        if (!ciphertext) continue;
        report.values++;
        try {
          if (crypto.wrappedKeyId({ ciphertext, keyId }) === current) continue;
          old++;
          if (!opts.write) continue;
          const sealed = await crypto.rewrap({ ciphertext, keyId });
          if (sealed) next[field] = sealed.ciphertext;
        } catch {
          report.failed++;
        }
      }
      const moved = Object.keys(next).length;
      // The keyId column only moves when every value in the row is on the current version.
      const newKeyId = row.keyId !== undefined && row.keyId !== current && moved === old ? current : undefined;
      if (!opts.write || (moved === 0 && !newKeyId)) {
        report.remaining += old;
        continue;
      }
      const written = await table.update(row, next, newKeyId);
      if (written) {
        report.rewrapped += moved;
        report.remaining += old - moved;
      } else {
        report.remaining += old;
      }
    }
  }
  return report;
}

export async function rewrapAll(tables: RewrapTable[], crypto: CryptoService, opts: { write: boolean; pageSize?: number }): Promise<TableReport[]> {
  const out: TableReport[] = [];
  for (const table of tables) out.push(await rewrapTable(table, crypto, opts));
  return out;
}

type Bytes = Uint8Array<ArrayBuffer>;

/** Every column CryptoService encrypts (schema.prisma: the `*Enc` Bytes columns). */
export function prismaTables(prisma: PrismaClient): RewrapTable[] {
  const after = (id: string | null) => (id ? { id: { gt: id } } : {});
  const asValues = (r: Record<string, unknown>, fields: string[]) =>
    Object.fromEntries(fields.map((f) => [f, (r[f] as Bytes | null) ?? null]));
  // Unchanged values must match what was read; Prisma compares Bytes by value.
  const same = (row: EncryptedRow) => Object.fromEntries(Object.entries(row.values).map(([f, v]) => [f, v === null ? null : { equals: v }]));

  return [
    {
      name: 'Client.taxIdEnc',
      purpose: 'pii',
      page: async (id, take) =>
        (await prisma.client.findMany({ where: { ...after(id), taxIdEnc: { not: null } }, orderBy: { id: 'asc' }, take, select: { id: true, taxIdEnc: true } })).map((r) => ({ id: r.id, values: asValues(r, ['taxIdEnc']) })),
      update: async (row, values) => (await prisma.client.updateMany({ where: { id: row.id, ...same(row) }, data: values })).count === 1,
    },
    {
      name: 'Client.billingAddressEnc',
      purpose: 'pii',
      page: async (id, take) =>
        (await prisma.client.findMany({ where: { ...after(id), billingAddressEnc: { not: null } }, orderBy: { id: 'asc' }, take, select: { id: true, billingAddressEnc: true } })).map((r) => ({
          id: r.id,
          values: asValues(r, ['billingAddressEnc']),
        })),
      update: async (row, values) => (await prisma.client.updateMany({ where: { id: row.id, ...same(row) }, data: values })).count === 1,
    },
    {
      name: 'Contact',
      purpose: 'pii',
      page: async (id, take) =>
        (await prisma.contact.findMany({ where: after(id), orderBy: { id: 'asc' }, take, select: { id: true, keyId: true, nameEnc: true, emailEnc: true, phoneEnc: true } })).map((r) => ({
          id: r.id,
          keyId: r.keyId,
          values: asValues(r, ['nameEnc', 'emailEnc', 'phoneEnc']),
        })),
      update: async (row, values, keyId) =>
        (await prisma.contact.updateMany({ where: { id: row.id, keyId: row.keyId, ...same(row) }, data: { ...values, ...(keyId ? { keyId } : {}) } })).count === 1,
    },
    {
      name: 'Candidate',
      purpose: 'pii',
      page: async (id, take) =>
        (await prisma.candidate.findMany({ where: after(id), orderBy: { id: 'asc' }, take, select: { id: true, keyId: true, emailEnc: true, phoneEnc: true } })).map((r) => ({
          id: r.id,
          keyId: r.keyId,
          values: asValues(r, ['emailEnc', 'phoneEnc']),
        })),
      update: async (row, values, keyId) =>
        (await prisma.candidate.updateMany({ where: { id: row.id, keyId: row.keyId, ...same(row) }, data: { ...values, ...(keyId ? { keyId } : {}) } })).count === 1,
    },
    {
      name: 'Credential',
      purpose: 'vault',
      page: async (id, take) =>
        (await prisma.credential.findMany({ where: after(id), orderBy: { id: 'asc' }, take, select: { id: true, keyId: true, secretEnc: true } })).map((r) => ({ id: r.id, keyId: r.keyId, values: asValues(r, ['secretEnc']) })),
      update: async (row, values, keyId) =>
        (await prisma.credential.updateMany({ where: { id: row.id, keyId: row.keyId, ...same(row) }, data: { ...values, ...(keyId ? { keyId } : {}) } })).count === 1,
    },
    {
      name: 'Communication',
      purpose: 'pii',
      page: async (id, take) =>
        (await prisma.communication.findMany({ where: after(id), orderBy: { id: 'asc' }, take, select: { id: true, fromEnc: true, toEnc: true, ccEnc: true, bodyEnc: true } })).map((r) => ({
          id: r.id,
          values: asValues(r, ['fromEnc', 'toEnc', 'ccEnc', 'bodyEnc']),
        })),
      update: async (row, values) => (await prisma.communication.updateMany({ where: { id: row.id, ...same(row) }, data: values })).count === 1,
    },
    {
      name: 'Leave.reasonEnc',
      purpose: 'pii',
      page: async (id, take) =>
        (await prisma.leave.findMany({ where: { ...after(id), reasonEnc: { not: null } }, orderBy: { id: 'asc' }, take, select: { id: true, reasonEnc: true } })).map((r) => ({ id: r.id, values: asValues(r, ['reasonEnc']) })),
      update: async (row, values) => (await prisma.leave.updateMany({ where: { id: row.id, ...same(row) }, data: values })).count === 1,
    },
    {
      name: 'Mailbox.oauthEnc',
      purpose: 'vault',
      page: async (id, take) =>
        (await prisma.mailbox.findMany({ where: after(id), orderBy: { id: 'asc' }, take, select: { id: true, oauthEnc: true } })).map((r) => ({ id: r.id, values: asValues(r, ['oauthEnc']) })),
      update: async (row, values) => (await prisma.mailbox.updateMany({ where: { id: row.id, ...same(row) }, data: values })).count === 1,
    },
    {
      name: 'WebhookEvent.payloadEnc',
      purpose: 'pii',
      page: async (id, take) =>
        (await prisma.webhookEvent.findMany({ where: after(id), orderBy: { id: 'asc' }, take, select: { id: true, payloadEnc: true } })).map((r) => ({ id: r.id, values: asValues(r, ['payloadEnc']) })),
      update: async (row, values) => (await prisma.webhookEvent.updateMany({ where: { id: row.id, ...same(row) }, data: values })).count === 1,
    },
  ];
}
