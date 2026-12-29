// NDA requests from the client page (PRD, NDA requests). Invented data only.
import { expect, test } from '@playwright/test';
import { apiAs, createClient, RUN, signIn } from './helpers';

test('An NDA can be requested right after adding the first contact, without a refresh', async ({ page }) => {
  const client = await createClient(await apiAs('pm@dev.local'), 'Nda Co');
  await signIn(page, 'pm@dev.local');
  await page.goto(`/clients/${client.id}`);
  const nda = page.getByTestId('client-ndas');
  await expect(nda.getByRole('button', { name: 'Request NDA' })).toBeDisabled();

  await page.getByRole('button', { name: 'Add contact' }).click();
  await page.getByPlaceholder('Name', { exact: true }).fill('Test Person');
  await page.getByPlaceholder('Email', { exact: true }).fill(`nda.${RUN}@example.com`);
  await page.getByRole('button', { name: 'Save contact' }).click();

  await nda.getByRole('button', { name: 'Request NDA' }).click();
  const form = nda.getByRole('form', { name: 'Request NDA' });
  await form.getByRole('button', { name: 'Request NDA' }).click();
  await expect(form).toHaveCount(0);
  await expect(nda.getByRole('listitem')).toHaveCount(1);
  await expect(nda).not.toContainText('No NDA yet.');
});
