// Admin > Duplicate clients (PRD 1.2) and the ClickUp part of Admin > Import (PRD 7.2). Invented data only.
import { expect, test } from '@playwright/test';
import { apiAs, createProject, RUN, signIn } from './helpers';

test('Admin checks what moves, then merges two records of one client', async ({ page }) => {
  const api = await apiAs('pm@dev.local');
  const add = async (data: object) => (await (await api.post('/api/v1/clients', { data: { market: 'AU', ...data } })).json()) as { id: string };
  const name = `Twin${RUN} Example`;
  const site = `twin${RUN}example.com.au`;
  const keep = await add({ companyName: name });
  const extra = await add({ companyName: site, website: site });
  await createProject(api, keep.id, 'SEO');
  await createProject(api, keep.id, 'AMC');
  await createProject(api, extra.id, 'SEO');

  await signIn(page, 'admin@dev.local');
  await page.goto('/admin/duplicates');
  const group = page.getByTestId('duplicate-group').filter({ hasText: name });
  await expect(group).toContainText(site);
  await group.getByRole('button', { name: 'Check' }).click();
  const preview = page.getByTestId('merge-preview');
  await expect(preview).toContainText(`Keep: ${name}`);
  await expect(preview).toContainText('Projects 1');
  await expect(preview).toContainText('Both have open work in SEO');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/merge.png` });

  await preview.getByRole('button', { name: 'Merge' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('cannot be undone');
  await dialog.getByRole('button', { name: 'Merge' }).click();
  await expect(page.getByTestId('merge-done')).toContainText(`${site} was merged into`);
  await expect(page.getByTestId('duplicate-group').filter({ hasText: name })).toHaveCount(0);

  await page.getByTestId('merge-done').getByRole('link', { name }).click();
  await expect(page.getByTestId('client-project')).toHaveCount(3);
});

test('Duplicate clients is closed to a PM', async ({ page }) => {
  await signIn(page, 'pm@dev.local');
  await page.goto('/admin/duplicates');
  await expect(page.getByTestId('merge-preview')).toHaveCount(0);
  await expect(page.getByLabel('Client to keep')).toHaveCount(0);
});

test('The ClickUp preview says what Import would change', async ({ page }) => {
  await signIn(page, 'admin@dev.local');
  await page.goto('/admin/import');
  const csv = ['Folder,List,Task ID,Task Name,Status,Created,Due Date,Priority', `SEO,Advanced seo,e2e${RUN},adv${RUN}-example.com,backlinks,2026-03-03,2026-04-01,1`].join('\n');
  await page.getByLabel('Files to import').setInputFiles({ name: 'clickup-export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.getByRole('button', { name: 'Preview' }).click();
  const changes = page.getByTestId('clickup-changes');
  await expect(changes).toContainText('New: 1 client and 1 project');
  await expect(changes).toContainText('Moved from the SEO board to Advanced SEO: 0 projects');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/import.png` });
});
