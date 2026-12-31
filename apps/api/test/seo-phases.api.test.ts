// PRD 1.1 Phases (Dec 2026): SEO and Advanced SEO boards use the team's ClickUp boxes, cards carry
// the client's website, and each task and file is filed under the phase (stage) it was done in.
import { SEO_STAGE_NAMES } from '@opshub/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
const as = (who: Who) => ctx.cookieFor(AS[who]);
const get = async (who: Who, url: string) => ctx.http().get(url).set('Cookie', await as(who));
const post = async (who: Who, url: string, body: object = {}) => ctx.http().post(url).set('Cookie', await as(who)).send(body);
const patch = async (who: Who, url: string, body: object) => ctx.http().patch(url).set('Cookie', await as(who)).send(body);
const upload = async (who: Who, projectId: string, name: string, stageId?: string) => {
  const req = ctx
    .http()
    .post(`/api/v1/projects/${projectId}/attachments`)
    .set('Cookie', await as(who));
  if (stageId) req.field('stageId', stageId);
  return req.attach('file', Buffer.from(`notes for ${name}`), name);
};

interface Stage {
  id: string;
  name: string;
  statusType: string;
}
interface Detail {
  id: string;
  stageId: string;
  stageName: string;
  statusType: string;
  holdReason: string | null;
  stopReason: string | null;
  clientWebsite?: string | null;
  stages: Stage[];
  tasks: Array<{ id: string; title: string; stageId?: string | null }>;
  attachments: Array<{ id: string; fileName: string; stageId?: string | null }>;
}

beforeAll(async () => {
  ctx = await startApp();
});
afterAll(() => ctx.close());

let n = 0;
async function seoProject(department: 'SEO' | 'ADVANCED_SEO' = 'SEO', packageName: string | null = 'SEO Standard (30 keywords, 100 backlinks a month)') {
  n += 1;
  const client = await post('PM_OWN', '/api/v1/clients', { companyName: `Phase Co ${n} ${RUN}`, market: 'IN', website: `https://www.phase-${n}-${RUN}.example.com/` });
  expect(client.status, JSON.stringify(client.body)).toBe(201);
  const pkg = packageName ? await ctx.prisma.package.findFirstOrThrow({ where: { name: packageName } }) : null;
  // The Team Leader's own team, so other test files adding SEO teams do not change who sees it.
  const team = await ctx.prisma.team.findFirstOrThrow({ where: { leader: { email: AS.TEAM_LEADER } } });
  const res = await post('PM_OWN', '/api/v1/projects', { clientId: client.body.id, department, teamId: team.id, packageId: pkg?.id ?? null, startDate: '2026-12-01' });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Detail;
}
const stage = (p: Detail, name: string) => p.stages.find((s) => s.name === name)!;
const detail = async (id: string) => (await get('ADMIN', `/api/v1/projects/${id}`)).body as Detail;

