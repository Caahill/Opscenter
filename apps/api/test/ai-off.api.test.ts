// AI_MODE=off (23 Dec 2026): production can go live before there is an Anthropic key. No message is
// sent for a suggestion; each one waits as NEW and a person triages it by hand (PRD 2.4).
import { signWhatsAppPayload, whatsAppWebhookBody, type Classifier } from '@opshub/integrations';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CLASSIFIER } from '../src/inbox/providers';
import { JobsService } from '../src/jobs/jobs.service';
import { AS, RUN, startApp, testEnv, type TestContext } from './helpers';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await startApp({ env: testEnv({ AI_MODE: 'off' }) });
});
afterAll(async () => ctx?.close());

describe('AI off', () => {
  it('makes no suggestion and never calls the classifier; a PM still triages the message by hand', async () => {
    const classify = vi.spyOn(ctx.app.get<Classifier>(CLASSIFIER), 'classify');
    const text = `Please add the new opening hours ${RUN}`;
    const raw = JSON.stringify(whatsAppWebhookBody({ from: '919820012345', text }));
    await ctx.http().post('/api/v1/webhooks/whatsapp').set('content-type', 'application/json').set('X-Hub-Signature-256', signWhatsAppPayload('fake-app-secret', raw)).send(raw).expect(200);
    await ctx.app.get(JobsService).drain();

    const msg = await ctx.prisma.communication.findFirstOrThrow({ where: { bodyMasked: text } });
    expect(msg).toMatchObject({ triageState: 'NEW', triage: null, category: null });
    expect(classify).not.toHaveBeenCalled();

    const cookie = await ctx.cookieFor(AS.PM_OWN);
    expect((await ctx.http().get('/api/v1/inbox/settings').set('Cookie', cookie)).body).toMatchObject({ aiMode: 'off' });
    const project = await ctx.prisma.project.findFirstOrThrow({ where: { clientId: msg.clientId!, department: 'AMC' } });
    const res = await ctx.http().post(`/api/v1/inbox/messages/${msg.id}/triage`).set('Cookie', cookie).send({ decision: 'CONFIRM', category: 'CHANGE_REQUEST', action: 'CREATE_TASK', projectId: project.id, title: 'Add the new opening hours' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.task).toMatchObject({ projectId: project.id, title: 'Add the new opening hours', source: 'WHATSAPP' });
    const stored = await ctx.prisma.communication.findUniqueOrThrow({ where: { id: msg.id } });
    expect(stored.triageOutcome).toMatchObject({ decision: 'CONFIRM', action: 'CREATE_TASK', model: null, edited: [] });
  });
});
