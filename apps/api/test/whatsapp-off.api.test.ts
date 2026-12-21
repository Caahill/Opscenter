// WHATSAPP_MODE=off (21 Dec 2026): production can go live before Meta approves WhatsApp. With no app
// secret, a signature made with an empty key is forgeable, so the webhook refuses everything, and
// sending says WhatsApp is not connected.
import { signWhatsAppPayload, whatsAppWebhookBody } from '@opshub/integrations';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, startApp, testEnv, type TestContext } from './helpers';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await startApp({ env: testEnv({ WHATSAPP_MODE: 'off', WHATSAPP_APP_SECRET: '', WHATSAPP_VERIFY_TOKEN: '' }) });
});
afterAll(async () => ctx?.close());

describe('WhatsApp off', () => {
  it('refuses every webhook call, even one signed with an empty secret, and stores nothing', async () => {
    const before = await ctx.prisma.webhookEvent.count();
    const raw = JSON.stringify(whatsAppWebhookBody({ from: '919820012345', text: 'forged' }));
    for (const secret of ['', 'fake-app-secret']) {
      await ctx.http().post('/api/v1/webhooks/whatsapp').set('content-type', 'application/json').set('X-Hub-Signature-256', signWhatsAppPayload(secret, raw)).send(raw).expect(401);
    }
    await ctx.http().get('/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=&hub.challenge=1').expect(403);
    expect(await ctx.prisma.webhookEvent.count()).toBe(before);
  });

  it('says WhatsApp is not connected when someone tries to send, and the Inbox knows it is off', async () => {
    const cookie = await ctx.cookieFor(AS.ADMIN);
    expect((await ctx.http().get('/api/v1/inbox/settings').set('Cookie', cookie)).body).toMatchObject({ whatsappMode: 'off' });
    const client = await ctx.prisma.client.findFirstOrThrow({ where: { companyName: 'Demo Co' } });
    const contact = await ctx.prisma.contact.findFirstOrThrow({ where: { clientId: client.id } });
    const res = await ctx.http().post('/api/v1/inbox/send').set('Cookie', cookie).field('payload', JSON.stringify({ channel: 'WHATSAPP', mode: 'NEW', clientId: client.id, contactIds: [contact.id], body: 'Hello' }));
    expect(res.status, JSON.stringify(res.body)).toBe(422);
    expect(res.body.error.message).toContain('WhatsApp is not connected yet');
  });
});