describe('PRD 1.1 Phases: SEO boxes', () => {
  it('gives SEO and Advanced SEO the ClickUp boxes, Access first, with hold and stop boxes', async () => {
    for (const dept of ['SEO', 'ADVANCED_SEO']) {
      const board = await get('PM_OWN', `/api/v1/boards/${dept}`);
      expect(board.status).toBe(200);
      const cols = board.body.columns as Array<{ stageName: string; statusType: string }>;
      expect(cols.slice(0, SEO_STAGE_NAMES.length).map((c) => c.stageName)).toEqual([...SEO_STAGE_NAMES]);
      expect(cols.find((c) => c.stageName === 'Pending or On Hold')?.statusType).toBe('ON_HOLD');
      expect(cols.find((c) => c.stageName === 'Stop Work')?.statusType).toBe('STOPPED');
    }
  });

  it('shows the client website on the board card', async () => {
    const p = await seoProject();
    const board = await get('TEAM_LEADER', '/api/v1/boards/SEO');
    const card = (board.body.columns as Array<{ projects: Array<{ id: string; clientWebsite?: string }> }>).flatMap((c) => c.projects).find((x) => x.id === p.id);
    expect(card?.clientWebsite).toBe(`phase-${n}-${RUN}.example.com`);
  });

  it('needs a hold reason to move into "Pending or On Hold", and resuming moves the card back', async () => {
    const p = await seoProject();
    const keywords = stage(p, 'Keyword Analysis');
    expect((await post('PM_OWN', `/api/v1/projects/${p.id}/move-stage`, { stageId: keywords.id, override: true })).status).toBe(200);
    const hold = stage(p, 'Pending or On Hold');
    const noReason = await post('PM_OWN', `/api/v1/projects/${p.id}/move-stage`, { stageId: hold.id });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.message).toContain('holdReason');
    expect((await post('PM_OWN', `/api/v1/projects/${p.id}/move-stage`, { stageId: hold.id, holdReason: 'Client travelling', override: true })).status).toBe(200);
    let d = await detail(p.id);
    expect([d.stageName, d.statusType, d.holdReason]).toEqual(['Pending or On Hold', 'ON_HOLD', 'Client travelling']);

    expect((await patch('PM_OWN', `/api/v1/projects/${p.id}`, { statusType: 'ACTIVE' })).status).toBe(200);
    d = await detail(p.id);
    expect([d.stageName, d.statusType, d.holdReason]).toEqual(['Keyword Analysis', 'ACTIVE', null]);
  });

  it('puts a project on hold from the status controls into the hold box', async () => {
    const p = await seoProject();
    expect((await patch('PM_OWN', `/api/v1/projects/${p.id}`, { statusType: 'ON_HOLD', holdReason: 'Waiting on payment' })).status).toBe(200);
    const d = await detail(p.id);
    expect([d.stageName, d.statusType]).toEqual(['Pending or On Hold', 'ON_HOLD']);
  });

  it('needs a stop reason to move into "Stop Work", and stopping from the controls lands there too', async () => {
    const p = await seoProject();
    const stop = stage(p, 'Stop Work');
    const noReason = await post('PM_OWN', `/api/v1/projects/${p.id}/move-stage`, { stageId: stop.id });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.message).toContain('stopReason');
    expect((await post('PM_OWN', `/api/v1/projects/${p.id}/move-stage`, { stageId: stop.id, stopReason: 'CLIENT_CHURNED', stopNote: 'Moved agency', override: true })).status).toBe(200);
    const d = await detail(p.id);
    expect([d.stageName, d.statusType, d.stopReason]).toEqual(['Stop Work', 'STOPPED', 'CLIENT_CHURNED']);

    const q = await seoProject();
    expect((await post('PM_OWN', `/api/v1/projects/${q.id}/stop`, { reason: 'NON_PAYMENT' })).status).toBe(200);
    expect((await detail(q.id)).stageName).toBe('Stop Work');
  });

  it('lets the PM, Admin and the project team move a card, and nobody else', async () => {
    const p = await seoProject();
    const to = stage(p, 'Consultation');
    for (const who of ['PM_OTHER', 'ACCOUNTS', 'HR'] as const) {
      expect([403, 404], who).toContain((await post(who, `/api/v1/projects/${p.id}/move-stage`, { stageId: to.id })).status);
    }
    const back = stage(p, 'Access');
    for (const who of ['ADMIN', 'PM_OWN', 'TEAM_LEADER', 'TEAM_MEMBER'] as const) {
      expect((await post(who, `/api/v1/projects/${p.id}/move-stage`, { stageId: to.id, override: true })).status, who).toBe(200);
      const log = await ctx.prisma.activityLog.findFirstOrThrow({ where: { projectId: p.id, kind: 'STAGE_MOVED' }, orderBy: { at: 'desc' } });
      expect(log.actorId, who).toBe(await ctx.userId(AS[who]));
      expect((await post(who, `/api/v1/projects/${p.id}/move-stage`, { stageId: back.id, override: true })).status, who).toBe(200);
    }
  });

  it('keeps stopping a client with the PM and Admin', async () => {
    const p = await seoProject();
    for (const who of ['TEAM_LEADER', 'TEAM_MEMBER'] as const) {
      const res = await post(who, `/api/v1/projects/${p.id}/move-stage`, { stageId: stage(p, 'Stop Work').id, stopReason: 'CLIENT_CHURNED', override: true });
      expect(res.status, who).toBe(403);
      expect((await post(who, `/api/v1/projects/${p.id}/stop`, { reason: 'CLIENT_CHURNED' })).status, who).toBe(403);
    }
    expect((await detail(p.id)).statusType).not.toBe('STOPPED');
  });

  it('shows a member of SEO, Advanced SEO or Web every client of their own team, without a task on it', async () => {
    const p = await seoProject('SEO', null);
    const { clientId } = await ctx.prisma.project.findUniqueOrThrow({ where: { id: p.id } });
    const ids = async (who: Who) => ((await get(who, '/api/v1/clients')).body as Array<{ id: string }>).map((c) => c.id);
    const movable = async (who: Who) => (await get(who, '/api/v1/boards/SEO')).body.movableIds as string[];
    expect(await ids('TEAM_MEMBER')).toContain(clientId);
    expect((await get('TEAM_MEMBER', `/api/v1/projects/${p.id}`)).status).toBe(200);
    for (const who of ['ADMIN', 'PM_OWN', 'TEAM_LEADER', 'TEAM_MEMBER'] as const) expect(await movable(who), who).toContain(p.id);
    expect(await movable('PM_OTHER')).not.toContain(p.id);

    // The same project in another team: Web members and Social members see nothing of it.
    const seoTeam = (await ctx.prisma.project.findUniqueOrThrow({ where: { id: p.id } })).teamId;
    const social = await ctx.prisma.team.create({ data: { name: `Social ${RUN}`, department: 'SOCIAL_MEDIA' } });
    await ctx.prisma.project.update({ where: { id: p.id }, data: { teamId: social.id } });
    expect(await ids('TEAM_MEMBER')).not.toContain(clientId);
    expect((await get('TEAM_MEMBER', `/api/v1/projects/${p.id}`)).status).toBe(404);
    expect((await post('TEAM_MEMBER', `/api/v1/projects/${p.id}/move-stage`, { stageId: stage(p, 'Consultation').id })).status).toBe(404);

    // A Social member keeps the old rule: only clients they have a task on, and no moving.
    const me = await ctx.prisma.user.findUniqueOrThrow({ where: { email: AS.TEAM_MEMBER } });
    const other = `social.${RUN}@dev.local`;
    await ctx.prisma.user.create({ data: { email: other, name: 'Social Example', roles: ['TEAM_MEMBER'], teamId: social.id } });
    const cookie = await ctx.cookieFor(other);
    const list = (await ctx.http().get('/api/v1/clients').set('Cookie', cookie)).body as Array<{ id: string }>;
    expect(list.map((c) => c.id)).not.toContain(clientId);
    expect((await ctx.http().post(`/api/v1/projects/${p.id}/move-stage`).set('Cookie', cookie).send({ stageId: stage(p, 'Consultation').id })).status).toBe(403);
    expect(me.teamId).not.toBe(social.id);
    await ctx.prisma.project.update({ where: { id: p.id }, data: { teamId: seoTeam } });
  });
});

