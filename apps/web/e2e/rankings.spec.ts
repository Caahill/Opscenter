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
  const run = page.getByRole('table', { name: 'Runs' }).getByRole('row').filter({ hasText: 'Demo Co' }).filter({ has: page.getByRole('link', { name: /^Download Excel/ }) }).first();
  await run.getByRole('link', { name: 'View' }).click();
  // The finished run downloads as Excel from a button that says so.
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download Excel', exact: true }).click();
  expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
  await expect(page.getByRole('table', { name: 'Keywords' }).getByRole('row', { name: /demo widgets near me/ })).toContainText('▲ 4');
  // Clients tab: a client's latest run.
  await tabs.getByRole('link', { name: 'Clients' }).click();
  const table = page.getByRole('table', { name: 'Rankings' });
  await table.getByRole('link', { name: 'Demo Co', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Demo Co' })).toBeVisible();
  const keywords = page.getByRole('table', { name: 'Keywords' });
  await expect(keywords.getByRole('row', { name: /demo co reviews/ })).toContainText('No change');
  await expect(keywords.getByRole('row', { name: /cheap demo widgets/ })).toContainText('Dropped out');
});

test('PM sees Rankings; Accounts has no menu item and no access', async ({ page, browser }) => {
  await signIn(page, 'pm2@dev.local');
  await page.goto('/rankings/clients');
  await expect(page.getByRole('table', { name: 'Rankings' }).getByRole('link', { name: 'Demo Co', exact: true })).toBeVisible();

  const other = await browser.newContext();
  const acc = await other.newPage();
  await signIn(acc, 'accounts@dev.local');
  await acc.goto('/');
  await expect(acc.getByRole('link', { name: 'Rankings' })).toHaveCount(0);
  for (const path of ['/rankings', '/rankings/runs', '/rankings/new', '/rankings/slots', '/rankings/reports', '/rankings/clients', '/rankings/manage']) {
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
    const change = page.getByRole('alertdialog').getByRole('button', { name: 'Change template' });
    await page.getByRole('button', { name: 'Google Analytics' }).click();
    await change.click();
    await expect(page.getByText('Fill in the [bracketed] parts first.')).toBeVisible();
    await page.getByRole('button', { name: 'Regular' }).click();
    await change.click();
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

test('the client picker lists only clients with a ranking run and can be searched', async ({ page }) => {
  await signIn(page, 'admin@dev.local');
  await page.goto('/rankings/clients');
  const ranked = new Set(await page.getByRole('table', { name: 'Rankings' }).locator('td:first-child a[href*="?team="]').allInnerTexts());
  await page.goto('/rankings');
  const picker = page.getByRole('combobox', { name: 'Client' });
  await picker.click();
  const names = (await page.getByRole('option').allInnerTexts()).filter((n) => n !== 'All clients');
  expect(new Set(names)).toEqual(ranked);
  await picker.fill('demo');
  await page.getByRole('option', { name: 'Demo Co' }).click();
  await expect(page).toHaveURL(/client=/);
  await expect(picker).toHaveValue('Demo Co');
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

test('SEO member saves a client note on Clients', async ({ page }) => {
  await signIn(page, 'member.seo@dev.local');
  await page.goto('/rankings/manage');
  const note = `e2e note ${Date.now()}`;
  const row = page.getByRole('table', { name: 'Rankings' }).getByRole('row').filter({ hasText: 'Demo Co' });
  await row.getByRole('button', { name: 'Edit' }).click();
  const dialog = page.getByRole('dialog', { name: 'Demo Co' });
  await dialog.getByRole('textbox', { name: 'Notes' }).fill(note);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText(note);
});

// An invented keyword file (example.com only): 4 rows to check, row 6 has no Location.
const KEYWORD_XLSX = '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';

test('SEO member uploads a keyword file, starts it as urgent, cancels and deletes it', async ({ page }) => {
  await signIn(page, 'member.seo@dev.local');
  await page.goto('/rankings/runs');
  await page.getByRole('link', { name: '+ New run' }).click();
  await expect(page).toHaveURL(/\/rankings\/new/);
  await page.getByRole('combobox', { name: 'Client' }).fill('demo');
  await page.getByRole('option', { name: 'Demo Co' }).click();
  await page.getByLabel('Keyword Excel').setInputFiles({ name: 'Demo Co keywords.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(KEYWORD_XLSX, 'base64') });
  // The file is read before anything is saved.
  const status = page.getByRole('status');
  await expect(status).toContainText('4 keywords ready');
  await expect(status).toContainText('Row 6: Missing Location');
  await page.getByRole('button', { name: 'Upload and create run' }).click();
  const start = page.getByRole('group', { name: 'Start this run' });
  await expect(start).toContainText('Check 4 keywords on Google?');
  await start.getByRole('checkbox', { name: 'Urgent' }).click();
  await expect(start.getByRole('button', { name: 'Start as urgent' })).toBeDisabled();
  await start.getByRole('textbox', { name: 'Why is it urgent?' }).fill('Report is due today');
  await start.getByRole('button', { name: 'Start as urgent' }).click();
  await expect(start).toHaveCount(0);
  const url = page.url();
  await page.goto('/rankings/runs');
  await expect(page.getByRole('list', { name: 'Run queue' }).getByRole('listitem').first()).toContainText('Report is due today');
  await page.goto(url);
  await page.getByRole('button', { name: 'Cancel run' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel run' }).click();
  await expect(page.getByText('Cancelled')).toBeVisible();
  await page.getByRole('button', { name: 'Delete run' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete run' }).click();
  await expect(page).toHaveURL(/\/rankings\/runs$/);
  await expect(page.locator(`a[href="${new URL(url).pathname}"]`)).toHaveCount(0);
});

test('SEO member ticks a client, sets its report type and filters by it', async ({ page }) => {
  await signIn(page, 'member.seo@dev.local');
  await page.goto('/rankings/clients');
  const row = page.getByRole('table', { name: 'Rankings' }).getByRole('row').filter({ hasText: 'Demo Co' });
  await expect(row.getByRole('link', { name: /^Download Excel/ })).toBeVisible();
  for (const type of ['Standard', 'Not confirmed']) {
    await row.getByRole('checkbox', { name: 'Tick Demo Co' }).click();
    const bar = page.getByRole('group', { name: 'Ticked clients' });
    await bar.getByRole('combobox').selectOption({ label: type });
    await bar.getByRole('button', { name: 'Set report type' }).click();
    await expect(bar).toHaveCount(0);
    await expect(row.getByText(type, { exact: true })).toBeVisible();
  }
  await page.getByRole('navigation', { name: 'Show clients' }).getByRole('link', { name: /Report not confirmed/ }).click();
  await expect(page).toHaveURL(/show=unconfirmed/);
  await expect(row).toBeVisible();
});

// An invented old ranking report (Demo Co, example.com only): Keyword plus two date columns.
const OLD_REPORT_XLSX = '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';

test('SEO member uploads a previous ranking on Clients and removes it', async ({ page }) => {
  await signIn(page, 'member.seo@dev.local');
  await page.goto('/rankings/manage');
  const row = page.getByRole('table', { name: 'Rankings' }).getByRole('row').filter({ hasText: 'Demo Co' });
  await row.getByRole('button', { name: 'Previous ranking' }).click();
  const dialog = page.getByRole('dialog', { name: 'Previous ranking' });
  await dialog.getByLabel('Previous ranking Excel').setInputFiles({ name: 'Demo Co old report.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(OLD_REPORT_XLSX, 'base64') });
  await dialog.getByRole('button', { name: 'Upload' }).click();
  await expect(dialog.getByRole('status')).toContainText('Read 3 keywords from the column "30th November 2026"');
  await expect(dialog).toContainText('In use: 30 Nov 2026, 3 keywords');
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await expect(dialog).not.toContainText('Demo Co old report.xlsx');
});

test('Rankings Status tab is for Admin only', async ({ page }) => {
  await signIn(page, 'admin@dev.local');
  await page.goto('/rankings/status');
  await expect(page.getByRole('heading', { name: 'Runs with keywords not checked' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Rank checks' })).toBeVisible();
  await signIn(page, 'member.seo@dev.local');
  await page.goto('/rankings');
  await expect(page.getByRole('navigation', { name: 'Rankings sections' }).getByRole('link', { name: 'Status' })).toHaveCount(0);
});
