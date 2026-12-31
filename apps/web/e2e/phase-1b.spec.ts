// Phase 1B acceptance criteria (docs/06_Build_Plan.md, PRD 1.1 to 1.5).
import { expect, test } from '@playwright/test';
import { apiAs, createClient, createProject, signIn } from './helpers';

const PM = 'pm@dev.local';
const MEMBER = 'member.seo@dev.local';

test('PRD 1.1: a PM moves a project between stages and the move is logged', async ({ page }) => {
  const api = await apiAs(PM);
  // Earlier runs' cards would push this one off screen, and a drag cannot scroll.
  const stale = (await (await api.get('/api/v1/projects?department=WEB_DEV')).json()) as Array<{ id: string; clientName: string; statusType: string }>;
  for (const p of stale.filter((x) => x.clientName.startsWith('E2E Mover') && x.statusType !== 'STOPPED' && x.statusType !== 'DONE')) {
    await api.post(`/api/v1/projects/${p.id}/stop`, { data: { reason: 'SCOPE_CANCELLED', note: 'e2e cleanup' } });
  }
  const client = await createClient(api, 'E2E Mover');
  const project = await createProject(api, client.id, 'WEB_DEV', 'Website build');

  await signIn(page, PM);
  await page.goto(`/projects/${project.id}`);
  await page.getByRole('button', { name: 'Design (Figma)' }).click();
  // The checklist is incomplete: confirm the logged override in the dialog.
  await page.getByRole('alertdialog').getByRole('button', { name: 'Move anyway' }).click();
  await expect(page.locator('[aria-current="step"]')).toHaveText('Design (Figma)');
  await expect(page.getByText('moved from Requirements and sitemap to Design (Figma) (checklist override)')).toBeVisible();

  // The board drag does the same.
  await page.goto('/boards/WEB_DEV');
  await page.getByRole('button', { name: 'Edit board' }).click();
  const card = page.getByTestId('board-card').filter({ hasText: client.companyName });
  const column = page.getByRole('region', { name: 'Client design approval', exact: true });
  // With a real mouse, not dragTo: the "Good morning" card may lie over the column, and dropping there
  // has to work anyway (dragTo refuses to start when anything covers the target).
  await column.scrollIntoViewIfNeeded();
  await card.hover();
  await page.mouse.down();
  const from = (await card.boundingBox())!;
  const box = (await column.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, from.y + from.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(column.getByText(client.companyName)).toBeVisible();
  await api.post(`/api/v1/projects/${project.id}/stop`, { data: { reason: 'SCOPE_CANCELLED', note: 'e2e cleanup' } });
});

test('PRD 1.1: a Team Member of a team without a leader sees its clients and moves them, but cannot stop one', async ({ page }) => {
  const api = await apiAs(PM);
  const client = await createClient(api, 'E2E Team Mover');
  const project = await createProject(api, client.id, 'SEO');
  await signIn(page, MEMBER);
  await page.goto(`/clients?search=${encodeURIComponent(client.companyName)}`);
  await expect(page.getByRole('link', { name: client.companyName, exact: true })).toBeVisible();

  await page.goto('/boards/SEO');
  const card = page.getByTestId('board-card').filter({ hasText: client.companyName });
  await expect(card).toHaveAttribute('draggable', 'false');
  await page.getByRole('button', { name: 'Edit board' }).click();
  const list = page.getByLabel(`Move ${client.companyName} to`);
  await expect(list.locator('option', { hasText: 'Stop Work' })).toHaveCount(0);

  // In steps like a hand: dragTo jumps in one move, and the browser may never report passing over the column.
  await card.hover();
  await page.mouse.down();
  // At the card's own height: the middle of a long column can be off the screen.
  const from = (await card.boundingBox())!;
  const box = (await page.getByTestId('board-column').nth(1).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, from.y + from.height / 2, { steps: 12 });
  await page.mouse.up();
  const anyway = page.getByRole('alertdialog').getByRole('button', { name: 'Move anyway' });
  const moved = page.getByTestId('board-column').nth(1).getByText(client.companyName);
  await expect(anyway.or(moved).first()).toBeVisible();
  if (await anyway.isVisible()) await anyway.click();
  await expect(moved).toBeVisible();
  await list.selectOption({ label: 'Consultation' });
  await expect(anyway.or(page.getByRole('region', { name: 'Consultation', exact: true }).getByText(client.companyName)).first()).toBeVisible();
  if (await anyway.isVisible()) await anyway.click();
  await expect(page.getByRole('region', { name: 'Consultation', exact: true }).getByText(client.companyName)).toBeVisible();
  await api.post(`/api/v1/projects/${project.id}/stop`, { data: { reason: 'SCOPE_CANCELLED', note: 'e2e cleanup' } });
});

test('PRD 1.1: all 12 department boards are reachable', async ({ page }) => {
  await signIn(page, PM);
  await page.goto('/boards/SEO');
  // Team tabs, then that team's boards (28 Dec 2026). Every tab is clicked and every board it lists is opened.
  const teams = page.getByRole('navigation', { name: 'Teams', exact: true }).getByRole('link');
  const boards = new Set<string>();
  for (const team of await teams.allTextContents()) {
    await teams.filter({ hasText: team }).click();
    const list = page.getByRole('navigation', { name: `${team} boards`, exact: true }).getByRole('link');
    await expect(list.first()).toBeVisible();
    for (const name of await list.allTextContents()) {
      await list.getByText(name, { exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: `${name} board`, exact: true })).toBeVisible();
      boards.add(name);
    }
  }
  expect(boards.size).toBe(12);
});

