// New client form: the email domain box explains itself when someone types a full address or a
// personal mail provider, instead of a technical validation error.
import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test('New client: a full email or a Gmail domain gets a plain explanation', async ({ page }) => {
  await signIn(page, 'pm@dev.local');
  await page.goto('/clients');
  await page.getByRole('button', { name: 'New client' }).click();
  const form = page.getByRole('form', { name: 'New client' });
  await form.getByLabel('Company name').fill('Typo Test Co');
  const domains = form.getByLabel('Client email domain (optional)');

  await domains.fill('someone@gmail.com');
  await form.getByRole('button', { name: 'Create client' }).click();
  await expect(form.getByRole('alert')).toContainText('gmail.com is a personal mail provider');

  await domains.fill('owner@democlient.example.com');
  await form.getByRole('button', { name: 'Create client' }).click();
  await expect(form.getByRole('alert')).toContainText('Put only the part after the @, like democlient.example.com');
  await expect(page).toHaveURL(/\/clients$/);
});
