// Admin > Duplicate clients (PRD 1.2). Invented data only.
import { Prisma } from '@opshub/db';
import type { ClientMergeView, DuplicateGroupView } from '@opshub/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { KEPT_ONCE, MOVED } from '../src/clients/client-merge.service';
import { CryptoService } from '../src/crypto/crypto.service';
import { LocalKeyProvider } from '../src/crypto/key-providers';
import { AS, RUN, startApp, testEnv, type TestContext } from './helpers';

let ctx: TestContext;
let crypto: CryptoService;
let keepId: string;
let removeId: string;
const BASE = '/api/v1/admin/client-duplicates';
const post = async (path: string, who: string, body: unknown) => ctx.http().post(`${BASE}/${path}`).set('Cookie', await ctx.cookieFor(who)).send(body as object);

beforeAll(async () => {
  ctx = await startApp();
  const env = testEnv();
  crypto = new CryptoService(new LocalKeyProvider(env), env);
  const p = ctx.prisma;
  const [admin, pm] = [await ctx.userId(AS.ADMIN), await ctx.userId(AS.PM_OWN)];
  const keep = await p.client.create({ data: { companyName: `Merge${RUN} Example Ltd`, market: 'AU', status: 'PAUSED', pmId: pm, tags: ['prospect'], emailDomains: [`a-${RUN}.example.com`] } });
  const remove = await p.client.create({ data: { companyName: `merge${RUN}example.com.au`, website: `merge${RUN}example.com.au`, market: 'AU', pmId: admin, tags: ['clickup-import'], emailDomains: [`b-${RUN}.example.com`], contractValue: '1234.50' } });
  keepId = keep.id;
  removeId = remove.id;
  await p.client.update({ where: { id: removeId }, data: { taxIdEnc: (await crypto.encrypt(`TAX-${RUN}`, 'pii', `client:${removeId}`)).ciphertext } });
  const pipeline = await p.pipeline.findFirstOrThrow({ where: { department: 'SEO', active: true }, include: { stages: { orderBy: { order: 'asc' } } } });
  for (const clientId of [keepId, removeId]) {
    await p.project.create({ data: { clientId, department: 'SEO', pipelineId: pipeline.id, stageId: pipeline.stages[0]!.id, statusType: 'ACTIVE', type: 'RETAINER', pmId: pm, tasks: { create: { title: `Titles ${RUN}`, type: 'DELIVERABLE' } } } });
    await p.rankingClientSetting.create({ data: { clientId, department: 'SEO', notes: clientId, updatedById: admin } });
    await p.socialReport.create({ data: { clientId, month: '2031-01', sentById: admin } });
  }
  await p.rankingClientSetting.create({ data: { clientId: removeId, department: 'ADVANCED_SEO', updatedById: admin } });
  await p.contact.create({ data: { clientId: removeId, role: 'MARKETING', label: 'Marketing contact', nameEnc: Buffer.from('x'), keyId: 'k', emailHash: `merge-${RUN}` } });
  await p.communication.create({ data: { channel: 'EMAIL', direction: 'INBOUND', clientId: removeId, threadKey: `merge-${RUN}`, sentAt: new Date(), externalId: `merge-${RUN}`, fromEnc: Buffer.from('x'), bodyEnc: Buffer.from('x'), attachments: [], bodyMasked: 'Hello' } });
  await p.rankingSlot.create({ data: { department: 'SEO', startsAt: new Date('2031-01-01'), clientIds: [removeId, keepId], createdById: admin, note: RUN } });
  await p.importLink.create({ data: { source: 'clickup', externalId: `client:merge-${RUN}`, entity: 'Client', entityId: removeId } });
});
afterAll(async () => ctx?.close());

