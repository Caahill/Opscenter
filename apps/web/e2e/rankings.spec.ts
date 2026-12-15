// Ranking dashboard (PRD 6.4): the SEO team and PMs see it, Accounts does not.
import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test('SEO member opens Rankings and a client keyword table', async ({ page }) => {
  await signIn(page, 'member.seo@dev.local');
  await page.goto('/');
  await page.getByRole('link', { name: 'Rankings' }).first().click();
  await expect(page.getByRole('heading', { name: 'Rankings' })).toBeVisible();
  // Overview: totals and the latest runs.
  await expect(page.getByRole('list', { name: 'Recent runs' }).getByText('Demo Co').first()).toBeVisible();
  // Runs tab: open the newest run.
  const tabs = page.getByRole('navigation', { name: 'Rankings sections' });
  await tabs.getByRole('link', { name: 'Runs' }).click();
  await page.getByRole('table', { name: 'Runs' }).getByRole('link').first().click();
  await expect(page.getByRole('table', { name: 'Keywords' }).getByRole('row', { name: /demo widgets near me/ })).toContainText('▲ 4');
  // Clients tab: a client's latest run.
  await tabs.getByRole('link', { name: 'Clients' }).click();
  const table = page.getByRole('table', { name: 'Rankings' });
  await table.getByRole('link', { name: 'Demo Co' }).click();
  await expect(page.getByRole('heading', { name: 'Demo Co' })).toBeVisible();
  const keywords = page.getByRole('table', { name: 'Keywords' });
  await expect(keywords.getByRole('row', { name: /demo co reviews/ })).toContainText('No change');
  await expect(keywords.getByRole('row', { name: /cheap demo widgets/ })).toContainText('Dropped out');
});

test('PM sees Rankings; Accounts has no menu item and no access', async ({ page, browser }) => {
  await signIn(page, 'pm2@dev.local');
  await page.goto('/rankings/clients');
  await expect(page.getByRole('table', { name: 'Rankings' }).getByRole('link', { name: 'Demo Co' })).toBeVisible();

  const other = await browser.newContext();
  const acc = await other.newPage();
  await signIn(acc, 'accounts@dev.local');
  await acc.goto('/');
  await expect(acc.getByRole('link', { name: 'Rankings' })).toHaveCount(0);
  for (const path of ['/rankings', '/rankings/runs', '/rankings/clients']) {
    await acc.goto(path);
    await expect(acc.getByText('You do not have access to this page.')).toBeVisible();
    await expect(acc.getByRole('navigation', { name: 'Rankings sections' })).toHaveCount(0);
  }
  await other.close();
});
