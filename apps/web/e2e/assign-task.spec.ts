// Assign task (PRD 1.5 team queue, Loop parity): two-column box with a searchable client picker
// that only offers active clients, and the task lands on My tasks.
import { expect, test } from '@playwright/test';
import { apiAs, createClient, createProject, RUN, signIn } from './helpers';

const PM = 'pm@dev.local';

test('PRD 1.5: assign a task to yourself with a searched client', async ({ page }) => {
  const pm = await apiAs(PM);
  const client = await createClient(pm, 'E2E Assign Picker');
  await createProject(pm, client.id, 'SEO');
  const title = `Assigned ${RUN}`;

  await signIn(page, PM);
  await page.goto('/my-tasks');
  await page.getByRole('button', { name: 'Assign task' }).click();
  const form = page.getByRole('form', { name: 'Assign a task' });
  await form.getByLabel('Task').fill(title);
  await form.getByRole('button', { name: 'Assign task' }).click();
  await expect(form.getByText(/Please fill: assign to, client/)).toBeVisible();

  const to = form.getByLabel('Assign to');
  const me = await to.locator('option', { hasText: '(me)' }).getAttribute('value');
  await to.selectOption(me!);
  const picker = form.getByRole('combobox', { name: 'Client / project' });
  await picker.click();
  await picker.fill(client.companyName);
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1);
  await picker.press('Enter');
  await form.getByRole('button', { name: 'Assign task' }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByTestId('my-task').filter({ hasText: title })).toBeVisible();
});
