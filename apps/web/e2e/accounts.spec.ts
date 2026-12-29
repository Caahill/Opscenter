// Accounts module (PRD 4.11): a part payment in the tracker, an expense, and matching a bank debit. Invented data only.
import { expect, test } from '@playwright/test';
import { RUN, apiAs, createClient, createProject, signIn } from './helpers';

test('Accounts records a part payment, an expense and matches the bank debit', async ({ page }) => {
  const pm = await apiAs('pm@dev.local');
  const accounts = await apiAs('accounts@dev.local');
  const client = await createClient(pm, 'Ledger Co');
  const project = await createProject(pm, client.id, 'SEO');
  const made = await pm.post('/api/v1/billing-requests', { data: { projectId: project.id, reason: 'NEW_PACKAGE', description: 'First month', amount: '10000' } });
  expect(made.status(), await made.text()).toBe(201);
  const { id } = (await made.json()) as { id: string };
  expect((await accounts.patch(`/api/v1/billing-requests/${id}`, { data: { status: 'INVOICED', invoiceNo: `PI-${RUN}` } })).status()).toBe(200);

  await signIn(page, 'accounts@dev.local');
  await page.goto(`/billing/${id}`);
  const ledger = page.getByTestId('ledger');
  const form = ledger.getByRole('form', { name: 'Record payment' });
  await form.getByLabel('GST on this invoice').fill('1800');
  await form.getByLabel('TDS').fill('1000');
  // The rest is filled in, and can be changed for a part payment.
  await expect(form.getByLabel('Amount received')).toHaveValue('10800.00');
  await form.getByLabel('Amount received').fill('5000');
  await form.getByRole('button', { name: 'Record payment' }).click();
  await expect(ledger.getByTestId('payment-row')).toHaveCount(1);
  await expect(ledger).toContainText('INR 5,800.00');

  await page.goto('/accounts');
  const row = page.getByTestId('outstanding-row').filter({ hasText: `PI-${RUN}` });
  await expect(row).toContainText('INR 11,800.00');
  await expect(row).toContainText('INR 5,800.00');
  await row.getByRole('link').click();
  await form.getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByText('Paid', { exact: true }).first()).toBeVisible();
  await expect(form).toHaveCount(0);
  await page.goto('/accounts');
  await expect(row).toHaveCount(0);

  await page.goto('/accounts/expenses?month=2026-10');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await page.getByLabel('Office expense').fill('Internet');
  await page.getByLabel('Particulars').fill(`Broadband ${RUN}`);
  await page.getByLabel('Paid amount (INR)').fill('2500');
  await page.getByLabel('Operations (INR)').fill('2000');
  await page.getByRole('button', { name: 'Save expense' }).click();
  await expect(page.getByTestId('expense-row').filter({ hasText: `Broadband ${RUN}` })).toContainText('Not matched');
  await expect(page.getByTestId('expense-row').filter({ hasText: `Broadband ${RUN}` })).toContainText('31 Oct 2026');

  await page.goto('/accounts/reconcile?month=2026-10');
  await page.getByLabel('Description on the statement').fill(`NEFT broadband ${RUN}`);
  await page.getByLabel('Debit amount').fill('2500');
  await page.getByRole('button', { name: 'Add debit' }).click();
  const debit = page.getByTestId('debit-row').filter({ hasText: `NEFT broadband ${RUN}` });
  await debit.getByRole('button', { name: 'Match expenses' }).click();
  await debit.getByLabel(new RegExp(`Broadband ${RUN}`)).check();
  await expect(debit).toContainText('The amounts agree.');
  await debit.getByRole('button', { name: 'Save match' }).click();
  await expect(debit.getByText('Matched', { exact: true })).toBeVisible();
  await expect(page.getByTestId('open-expense').filter({ hasText: `Broadband ${RUN}` })).toHaveCount(0);

  // Everyone else is turned away.
  await page.context().clearCookies();
  await signIn(page, 'pm@dev.local');
  await expect(page.getByRole('link', { name: 'Accounts', exact: true })).toHaveCount(0);
  await page.goto('/accounts/expenses');
  await expect(page.getByRole('button', { name: 'Add expense' })).toHaveCount(0);
});
