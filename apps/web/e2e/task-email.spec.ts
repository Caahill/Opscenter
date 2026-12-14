// Email a client from a task, like ClickUp's Email tab: the PM writes it on the task, picks the
// recipient by contact (never a typed address), and the client's reply comes back onto the task.
// Masking for other roles is covered in apps/api/test/inbox.api.test.ts; the client's own PM sees it.
// Runs on the fake Gmail; the reply arrives through the dev simulator's verified webhook path.
import { expect, test } from '@playwright/test';
import { apiAs, createClient, createProject, RUN, signIn } from './helpers';

const PM = 'pm@dev.local';

test('PRD 2.5: email the client from a task, and the reply lands back on the task', async ({ page }) => {
  const api = await apiAs(PM);
  const client = await createClient(api, 'E2E Task Mail');
  const address = `owner.${RUN}@task-mail.example.com`;
  expect((await api.post(`/api/v1/clients/${client.id}/contacts`, { data: { role: 'DECISION_MAKER', name: 'Owner', email: address } })).status()).toBe(201);
  const project = await createProject(api, client.id, 'SEO');
  const created = await api.post('/api/v1/tasks', { data: { projectId: project.id, title: `Kickoff ${RUN}` } });
  expect(created.status()).toBe(201);
  const taskId = ((await created.json()) as { id: string }).id;

  await signIn(page, PM);
  await page.goto(`/tasks/${taskId}`);
  const emails = page.getByRole('region', { name: 'Emails' });
  await expect(emails.getByText('No emails on this task yet.')).toBeVisible();
  await emails.getByRole('button', { name: 'New email' }).click();
  const form = page.getByRole('form', { name: 'Email the client' });
  await expect(form.getByLabel('Subject')).toHaveValue(`${client.companyName}: Kickoff ${RUN}`);
  await form.getByRole('checkbox', { name: /^To / }).first().check();
  await form.getByLabel('Message').fill('Please share a time for the kickoff call.');
  await form.getByRole('button', { name: 'Send email' }).click();
  await expect(form).toHaveCount(0);

  const thread = page.getByRole('region', { name: /Email thread/ });
  await expect(thread.getByText('Please share a time for the kickoff call.')).toBeVisible();

  const list = (await (await api.get(`/api/v1/inbox/threads?taskId=${taskId}&channel=EMAIL`)).json()) as { threads: Array<{ threadKey: string }> };
  const threadKey = list.threads[0]!.threadKey;
  const reply = await api.post('/api/v1/dev/inbox/simulate', { data: { channel: 'EMAIL', from: address, threadKey, body: `Thursday 3 pm works ${RUN}` } });
  expect(reply.status(), await reply.text()).toBe(201);

  await page.reload();
  await expect(page.getByRole('region', { name: /Email thread/ }).getByText(`Thursday 3 pm works ${RUN}`)).toBeVisible();
  await expect(page.getByRole('form', { name: 'Reply' })).toBeVisible();
});
