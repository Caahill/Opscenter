// Ranking dashboard (PRD 6.4): the SEO team and PMs see it, Accounts does not.
import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test('SEO member opens Rankings and a client keyword table', async ({ page }) => {
  await signIn(page, 'member.seo@dev.local');
  await page.goto('/');
  await page.getByRole('link', { name: 'Rankings' }).first().click();
  await expect(page.getByRole('heading', { name: 'Rankings' })).toBeVisible();
  const table = page.getByRole('table', { name: 'Rankings' });
  await table.getByRole('link', { name: 'Demo Co' }).click();
  await expect(page.getByRole('heading', { name: 'Demo Co' })).toBeVisible();
  const keywords = page.getByRole('table', { name: 'Keywords' });
  await expect(keywords.getByRole('row', { name: /demo co reviews/ })).toContainText('No change');
  await expect(keywords.getByRole('row', { name: /cheap demo widgets/ })).toContainText('Dropped out');
});

test('PM sees Rankings; Accounts has no menu item and no access', async ({ page, browser }) => {
  await signIn(page, 'pm2@dev.local');
  await page.goto('/rankings');
  await expect(page.getByRole('table', { name: 'Rankings' }).getByRole('link', { name: 'Demo Co' })).toBeVisible();

  const other = await browser.newContext();
  const acc = await other.newPage();
  await signIn(acc, 'accounts@dev.local');
  await acc.goto('/');
  await expect(acc.getByRole('link', { name: 'Rankings' })).toHaveCount(0);
  await acc.goto('/rankings');
  await expect(acc.getByText('You do not have access to this page.')).toBeVisible();
  await other.close();
});
