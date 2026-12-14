// Daily Log (PRD 1.5): the client field is one searchable dropdown, and it only offers active clients.
import { expect, test } from '@playwright/test';
import { apiAs, createClient, createProject, signIn } from './helpers';

const PM = 'pm@dev.local';

test('PRD 1.5: the Daily Log client field searches active clients only, and logs work against the pick', async ({ page }) => {
  const api = await apiAs(PM);
  const active = await createClient(api, 'E2E Log Active');
  await createProject(api, active.id, 'SEO');
  const inactive = await createClient(api, 'E2E Log Inactive');
  await createProject(api, inactive.id, 'SEO');
  expect((await api.patch(`/api/v1/clients/${inactive.id}`, { data: { status: 'CHURNED' } })).status()).toBe(200);

  await signIn(page, PM);
  await page.goto('/daily-log');
  const form = page.getByRole('form', { name: 'Log your work' });
  // No separate "find a client" box any more: the dropdown itself is the search.
  await expect(form.getByLabel('Find a client')).toHaveCount(0);
  const client = form.getByRole('combobox', { name: 'Client / project' });

  await client.click();
  await client.fill(inactive.companyName);
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(0);
  await expect(page.getByText('No active client matches')).toBeVisible();

  await client.fill(active.companyName);
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1);
  await client.press('Enter');
  await expect(client).toHaveValue(active.companyName);

  await form.getByLabel('What did you work on?').fill('Keyword mapping');
  await form.getByLabel('Activity').selectOption({ index: 1 });
  await form.getByLabel('Product').selectOption({ index: 1 });
  await form.getByLabel('Hours').selectOption('1');
  await form.getByRole('button', { name: /Add to log/ }).click();
  await expect(form.getByRole('status')).toContainText(/Added/);
});
