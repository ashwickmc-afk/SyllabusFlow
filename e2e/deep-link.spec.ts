import { test, expect } from '@playwright/test';

test('hash deep links survive a full reload', async ({ page }) => {
  await page.goto('/#/planner');
  await expect(page.getByRole('heading', { level: 1, name: 'Planner' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Planner' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#/planner');

  await page.goto('/#/subjects/missing-subject');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Subject not found' })).toBeVisible();

  await page.goto('/#/not-a-real-route');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#/not-a-real-route');
});

test('dirty hash variants normalise without crashing', async ({ page }) => {
  await page.goto('/#/today///');
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
  await page.goto('/#today');
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
});
