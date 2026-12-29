// Quotation templates (PRD 4.6): Admin's editor, and a quotation that takes its scope from a template.
// Invented data only.
import { expect, test } from '@playwright/test';
import { RUN, apiAs, signIn } from './helpers';

test('Admin adds a template with plans, links a price to it and a quotation takes its scope', async ({ page }) => {
  const name = `Demo service ${RUN}`;
  const pm = await apiAs('pm@dev.local');
  const me = (await (await pm.get('/api/v1/me')).json()) as { id: string };
  const company = `Quote Lead ${RUN}`;
  const lead = await pm.post('/api/v1/leads', { data: { companyName: company, market: 'IN', pmId: me.id, contact: { name: 'Test Person', email: `quote.${RUN}@example.com` } } });
  expect(lead.status()).toBe(201);

  await signIn(page, 'admin@dev.local');
  await page.goto('/admin/quote-templates');
  await expect(page.getByTestId('template-row').filter({ hasText: 'Social Pro Plus' })).toBeVisible();
  await page.getByRole('button', { name: 'Add a template' }).click();
  await page.getByLabel('Template name').fill(name);
  await page.getByLabel('Plans', { exact: true }).fill('Basic\nPlus');
  await page.getByLabel('Included', { exact: true }).fill('Posts | 8');
  await expect(page.getByText('needs 2 values, one per plan.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await page.getByLabel('Included', { exact: true }).fill('Posts | 8 | 12\nStrategy call | No | Yes');
  await page.getByLabel('Service terms').fill('[number] rounds of changes');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const card = page.getByTestId('template-row').filter({ hasText: name });
  await expect(card).toContainText('Basic, Plus');
  await expect(card).toContainText('Still to fill in: [number]');

  await page.goto('/admin/quote-prices');
  await page.getByRole('button', { name: 'Add a service' }).click();
  await page.getByLabel('Group').fill('Demo');
  await page.getByLabel('Service name').fill(name);
  await page.getByLabel('Starting price').fill('1000');
  await page.getByLabel('Template', { exact: true }).selectOption({ label: name });
  await page.getByLabel('Plan', { exact: true }).selectOption('Plus');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('price-row').filter({ hasText: name })).toContainText(`template: ${name}, Plus`);

  // The PM makes the quotation: the plan's scope is filled in and can be changed for this client.
  await page.context().clearCookies();
  await signIn(page, 'pm@dev.local');
  await page.goto('/quotes/new');
  await page.getByRole('combobox', { name: 'Client or lead' }).fill(company);
  await page.getByRole('option', { name: new RegExp(company) }).click();
  await page.getByRole('button', { name: `+ ${name}` }).click();
  const line = page.getByRole('group', { name: 'Service 1', exact: true });
  await expect(line).toContainText('Still to fill in: [number]');
  await line.getByText('Scope and terms: Plus').click();
  await expect(line.getByLabel('Included', { exact: true })).toHaveValue('Posts | 12\nStrategy call');
  // Switching the plan fills the scope in again.
  await line.getByLabel('Plan', { exact: true }).selectOption('Basic');
  await expect(line.getByLabel('Included', { exact: true })).toHaveValue('Posts | 8');
  await line.getByLabel('Service terms').fill('2 rounds of changes');
  await expect(line).not.toContainText('Still to fill in');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.waitForURL(/\/quotes\/(?!new)[^/]+$/);
  await page.getByText('Scope and terms: Basic').click();
  await expect(page.getByTestId('quote-items')).toContainText('2 rounds of changes');

  // A service with plans needs one picked.
  await page.goto('/quotes/new');
  await page.getByRole('button', { name: '+ SEO + AEO + GEO' }).click();
  await expect(page.getByText('Pick a plan to fill in the scope.')).toBeVisible();
});
