// ClickUp import write mode (TechSpec 7.4) on invented data (AGENTS.md rule 9). Ids carry RUN so
// reruns against the same test database stay independent.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CryptoService } from '../src/crypto/crypto.service';
import { LocalKeyProvider } from '../src/crypto/key-providers';
import { writeImport, marketFor, type ImportSource } from '../src/import/clickup-writer';
import { AS, RUN, startApp, testEnv, type TestContext } from './helpers';

let ctx: TestContext;
let crypto: CryptoService;
let adminId: string;

const id = (s: string) => `${s}-${RUN}`;
const domain = `alpha-${RUN}.example.com.au`;
const clientEmail = `owner.${RUN}@alpha-example.com`;
const digits = String(parseInt(RUN, 16) % 1_000_000).padStart(6, '0');
const clientPhone = `+61 412 ${digits.slice(0, 3)} ${digits.slice(3)}`;

function source(): ImportSource {
  return {
    clients: [
      { key: domain, kind: 'domain', name: `https://${domain}/` },
      { key: `beta traders ${RUN}`, kind: 'name', name: `Beta Traders ${RUN}` },
    ],
    projects: [
      { taskId: id('p1'), department: 'SEO', stage: 'Mapped Page Content', statusType: 'ACTIVE', clientKey: domain, taskType: 'DELIVERABLE' },
      { taskId: id('p2'), department: 'WEB_DEV', stage: 'Development', statusType: 'STOPPED', clientKey: `beta traders ${RUN}`, taskType: 'DELIVERABLE' },
    ],
    tasks: [
      {
        id: id('p1'),
        name: `https://${domain}/`,
        text: `Owner: ${clientEmail}, mobile ${clientPhone}\nUsername: admin\nPassword: hunter2-${RUN}\nStaff copy to ops.${RUN}@syspree.example`,
        createdAt: new Date('2025-01-15T10:00:00.000Z'),
        assignees: ['Manoj Member'],
        parentId: null,
        statusType: 'ACTIVE',
      },
      { id: id('s1'), name: 'Fix titles', text: '', createdAt: null, assignees: [`Nobody Example ${RUN}`], parentId: id('p1'), statusType: 'DONE' },
      { id: id('p2'), name: `Beta Traders ${RUN}`, text: 'Old site rebuild', createdAt: new Date('2024-06-01T00:00:00.000Z'), assignees: [], parentId: null, statusType: 'STOPPED' },
    ],
  };
}

beforeAll(async () => {
  ctx = await startApp();
  const env = testEnv();
  crypto = new CryptoService(new LocalKeyProvider(env), env);
  adminId = await ctx.userId(AS.ADMIN);
});
afterAll(async () => ctx?.close());

