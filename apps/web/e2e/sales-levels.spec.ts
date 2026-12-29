// Sales levels (PRD 4.8): Admin sets a level and who someone reports to. Invented data only.
import { expect, test } from '@playwright/test';
import { RUN, apiAs, signIn } from './helpers';

test('Admin makes someone a Team Leader and an executive report to them', async ({ page }) => {
  const admin = await apiAs('admin@dev.local');
  const teams = (await (await admin.get('/api/v1/teams')).json()) as Array<{ id: string; department: string }>;
  const teamId = teams.find((t) => t.department === 'PRE_SALES')!.id;
  const [lead, exec] = [`Lee Lead ${RUN}`, `Eve Exec ${RUN}`];
  for (const name of [lead, exec]) {
    const res = await admin.post('/api/v1/users', { data: { email: `${name.toLowerCase().replace(/ /g, '.')}@dev.local`, name, roles: ['TEAM_MEMBER'], teamId } });
    expect(res.status(), await res.text()).toBe(201);
  }
  await signIn(page, 'admin@dev.local');
  await page.goto('/admin/sales-levels');
  // By its own dropdown: a Team Leader's name also shows in the executives' rows.
  const row = (name: string) => page.getByTestId('sales-person').filter({ has: page.getByLabel(`Level for ${name}`) });
  await expect(row(exec)).toContainText('Default level, not set yet');
  await page.getByLabel(`Level for ${lead}`).selectOption('Team Leader');
  await expect(row(lead)).toContainText('Sees their own team');
  await page.getByLabel(`${exec} reports to`).selectOption(`Reports to ${lead}`);
  await expect(row(exec)).not.toContainText('Default level');
  await page.reload();
  await expect(page.getByLabel(`${exec} reports to`).locator('option:checked')).toHaveText(`Reports to ${lead}`);
  // No longer a Team Leader: nobody reports to them.
  await page.getByLabel(`Level for ${lead}`).selectOption('Executive');
  await expect(page.getByLabel(`${exec} reports to`)).toHaveValue('');
});