test('PRD 1.2: a client with SEO, Google Ads and AMC shows all three on one page', async ({ page }) => {
  await signIn(page, PM);
  await page.goto('/clients?search=Demo%20Co');
  await page.getByRole('link', { name: 'Demo Co', exact: true }).click();
  const projects = page.getByTestId('client-project');
  await expect(projects.filter({ hasText: 'SEO' })).toHaveCount(1);
  await expect(projects.filter({ hasText: 'Google Ads' })).toHaveCount(1);
  await expect(projects.filter({ hasText: 'AMC' })).toHaveCount(1);
});

test('PRD 1.3: hand-off creates the receiving projects with no manual copying', async ({ page }) => {
  const api = await apiAs(PM);
  const client = await createClient(api, 'E2E Handoff');
  const onboarding = await createProject(api, client.id, 'ONBOARDING', 'Client onboarding');

  await signIn(page, PM);
  await page.goto(`/projects/${onboarding.id}`);
  await page.getByRole('checkbox', { name: 'SEO', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Google Ads', exact: true }).check();
  await page.getByRole('button', { name: /Hand off to 2 departments/ }).click();
  await expect(page.locator('[aria-current="step"]')).toHaveText('Handed over');
  await expect(page.getByText('handed off from here')).toHaveCount(2);
});

test('PRD 1.4: starting a project from a package creates its setup tasks', async ({ page }) => {
  const api = await apiAs(PM);
  const client = await createClient(api, 'E2E Package');

  await signIn(page, PM);
  await page.goto(`/clients/${client.id}`);
  await page.getByRole('button', { name: 'Start a project' }).click();
  await page.getByLabel('Department').selectOption('SOCIAL_MEDIA');
  await page.getByLabel('Package').selectOption({ label: 'Social 12 posts a month' });
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.waitForURL(/\/projects\//);
  // Each setup task shows in the task list and again under its phase.
  await expect(page.getByRole('link', { name: 'Collect brand kit and page access' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Content strategy' }).first()).toBeVisible();
});

test('PRD 1.5: a Team Member updates status and progress from My tasks in two clicks or fewer', async ({ page }) => {
  await signIn(page, MEMBER);
  await page.goto('/my-tasks?range=week');
  const row = page.getByTestId('my-task').first();
  const title = (await row.getByRole('link').first().textContent())!;

  // Status: open the select and pick a value, which is two clicks for a person.
  await row.getByLabel('Status').selectOption('WAITING_ON_CLIENT');
  await expect(row.getByLabel('Status')).toHaveValue('WAITING_ON_CLIENT');
  // Progress: one click.
  await row.getByRole('button', { name: '75%' }).click();
  await expect(row.getByRole('button', { name: '75%' })).toHaveAttribute('aria-pressed', 'true');

  const api = await apiAs(MEMBER);
  const tasks = (await (await api.get('/api/v1/me/tasks?range=week')).json()) as Array<{ id: string; title: string; statusType: string; progressPct: number }>;
  const updated = tasks.find((t) => t.title === title);
  expect(updated).toMatchObject({ statusType: 'WAITING_ON_CLIENT', progressPct: 75 });
  // Put it back so reruns start from the same state.
  await api.patch(`/api/v1/tasks/${updated!.id}`, { data: { statusType: 'ACTIVE' } });
});

test('masking in the UI: a Team Member sees labels, never Demo Co contact details', async ({ page }) => {
  await signIn(page, MEMBER);
  await page.goto('/clients?search=Demo%20Co');
  await page.getByRole('link', { name: 'Demo Co', exact: true }).click();
  await expect(page.getByText('Demo Co · Marketing contact').first()).toBeVisible();
  const html = await page.content();
  expect(html).not.toContain('priya@demo.example.com');
  expect(html).not.toContain('98200 12345');
  expect(html).not.toContain('Hunter2');
});