describe('Admin > Duplicate clients', () => {
  it('covers every table that belongs to a client', () => {
    const owned = Prisma.dmmf.datamodel.models.filter((m) => m.fields.some((f) => f.name === 'clientId')).map((m) => m.name);
    expect([...MOVED.map((m) => m.model), ...KEPT_ONCE].sort()).toEqual(owned.sort());
  });

  it('is for Admin only', async () => {
    for (const who of [AS.PM_OWN, AS.PM_OTHER, AS.TEAM_LEADER, AS.TEAM_MEMBER, AS.ACCOUNTS, AS.HR]) {
      expect((await ctx.http().get(BASE).set('Cookie', await ctx.cookieFor(who))).status, who).toBe(403);
      for (const path of ['preview', 'merge']) expect((await post(path, who, { keepId, removeId })).status, `${who} ${path}`).toBe(403);
    }
    expect(await ctx.prisma.client.count({ where: { id: removeId } })).toBe(1);
  });

  it('suggests the pair', async () => {
    const res = await ctx.http().get(BASE).set('Cookie', await ctx.cookieFor(AS.ADMIN)).expect(200);
    const group = (res.body.groups as DuplicateGroupView[]).find((g) => g.clients.some((c) => c.id === removeId))!;
    expect(group.clients.map((c) => c.id).sort()).toEqual([keepId, removeId].sort());
  });

  it('previews without saving, and warns', async () => {
    const view = (await post('preview', AS.ADMIN, { keepId, removeId })).body as ClientMergeView;
    expect(view.merged).toBe(false);
    expect(view.moves).toEqual(expect.arrayContaining([{ what: 'Projects', count: 1 }, { what: 'Contacts', count: 1 }, { what: 'Emails and messages', count: 1 }]));
    expect(view.filled).toEqual(['Website', 'Tax id', 'Contract value']);
    expect(view.warnings.join(' ')).toMatch(/different PMs.*open work in SEO.*ranking settings/);
    expect(JSON.stringify(view)).not.toMatch(/1234\.5|TAX-/);
    expect(await ctx.prisma.project.count({ where: { clientId: removeId } })).toBe(1);
    expect((await post('preview', AS.ADMIN, { keepId, removeId: keepId })).status).toBe(400);
    expect((await post('preview', AS.ADMIN, { keepId, removeId: 'nope' })).status).toBe(404);
  });

  it('moves everything, keeps one row per team and month, and deletes the duplicate', async () => {
    const res = await post('merge', AS.ADMIN, { keepId, removeId });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.merged).toBe(true);
    const p = ctx.prisma;
    expect(await p.client.findUnique({ where: { id: removeId } })).toBeNull();
    const kept = await p.client.findUniqueOrThrow({ where: { id: keepId }, include: { _count: { select: { projects: true, contacts: true, communications: true } } } });
    expect(kept).toMatchObject({ companyName: `Merge${RUN} Example Ltd`, website: `merge${RUN}example.com.au`, status: 'ACTIVE', tags: ['clickup-import'], _count: { projects: 2, contacts: 1, communications: 1 } });
    expect(kept.emailDomains).toHaveLength(2);
    expect(await crypto.decryptWith('pii', kept.taxIdEnc!, `client:${keepId}`)).toBe(`TAX-${RUN}`);
    const settings = await p.rankingClientSetting.findMany({ where: { clientId: keepId }, orderBy: { department: 'asc' } });
    expect(settings).toHaveLength(2);
    expect(settings.find((s) => s.department === 'SEO')!.notes).toBe(keepId);
    expect(await p.socialReport.count({ where: { clientId: keepId } })).toBe(1);
    expect((await p.rankingSlot.findFirstOrThrow({ where: { note: RUN } })).clientIds).toEqual([keepId]);
    expect((await p.importLink.findFirstOrThrow({ where: { externalId: `client:merge-${RUN}` } })).entityId).toBe(keepId);
    const log = await p.auditLog.findFirstOrThrow({ where: { action: 'CLIENT_MERGED', entityId: keepId } });
    expect(log.meta).toMatchObject({ removedId: removeId });
    expect(JSON.stringify(log.meta)).not.toMatch(/1234\.5|TAX-/);
  });
});