describe('PRD 1.1 Phases: work and files by phase', () => {
  it('files package tasks under their own phase', async () => {
    const p = await seoProject();
    const byTitle = new Map(p.tasks.map((t) => [t.title, t.stageId]));
    expect(byTitle.get('Get GA and GSC access')).toBe(stage(p, 'Access').id);
    expect(byTitle.get('Keyword suggestions')).toBe(stage(p, 'Keyword Analysis').id);
    expect(byTitle.get('Baseline report')).toBe(stage(p, 'Baseline').id);
    expect(byTitle.get('On-page implementation')).toBe(stage(p, 'On-page Implementation').id);
  });

  it('files a new task and an upload under the current phase, or the phase picked', async () => {
    const p = await seoProject('SEO', null);
    const consultation = stage(p, 'Consultation');
    expect((await post('PM_OWN', `/api/v1/projects/${p.id}/move-stage`, { stageId: consultation.id, override: true })).status).toBe(200);

    const task = await post('PM_OWN', '/api/v1/tasks', { projectId: p.id, title: `Consultation call notes ${RUN}` });
    expect(task.status, JSON.stringify(task.body)).toBe(201);
    expect(task.body.stageId).toBe(consultation.id);

    const now = await upload('PM_OWN', p.id, 'call-notes.txt');
    expect(now.status, JSON.stringify(now.body)).toBe(201);
    expect(now.body.stageId).toBe(consultation.id);

    const baseline = stage(p, 'Baseline');
    const picked = await upload('PM_OWN', p.id, 'baseline.txt', baseline.id);
    expect(picked.status).toBe(201);
    expect(picked.body.stageId).toBe(baseline.id);

    const files = (await detail(p.id)).attachments;
    expect(files.find((f) => f.fileName === 'baseline.txt')?.stageId).toBe(baseline.id);
  });

  it('refuses a phase from another pipeline', async () => {
    const p = await seoProject('SEO', null);
    const other = await ctx.prisma.stage.findFirstOrThrow({ where: { pipeline: { department: 'GOOGLE_ADS', active: true } } });
    const res = await upload('PM_OWN', p.id, 'wrong.txt', other.id);
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('stageId');
  });

  it('lets everyone working on the project add files: PM, Team Leader, assigned member; not others', async () => {
    const p = await seoProject('SEO', null);
    const member = await ctx.prisma.user.findUniqueOrThrow({ where: { email: AS.TEAM_MEMBER } });
    const t = await post('PM_OWN', '/api/v1/tasks', { projectId: p.id, title: `Keyword sheet ${RUN}`, assigneeId: member.id });
    expect(t.status, JSON.stringify(t.body)).toBe(201);

    for (const who of ['ADMIN', 'PM_OWN', 'TEAM_LEADER', 'TEAM_MEMBER'] as const) {
      expect((await upload(who, p.id, `${who}.txt`)).status, who).toBe(201);
    }
    for (const who of ['ACCOUNTS', 'HR'] as const) {
      expect([403, 404], who).toContain((await upload(who, p.id, `${who}.txt`)).status);
    }

    // A member with no task on the project cannot see it, so cannot add files.
    const q = await seoProject('SEO', null);
    expect((await upload('TEAM_MEMBER', q.id, 'not-mine.txt')).status).toBe(404);
  });

  it('shows the phase on tasks and files in the project detail for every role that can read it', async () => {
    const p = await seoProject();
    await upload('PM_OWN', p.id, 'access-sheet.txt');
    for (const who of ['ADMIN', 'PM_OWN', 'PM_OTHER', 'TEAM_LEADER'] as const) {
      const res = await get(who, `/api/v1/projects/${p.id}`);
      expect(res.status, who).toBe(200);
      expect(res.body.attachments.find((f: { fileName: string }) => f.fileName === 'access-sheet.txt')?.stageId, who).toBe(stage(p, 'Access').id);
      expect(res.body.tasks.every((t: { stageId?: string }) => typeof t.stageId === 'string'), who).toBe(true);
    }
    expect((await get('HR', `/api/v1/projects/${p.id}`)).status).toBe(403);
  });
});
