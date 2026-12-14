// Weekly Plan (PRD 1.5): "+ Add" under a day, a searchable client picker that needs a choice, and a
// card that opens to change its day and status.
import { expect, test } from '@playwright/test';
import { apiAs, createClient, createProject, RUN, signIn } from './helpers';

const MEMBER = 'member.seo@dev.local';
const PM = 'pm@dev.local';

test('PRD 1.5: plan work under a day, with an active client, then move it and mark it done', async ({ page }) => {
  const pm = await apiAs(PM);
  const client = await createClient(pm, 'E2E Weekly Priority');
  await createProject(pm, client.id, 'SEO');
  const title = `Plan ${RUN}`;

  await signIn(page, MEMBER);
  await page.goto('/weekly-plan');
  const days = page.getByTestId('plan-day');
  const first = days.first();
  await first.getByRole('button', { name: '+ Add' }).click();

  const add = page.getByRole('form', { name: 'Add a priority' });
  await add.getByLabel('Work').fill(title);
  await add.getByRole('button', { name: 'Add to plan' }).click();
  await expect(add.getByText('Choose a client, or "No client (internal work)".')).toBeVisible();

  const picker = add.getByRole('combobox', { name: 'Client / project' });
  await picker.click();
  await picker.fill(client.companyName);
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1);
  await picker.press('Enter');
  await add.getByRole('button', { name: 'Add to plan' }).click();
  await expect(add).toHaveCount(0);
  const card = first.getByTestId('plan-item').filter({ hasText: title });
  await expect(card).toContainText(client.companyName, { ignoreCase: true });

  // Click the card: move it to the last day and mark it done.
  await card.getByRole('button', { name: `Change ${title}` }).click();
  const edit = page.getByRole('form', { name: 'Change priority' });
  const lastDay = edit.getByRole('group', { name: 'Day' }).getByRole('button').last();
  await lastDay.click();
  await edit.getByLabel('Status').selectOption('DONE');
  await edit.getByRole('button', { name: 'Save' }).click();
  const moved = days.last().getByTestId('plan-item').filter({ hasText: title });
  await expect(moved).toContainText('Done');
});
