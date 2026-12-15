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
  for (const path of ['/rankings', '/rankings/runs', '/rankings/slots', '/rankings/reports', '/rankings/clients', '/rankings/manage']) {
    await acc.goto(path);
    await expect(acc.getByText('You do not have access to this page.')).toBeVisible();
    await expect(acc.getByRole('navigation', { name: 'Rankings sections' })).toHaveCount(0);
  }
  await other.close();
});

test('PM writes the ranking report email and sends it with the keyword table', async ({ page }) => {
  await signIn(page, 'pm@dev.local');
  await page.goto('/rankings/reports');
  // The demo run of 15 Dec. The e2e database is kept between runs, so it may already have a draft or be sent.
  const row = page.getByRole('table', { name: 'Reports' }).getByRole('row').filter({ hasText: 'Demo Co' }).filter({ hasNotText: 'SERP Console' }).first();
  const open = row.getByRole('button', { name: 'Write email' }).or(row.getByRole('link', { name: /Open draft|View/ }));
  const alreadySent = (await row.getByRole('link', { name: 'View' }).count()) > 0;
  await open.click();
  if (!alreadySent) {
    await expect(page.getByRole('textbox').first()).toHaveValue(/^Demo Co Keyword Ranking Report /);
    // The Google Analytics template has numbers to fill in, so it cannot go out as it is.
    await page.getByRole('button', { name: 'Google Analytics' }).click();
    await expect(page.getByText('Fill in the [bracketed] parts first.')).toBeVisible();
    await page.getByRole('button', { name: 'Regular' }).click();
    await expect(page.getByText('Fill in the [bracketed] parts first.')).toHaveCount(0);
    // Other e2e tests add contacts to Demo Co: pick the first one with an email, unless one is picked already.
    if ((await page.locator('[role=checkbox][aria-label^="To: "][aria-checked=true]').count()) === 0) {
      await page.locator('[role=checkbox][aria-label^="To: "]:not([disabled])').first().click();
    }
    await page.getByRole('button', { name: 'Approve and send' }).click();
    const dialog = page.getByRole('dialog', { name: 'Approve and send' });
    await expect(dialog).toContainText('Send to');
    await expect(dialog).toContainText('Keyword Ranking Report');
    await dialog.getByRole('button', { name: 'Send email' }).click();
  }
  await expect(page.getByText("The email is also in the client's inbox thread")).toBeVisible();
  await page.goto('/rankings/reports');
  await expect(page.getByRole('table', { name: 'Reports' }).getByRole('link', { name: 'View' })).toBeVisible();
});

test('SEO member books a run slot and removes it', async ({ page }) => {
  await signIn(page, 'member.seo@dev.local');
  await page.goto('/rankings/slots');
  const note = `e2e slot ${Date.now()}`;
  await page.getByRole('button', { name: 'Book a run slot' }).click();
  const dialog = page.getByRole('dialog', { name: 'Book a run slot' });
  // Only one team to book for, so no team picker.
  await expect(dialog.getByRole('combobox')).toHaveCount(2);
  await dialog.getByRole('textbox', { name: 'Note' }).fill(note);
  await dialog.getByRole('button', { name: 'Book slot' }).click();
  await expect(dialog).toHaveCount(0);
  const row = page.getByRole('table', { name: 'Run slots' }).getByRole('row').filter({ hasText: note });
  await expect(row).toContainText('Booked by Manoj Member');
  await expect(row).toContainText('All active clients');
  await row.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await expect(row).toHaveCount(0);
});

test('SEO member saves a client note in Client management', async ({ page }) => {
  await signIn(page, 'member.seo@dev.local');
  await page.goto('/rankings/manage');
  const note = `e2e note ${Date.now()}`;
  const row = page.getByRole('table', { name: 'Client management' }).getByRole('row').filter({ hasText: 'Demo Co' });
  await row.getByRole('button', { name: 'Edit' }).click();
  const dialog = page.getByRole('dialog', { name: 'Demo Co' });
  await dialog.getByRole('textbox', { name: 'Notes' }).fill(note);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText(note);
});
