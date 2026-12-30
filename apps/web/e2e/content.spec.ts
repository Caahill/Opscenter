// Content Tracker (PRD 1.5): an SEO member adds blogs and ticks them through the steps; someone
// outside the SEO teams without extra access does not see it. Demo Co only (invented data).
import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test('SEO member adds two blogs for Demo Co and moves one forward', async ({ page }) => {
  await signIn(page, 'member.seo@dev.local');
  await page.goto('/content?month=2031-03');
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Client' }).fill('Demo Co');
  await page.getByRole('option', { name: 'Demo Co' }).click();
  await dialog.getByLabel('How many').fill('2');
  await dialog.getByRole('button', { name: 'Add' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Everyone' }).click();
  await expect(page.getByText('Blog 1')).toBeVisible();
  await expect(page.getByText('Blog 2')).toBeVisible();
  await page.getByRole('button', { name: 'Mark written' }).first().click();
  await expect(page.getByRole('button', { name: 'Images ready' })).toBeVisible();
});

test('Content Tracker is not in the menu for Accounts', async ({ page }) => {
  await signIn(page, 'accounts@dev.local');
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Content Tracker' })).toHaveCount(0);
});