describe('ClickUp import, write mode', () => {
  it('creates clients, projects and tasks, and moves contact details and logins into the vault', async () => {
    const stats = await writeImport(ctx.prisma, crypto, source(), { actorId: adminId, pmId: adminId, staffDomains: ['syspree.example'], scramble: false });
    expect(stats.clients.created).toBe(2);
    expect(stats.projects.created).toBe(2);
    expect(stats.tasks.created).toBe(3);
    expect(stats.contacts).toMatchObject({ created: 2, skippedStaff: 1 });
    expect(stats.credentials.created).toBe(1);
    expect(stats.unmatchedAssignees.get(`Nobody Example ${RUN}`)).toBe(1);

    const client = await ctx.prisma.client.findFirstOrThrow({ where: { website: domain }, include: { contacts: true, credentials: true } });
    expect(client).toMatchObject({ companyName: domain, market: 'AU', status: 'ACTIVE', pmId: adminId });
    expect(client.tags).toContain('clickup-import');

    const emails = await Promise.all(client.contacts.filter((c) => c.emailEnc).map((c) => crypto.decrypt({ ciphertext: c.emailEnc!, keyId: c.keyId }, `contact:${c.id}`)));
    expect(emails).toEqual([clientEmail]);
    expect(client.contacts.some((c) => c.phoneHash)).toBe(true);
    const cred = client.credentials[0]!;
    const secret = JSON.parse(await crypto.decrypt({ ciphertext: cred.secretEnc, keyId: cred.keyId }, `credential:${cred.id}`)) as { notes: string };
    expect(secret.notes).toContain(`hunter2-${RUN}`);

    const project = await ctx.prisma.project.findFirstOrThrow({ where: { clientId: client.id }, include: { stage: true, tasks: true } });
    expect(project).toMatchObject({ department: 'SEO', statusType: 'ACTIVE', type: 'RETAINER', cycleDay: null });
    expect(project.stage.name).toBe('Mapped Page Content');
    const main = project.tasks.find((t) => !t.parentTaskId)!;
    const sub = project.tasks.find((t) => t.parentTaskId)!;
    expect(main).toMatchObject({ source: 'IMPORT', parentTaskId: null, assigneeId: await ctx.userId('member.seo@dev.local') });
    expect(main.createdAt.toISOString()).toBe('2025-01-15T10:00:00.000Z');
    // The task text keeps placeholders only.
    for (const raw of [clientEmail, digits.slice(3), `hunter2-${RUN}`]) expect(main.description).not.toContain(raw);
    expect(sub).toMatchObject({ parentTaskId: main.id, title: 'Fix titles', statusType: 'DONE', assigneeId: null });

    const stopped = await ctx.prisma.project.findFirstOrThrow({ where: { client: { companyName: `Beta Traders ${RUN}` } } });
    expect(stopped).toMatchObject({ statusType: 'STOPPED', stopReason: 'CLIENT_PAUSED' });
    expect((await ctx.prisma.client.findUniqueOrThrow({ where: { id: stopped.clientId } })).status).toBe('PAUSED');
  });

  it('creates nothing twice when run again', async () => {
    const before = await ctx.prisma.importLink.count();
    const stats = await writeImport(ctx.prisma, crypto, source(), { actorId: adminId, pmId: adminId, staffDomains: ['syspree.example'], scramble: false });
    expect(stats.clients).toEqual({ created: 0, existing: 2 });
    expect(stats.projects).toEqual({ created: 0, existing: 2 });
    expect(stats.tasks.created).toBe(0);
    expect(stats.contacts.created).toBe(0);
    expect(stats.credentials).toEqual({ created: 0, existing: 1 });
    expect(await ctx.prisma.importLink.count()).toBe(before);
    expect(await ctx.prisma.client.count({ where: { website: domain } })).toBe(1);
  });

  it('assigns tasks to people invited after the first run', async () => {
    const email = `nobody.${RUN}@dev.local`;
    const user = await ctx.prisma.user.create({ data: { email, name: `Nobody Example ${RUN}`, roles: ['TEAM_MEMBER'] } });
    await writeImport(ctx.prisma, crypto, source(), { actorId: adminId, pmId: adminId, staffDomains: [], scramble: false });
    expect((await ctx.prisma.task.findFirstOrThrow({ where: { title: 'Fix titles', project: { client: { website: domain } } } })).assigneeId).toBe(user.id);
  });

  it('fills blank due dates and priorities, never what someone changed here', async () => {
    const run = (s: ImportSource) => writeImport(ctx.prisma, crypto, s, { actorId: adminId, pmId: adminId, staffDomains: ['syspree.example'], scramble: false });
    const due = new Date('2026-03-02T00:00:00.000Z');
    const names = ['blank', 'cleared', 'set', 'unassigned'];
    const base = (withDates: boolean): ImportSource => ({
      clients: [{ key: `fill ${RUN}`, kind: 'name', name: `Fill ${RUN}` }],
      projects: names.map((n) => ({ taskId: id(n), department: 'SEO', stage: 'Backlinks', statusType: 'ACTIVE', clientKey: `fill ${RUN}`, taskType: 'DELIVERABLE' })),
      tasks: names.map((n) => ({
        id: id(n), name: `${n} ${RUN}`, text: `mail fill-${n}.${RUN}@example.com`, createdAt: null, assignees: n === 'unassigned' ? ['Manoj Member'] : [], parentId: null, statusType: 'ACTIVE',
        ...(withDates ? { dueDate: due, priority: 'URGENT' as const } : {}),
      })),
    });
    await run(base(false));
    const task = (n: string) => ctx.prisma.task.findFirstOrThrow({ where: { title: `${n} ${RUN}` } });
    // Edited through the app, so each change is in the task's history.
    const cookie = await ctx.cookieFor(AS.ADMIN);
    const patch = async (n: string, body: object) => ctx.http().patch(`/api/v1/tasks/${(await task(n)).id}`).set('Cookie', cookie).send(body).expect(200);
    await patch('cleared', { dueDate: '2026-05-01', priority: 'HIGH' });
    await patch('cleared', { dueDate: null, priority: 'NORMAL' });
    await patch('set', { dueDate: '2026-06-01', priority: 'LOW' });
    await patch('unassigned', { assigneeId: null });
    await ctx.prisma.contact.deleteMany({ where: { client: { companyName: `Fill ${RUN}` } } });

    const stats = await run(base(true));
    expect(stats.filled).toEqual({ dueDates: 2, priorities: 2, assignees: 0, moved: 0 });
    expect(await task('blank')).toMatchObject({ dueDate: due, priority: 'URGENT' });
    expect(await task('cleared')).toMatchObject({ dueDate: null, priority: 'NORMAL' });
    expect(await task('set')).toMatchObject({ dueDate: new Date('2026-06-01T00:00:00.000Z'), priority: 'LOW' });
    expect((await task('unassigned')).assigneeId).toBeNull();
    // Contacts deleted in Ops Hub do not come back.
    expect(await ctx.prisma.contact.count({ where: { client: { companyName: `Fill ${RUN}` } } })).toBe(0);
    expect((await run(base(true))).filled).toEqual({ dueDates: 0, priorities: 0, assignees: 0, moved: 0 });
  });

  it('leaves due dates from before 2026 blank on open tasks, old and new', async () => {
    const old = new Date('2025-12-31T00:00:00.000Z');
    const src = (names: string[], dated: boolean): ImportSource => ({
      clients: [{ key: `stale ${RUN}`, kind: 'name', name: `Stale ${RUN}` }],
      projects: names.map((n) => ({ taskId: id(n), department: 'SEO', stage: 'Backlinks', statusType: n.endsWith('done') ? 'DONE' : 'ACTIVE', clientKey: `stale ${RUN}`, taskType: 'DELIVERABLE' })),
      tasks: names.map((n) => ({ id: id(n), name: `${n} ${RUN}`, text: '', createdAt: null, assignees: [], parentId: null, statusType: n.endsWith('done') ? 'DONE' : 'ACTIVE', dueDate: dated ? (n === 'edge' ? new Date('2026-01-01T00:00:00.000Z') : old) : null })),
    });
    const run = (s: ImportSource) => writeImport(ctx.prisma, crypto, s, { actorId: adminId, pmId: adminId, staffDomains: [], scramble: false });
    await run(src(['old', 'old-done', 'edge'], false));
    expect((await run(src(['old', 'old-done', 'edge', 'new', 'new-done'], true))).filled.dueDates).toBe(2);
    const due = async (n: string) => (await ctx.prisma.task.findFirstOrThrow({ where: { title: `${n} ${RUN}` } })).dueDate?.toISOString().slice(0, 10) ?? null;
    expect([await due('old'), await due('old-done'), await due('edge'), await due('new'), await due('new-done')]).toEqual([null, '2025-12-31', '2026-01-01', null, '2025-12-31']);
  });

  it('moves Advanced SEO work off the SEO board as the same project', async () => {
    const adv = (department: 'SEO' | 'ADVANCED_SEO'): ImportSource => ({
      clients: [{ key: `adv ${RUN}`, kind: 'name', name: `Adv ${RUN}` }],
      projects: ['m1', 'm2'].map((n) => ({ taskId: id(n), department, stage: 'Backlinks', statusType: 'ACTIVE', clientKey: `adv ${RUN}`, taskType: 'DELIVERABLE' })),
      tasks: ['m1', 'm2'].map((n) => ({ id: id(n), name: `${n} ${RUN}`, text: '', createdAt: null, assignees: [], parentId: null, statusType: 'ACTIVE' })),
    });
    const run = (s: ImportSource) => writeImport(ctx.prisma, crypto, s, { actorId: adminId, pmId: adminId, staffDomains: [], scramble: false });
    const find = (n: string) => ctx.prisma.project.findFirstOrThrow({ where: { tasks: { some: { title: `${n} ${RUN}` } } }, include: { stage: { include: { pipeline: true } }, team: true, tasks: { include: { stage: { include: { pipeline: true } } } } } });
    await run(adv('SEO'));
    const before = await find('m1');
    await ctx.prisma.task.updateMany({ where: { projectId: before.id }, data: { stageId: before.stageId } });
    // A team already set an SEO package on the second one: left for a person to decide.
    const pkg = await ctx.prisma.package.findFirstOrThrow({ where: { department: 'SEO' } });
    await ctx.prisma.project.update({ where: { id: (await find('m2')).id }, data: { packageId: pkg.id } });

    expect((await run(adv('ADVANCED_SEO'))).filled.moved).toBe(1);
    const after = await find('m1');
    expect(after).toMatchObject({ id: before.id, department: 'ADVANCED_SEO', statusType: 'ACTIVE', stage: { name: 'Backlinks', pipeline: { department: 'ADVANCED_SEO' } }, team: { department: 'ADVANCED_SEO' } });
    expect(after.pipelineId).toBe(after.stage.pipelineId);
    expect(after.tasks[0]).toMatchObject({ teamId: after.teamId, stage: { pipeline: { department: 'ADVANCED_SEO' } } });
    expect(await find('m2')).toMatchObject({ department: 'SEO', packageId: pkg.id });
    expect((await run(adv('ADVANCED_SEO'))).filled.moved).toBe(0);
  });

  it('scramble mode (staging rehearsal) writes invented names and no client details', async () => {
    const s = source();
    const rehearsal: ImportSource = {
      clients: s.clients.map((c) => ({ ...c, key: `r-${c.key}` })),
      projects: s.projects.map((p) => ({ ...p, taskId: `r-${p.taskId}`, clientKey: `r-${p.clientKey}` })),
      tasks: s.tasks.map((t) => ({ ...t, id: `r-${t.id}`, parentId: t.parentId ? `r-${t.parentId}` : null })),
    };
    const stats = await writeImport(ctx.prisma, crypto, rehearsal, { actorId: adminId, pmId: adminId, staffDomains: [], scramble: true });
    expect(stats.contacts.created + stats.credentials.created).toBe(0);
    const projects = await ctx.prisma.project.findMany({ where: { tasks: { some: { title: { startsWith: `Imported task r-`, endsWith: RUN } } } }, include: { client: true, tasks: true } });
    expect(projects.length).toBe(2);
    for (const p of projects) {
      expect(p.client.companyName).toMatch(/^Demo Client \d+$/);
      expect(p.client.website).toMatch(/\.example\.com$/);
      expect(p.tasks.every((t) => t.description === null && !t.title.includes(domain))).toBe(true);
    }
  });

  it('guesses the market from the website', () => {
    expect(marketFor({ key: 'x.co.uk', kind: 'domain', name: '' })).toBe('UK');
    expect(marketFor({ key: 'x.ae', kind: 'domain', name: '' })).toBe('AE');
    expect(marketFor({ key: 'x.com', kind: 'domain', name: '' })).toBe('IN');
    expect(marketFor({ key: 'x traders', kind: 'name', name: '' })).toBe('IN');
  });
});
