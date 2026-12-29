// Pods (PRD 9) acceptance: a free pod is booked in two clicks from the Pods page (the green time, then
// Book), and the booking shows for everyone with who made it.
import { expect, test } from '@playwright/test';
import { apiAs, RUN, signIn } from './helpers';

const MEMBER = 'member.seo@dev.local';
const ADMIN = 'admin@dev.local';
// A Monday far ahead, a different week per run, so the time is free (3 Jan 2028 is a Monday).
const DAY = new Date(Date.UTC(2028, 0, 3) + (parseInt(RUN, 16) % 1500) * 7 * 86_400_000).toISOString().slice(0, 10);

test('PRD 9: book a free pod in two clicks; everyone sees it', async ({ page }) => {
  const admin = await apiAs(ADMIN);
  const space = (await (await admin.post('/api/v1/pods/spaces', { data: { name: `E2E pod ${RUN}` } })).json()) as { id: string; name: string };

  await signIn(page, MEMBER);
  await page.goto(`/pods?date=${DAY}`);
  await expect(page.getByTestId('pod-grid')).toContainText(space.name);

  // Click 1: the green time. Click 2: Book.
  await page.getByRole('button', { name: `${space.name}: book from 11:00 AM` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Book' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('pod-booking').filter({ hasText: 'Meeting · 11:00 AM to 11:30 AM' })).toContainText('Booked by Manoj Member');

  // On a phone the day view scrolls inside its card; the page itself never runs off the side.
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // Another person sees the same booking and cannot change it; the time is no longer offered.
  const day = (await (await admin.get(`/api/v1/pods/day?date=${DAY}`)).json()) as { bookings: Array<{ spaceId: string; bookedByName: string }> };
  expect(day.bookings.filter((b) => b.spaceId === space.id).map((b) => b.bookedByName)).toEqual(['Manoj Member']);
  await expect(page.getByRole('button', { name: `${space.name}: book from 11:00 AM` })).toHaveCount(0);
});
