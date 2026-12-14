// Email a client from a task, laid out like ClickUp's task panel: comments and emails in one feed,
// a Comment / Email box at the bottom, recipients picked from suggested contacts (never typed), and
// the client's reply comes back onto the task. Runs on the fake Gmail; the reply arrives through the
// dev simulator's verified webhook path. Masking for other roles: apps/api/test/inbox.api.test.ts.
import { expect, test } from '@playwright/test';
import { apiAs, createClient, createProject, RUN, signIn } from './helpers';

const PM = 'pm@dev.local';
const MEMBER = 'member.seo@dev.local';

test('PRD 2.2: email the client from a task like ClickUp, and the reply lands back on the task', async ({ page, browser }) => {
  const api = await apiAs(PM);
  const client = await createClient(api, 'E2E Task Mail');
  const address = `owner.${RUN}@task-mail.example.com`;
  expect((await api.post(`/api/v1/clients/${client.id}/contacts`, { data: { role: 'DECISION_MAKER', name: 'Owner', email: address } })).status()).toBe(201);
  const project = await createProject(api, client.id, 'SEO');
  const users = (await (await api.get('/api/v1/users')).json()) as Array<{ id: string; email: string }>;
  const memberId = users.find((u) => u.email === MEMBER)!.id;
  const created = await api.post('/api/v1/tasks', { data: { projectId: project.id, title: `Kickoff ${RUN}`, assigneeId: memberId } });
  expect(created.status()).toBe(201);
  const taskId = ((await created.json()) as { id: string }).id;

  await signIn(page, PM);
  await page.goto(`/tasks/${taskId}`);
  const panel = page.getByRole('region', { name: 'Comments and emails' });
  await expect(panel.getByText('No comments or emails yet.')).toBeVisible();
  await panel.getByRole('tab', { name: 'Email' }).click();
  const form = panel.getByRole('form', { name: 'Email the client' });
  await expect(form.getByLabel('Subject:')).toHaveValue(`${client.companyName}: Kickoff ${RUN}`);
  await form.getByRole('button', { name: /^Add / }).first().click();
  await form.getByLabel('Message').fill('Please share a time for the kickoff call.');
  await form.getByRole('button', { name: 'Send email' }).click();
  await expect(form).toHaveCount(0);

  const email = panel.getByTestId('feed-email');
  await expect(email).toContainText(`${client.companyName}: Kickoff ${RUN}`);
  await expect(email).toContainText('Please share a time for the kickoff call.');

  const list = (await (await api.get(`/api/v1/inbox/threads?taskId=${taskId}&channel=EMAIL`)).json()) as { threads: Array<{ threadKey: string }> };
  const reply = await api.post('/api/v1/dev/inbox/simulate', { data: { channel: 'EMAIL', from: address, threadKey: list.threads[0]!.threadKey, body: `Thursday 3 pm works ${RUN}` } });
  expect(reply.status(), await reply.text()).toBe(201);

  await page.reload();
  await panel.getByTestId('feed-email').getByRole('button', { name: /1 reply/ }).click();
  await expect(panel.getByTestId('feed-reply')).toContainText(`Thursday 3 pm works ${RUN}`);
  await panel.getByTestId('feed-email').getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(panel.getByRole('form', { name: 'Reply' })).toBeVisible();

  // A Team Member sees the thread on their task, and is told plainly when the PM has not turned on client email.
  const memberPage = await (await browser.newContext()).newPage();
  await signIn(memberPage, MEMBER);
  await memberPage.goto(`/tasks/${taskId}`);
  const mine = memberPage.getByRole('region', { name: 'Comments and emails' });
  await expect(mine.getByTestId('feed-email')).toContainText('Please share a time for the kickoff call.');
  await mine.getByRole('tab', { name: 'Email' }).click();
  const memberForm = mine.getByRole('form', { name: 'Email the client' });
  await memberForm.getByRole('button', { name: /^Add / }).first().click();
  await memberForm.getByLabel('Message').fill('Following up on the call.');
  await memberForm.getByRole('button', { name: 'Send email' }).click();
  await expect(memberForm.getByText('Your PM has not turned on client email for you')).toBeVisible();
});
