// Merge duplicate clients (PRD 1.2): the ClickUp import made one client from a website and another
// from a company name for the same business. Admin only.
import { z } from 'zod';
import type { ClientStatus } from './enums';

export const MergeClientsInput = z
  .object({ keepId: z.string().min(1).max(64), removeId: z.string().min(1).max(64) })
  .refine((v) => v.keepId !== v.removeId, { message: 'Pick two different clients' });
export type MergeClientsInput = z.infer<typeof MergeClientsInput>;

export interface MergeClientView {
  id: string;
  companyName: string;
  website: string | null;
  status: ClientStatus;
  pmName: string;
  projects: number;
  contacts: number;
  messages: number;
}

export interface DuplicateGroupView {
  /** Suggested one to keep first. */
  clients: MergeClientView[];
}

export interface ClientMergeView {
  keep: MergeClientView;
  remove: MergeClientView;
  /** What goes to the kept client, only kinds with something in them. */
  moves: Array<{ what: string; count: number }>;
  /** Empty details on the kept client taken from the other one. */
  filled: string[];
  /** Things to look at before merging. */
  warnings: string[];
  /** False in the preview. */
  merged: boolean;
}

const SECOND_LEVEL = new Set(['com', 'co', 'net', 'org', 'gov', 'edu', 'ac']);
const COMPANY_WORDS = /\b(pvt|private|pty|ltd|limited|llc|llp|inc|co|company|fze|fzco|plc)\b/g;
const squash = (s: string) => s.replace(/[^a-z0-9]+/g, '');

/** "https://www.demo-shop.com.au/x" -> { host: "demo-shop.com.au", label: "demoshop" }; null when it is not a website. */
function site(value: string): { host: string; label: string } | null {
  const host = value.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#:\s]/)[0]!;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return null;
  const parts = host.split('.');
  const end = parts.length > 2 && SECOND_LEVEL.has(parts.at(-2)!) ? 3 : 2;
  return { host, label: squash(parts.at(-end)!) };
}

/** Names two records of one business are likely to share. Short names match by full website only. */
export function duplicateKeys(client: { companyName: string; website: string | null }): string[] {
  const keys = new Set<string>();
  for (const s of [client.website ? site(client.website) : null, site(client.companyName)]) {
    if (!s) continue;
    keys.add(`site:${s.host}`);
    if (s.label.length >= 4) keys.add(s.label);
  }
  if (!site(client.companyName)) {
    const name = squash(client.companyName.toLowerCase().replace(COMPANY_WORDS, ' '));
    if (name.length >= 4) keys.add(name);
  }
  return [...keys];
}

/** Clients that look like the same business. A suggestion only: a person decides. */
export function duplicateGroups<T extends { id: string; companyName: string; website: string | null }>(clients: readonly T[]): T[][] {
  const group = new Map<string, T[]>();
  const byKey = new Map<string, T[]>();
  for (const c of clients) {
    let mine: T[] = [c];
    for (const k of duplicateKeys(c)) {
      const other = byKey.get(k);
      if (other && other !== mine) {
        for (const m of mine) if (!other.includes(m)) other.push(m);
        for (const [key, list] of byKey) if (list === mine) byKey.set(key, other);
        mine = other;
      }
      byKey.set(k, mine);
    }
    for (const m of mine) group.set(m.id, mine);
  }
  return [...new Set(group.values())].filter((g) => g.length > 1);
}
