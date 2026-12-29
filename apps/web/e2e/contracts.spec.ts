// Contracts (PRD 4.9): a won quotation's contract is checked, sent, signed and invoiced. Invented data only.
import { expect, test } from '@playwright/test';
import { RUN, apiAs, createProject, signIn } from './helpers';

test('the PM sends a contract, uploads the signed PDF and asks for the invoice', async ({ page }) => {
  const pm = await apiAs('pm@dev.local');
  const me = (await (await pm.get('/api/v1/me')).json()) as { id: string };
  const lead = (await (
    await pm.post('/api/v1/leads', { data: { companyName: `Contract Lead ${RUN}`, market: 'IN', pmId: me.id, contact: { name: 'Test Person', email: `contract.${RUN}@example.com` } } })
  ).json()) as { id: string; newContactId: string };
  const quote = (await (
    await pm.post('/api/v1/quotes', { data: { clientId: lead.id, contactId: lead.newContactId, currency: 'INR', items: [{ name: 'SEO Plan', unit: 'MONTHLY', price: '20000', timeline: [] }] } })
  ).json()) as { id: string };
  expect((await pm.post(`/api/v1/quotes/${quote.id}/send`)).ok()).toBe(true);

  await signIn(page, 'pm@dev.local');
  await page.goto(`/quotes/${quote.id}`);
  await page.getByRole('button', { name: 'Mark won' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Mark won' }).click();
  await page.getByRole('link', { name: /Open contract C-/ }).click();
  await page.waitForURL(/\/contracts\/[^/]+$/);

  // The standard terms have gaps, so this contract gets its own.
  await expect(page.getByRole('button', { name: 'Send to client' })).toBeDisabled();
  await expect(page.getByText('Still to fill in:')).toBeVisible();
  await page.getByLabel('Number of months').fill('500');
  await expect(page.getByRole('button', { name: 'Save details' })).toBeDisabled();
  await page.getByLabel('Number of months').fill('12');
  await page.getByRole('button', { name: 'Change terms for this contract' }).click();
  const sections = page.getByRole('group', { name: 'More sections' });
  for (let i = 0; i < 40 && (await sections.getByRole('button', { name: 'Remove section 2' }).count()); i++) await sections.getByRole('button', { name: 'Remove section 2' }).click();
  await sections.getByLabel('Section 1 title').fill('Payment');
  await sections.getByLabel('Section 1 lines').fill('Invoices are due within 15 days.');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByTestId('contract-terms')).toContainText('1. Payment');
  await expect(page.getByText('12 months')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use standard terms' })).toBeVisible();

  await page.getByRole('button', { name: 'Send to client' }).click();
  await page.getByRole('button', { name: 'Send contract' }).click();
  await expect(page.getByText('Waiting for signature')).toBeVisible();

  await page.getByLabel('Signed PDF').setInputFiles({ name: 'signed.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  await page.getByRole('button', { name: 'Upload and mark signed' }).click();
  await expect(page.getByRole('link', { name: 'Open signed PDF' })).toBeVisible();

  // No project yet: the form says what to do. With one, it is filled in from the contract.
  await page.getByRole('link', { name: 'Ask for invoice' }).click();
  await expect(page.getByText('has no project yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send to Accounts' })).toBeDisabled();
  await createProject(pm, lead.id, 'SEO');
  await page.reload();
  await expect(page.getByLabel('Amount')).toHaveValue('20000.00');
  await expect(page.getByLabel('What to bill')).toHaveValue(/^Contract C-\d+: SEO Plan\. Amount is before GST \(18%\)\.$/);
  await page.getByRole('button', { name: 'Send to Accounts' }).click();
  await page.waitForURL(/\/billing\/[^/?]+$/);

  await page.goto('/contracts?status=SIGNED');
  const row = page.getByTestId('contract-row').filter({ hasText: `Contract Lead ${RUN}` });
  await expect(row).toContainText('Signed');
  await row.getByRole('link').click();
  await expect(page.getByRole('link', { name: 'Requested' })).toBeVisible();
});
