// Sales incentives (PRD 4.10): Admin sets the %, a sale credits the sales person, Accounts marks it paid
// out once the client has paid. Invented data only.
import { expect, test } from '@playwright/test';
import { RUN, apiAs, createClient, createProject, signIn } from './helpers';

test('an incentive goes from the % to paid out', async ({ page }) => {
  const admin = await apiAs('admin@dev.local');
  // Start with no rate, also when the test database was used before.
  expect((await admin.put('/api/v1/incentive-rates/SPEED_AUDIT', { data: { percent: null } })).ok()).toBe(true);
  const teams = (await (await admin.get('/api/v1/teams')).json()) as Array<{ id: string; department: string }>;
  const seller = `Sia Seller ${RUN}`;
  const email = `sia.${RUN}@dev.local`;
  const made = await admin.post('/api/v1/users', { data: { email, name: seller, roles: ['TEAM_MEMBER'], teamId: teams.find((t) => t.department === 'PRE_SALES')!.id } });
  expect(made.status(), await made.text()).toBe(201);
  const pm = await apiAs('pm@dev.local');
  const client = await createClient(pm, 'Incentive Co');
  const project = await createProject(pm, client.id, 'SPEED_AUDIT');

  await signIn(page, 'admin@dev.local');
  await page.goto('/admin/incentive-rates');
  const rate = page.getByTestId('rate-row').filter({ hasText: 'Speed' });
  await rate.getByRole('textbox').fill('150');
  await expect(rate.getByRole('button', { name: 'Save' })).toBeDisabled();
  await rate.getByRole('textbox').fill('7.5');
  await rate.getByRole('button', { name: 'Save' }).click();
  await expect(rate.getByRole('button', { name: 'Save' })).toBeDisabled();
  await page.reload();
  await expect(rate.getByRole('textbox')).toHaveValue('7.5');

  const sales = await apiAs(email);
  const res = await sales.post('/api/v1/billing-requests', { data: { projectId: project.id, reason: 'NEW_PACKAGE', description: 'Speed audit', amount: '8000' } });
  expect(res.status(), await res.text()).toBe(201);
  const request = (await res.json()) as { id: string };

  // Admin corrects the % on this request.
  await page.goto(`/billing/${request.id}`);
  const card = page.getByTestId('request-incentive');
  await expect(card).toContainText(seller);
  await expect(card).toContainText('7.5% of');
  await expect(card).toContainText('600');
  await card.getByRole('button', { name: 'Change incentive' }).click();
  await card.getByLabel('Incentive %').fill('10');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).toContainText('10% of');
  await expect(card).toContainText('Client has not paid yet');

  const accounts = await apiAs('accounts@dev.local');
  for (const data of [{ status: 'INVOICED', invoiceNo: `INV-${RUN}` }, { status: 'PAID' }]) expect((await accounts.patch(`/api/v1/billing-requests/${request.id}`, { data })).status()).toBe(200);

  await page.context().clearCookies();
  await signIn(page, 'accounts@dev.local');
  await page.goto('/incentives?state=READY');
  const row = page.getByTestId('incentive-row').filter({ hasText: seller });
  await expect(row).toContainText('800');
  await row.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Mark paid out (1)' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Mark paid out' }).click();
  await expect(row).toHaveCount(0);

  await page.context().clearCookies();
  await signIn(page, email);
  await page.goto('/incentives');
  await expect(page.getByTestId('incentive-row')).toHaveCount(1);
  await expect(page.getByTestId('incentive-row')).toContainText('Paid out');
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
});
