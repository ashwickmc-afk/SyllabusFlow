import { expect, test, type Locator, type Page } from '@playwright/test';

const MINUTE = 60_000;

async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth
  }));
  expect(metrics.scrollWidth, `document overflow on ${label}`).toBeLessThanOrEqual(
    metrics.clientWidth + 1
  );
  expect(metrics.bodyScrollWidth, `body overflow on ${label}`).toBeLessThanOrEqual(
    metrics.clientWidth + 1
  );
}

async function expectTouchTarget(locator: Locator, label: string): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, `${label} should be rendered`).not.toBeNull();
  expect(box?.width ?? 0, `${label} width`).toBeGreaterThanOrEqual(43.5);
  expect(box?.height ?? 0, `${label} height`).toBeGreaterThanOrEqual(43.5);
}

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

/**
 * Installs a fake clock before load, lets the page boot, then freezes time at a
 * known instant. Every timer created after this point (including the focus
 * interval) is fully deterministic and advanced with `runFor`.
 */
async function installFrozenClock(page: Page): Promise<void> {
  await page.clock.install({ time: new Date('2026-01-10T08:59:00.000Z') });
}

test('starts, pauses, resumes, survives navigation and saves a completed session', async ({
  page
}) => {
  const consoleErrors = trackConsoleErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  await installFrozenClock(page);
  await page.goto('/#/focus');
  await expect(page.getByRole('heading', { level: 1, name: 'Focus sessions' })).toBeVisible();
  await expect(page).toHaveTitle('Focus sessions · SyllabusFlow');
  await expect(page.getByText('No focus sessions yet')).toBeVisible();

  // Freeze time now that the app has booted.
  await page.clock.pauseAt(new Date('2026-01-10T09:00:00.000Z'));

  const clock = page.locator('.focus-ring .ring__value');
  const status = page.locator('.focus-state');
  await expect(clock).toHaveText('25:00');

  // Start the default 25 minute focus timer.
  await page.getByRole('button', { name: 'Start timer' }).click();
  await expect(status).toContainText('Focus session started: 25 minutes.');
  await expect(clock).toHaveText('25:00');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();

  // Two minutes of active time ticks the clock down.
  await page.clock.runFor(2 * MINUTE);
  await expect(clock).toHaveText('23:00');

  // The running timer survives SPA navigation away and back.
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await page.getByRole('link', { name: 'Focus', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Focus sessions' })).toBeVisible();
  await expect(clock).toHaveText('23:00');
  await expect(status).toContainText('Focus session in progress.');

  // Pausing freezes the remaining time even while wall-clock time moves on.
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(status).toContainText('Session paused.');
  await page.clock.runFor(3 * MINUTE);
  await expect(clock).toHaveText('23:00');

  // Resuming continues from the paused remainder.
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(status).toContainText('Session resumed.');
  await page.clock.runFor(1 * MINUTE);
  await expect(clock).toHaveText('22:00');

  // Run out the remaining 22 active minutes → auto-stop and save.
  await page.clock.runFor(22 * MINUTE);

  const rows = page.locator('.focus-history__item');
  await expect(rows).toHaveCount(1);
  await expect(status).toContainText('Focus session saved.');

  const row = rows.first();
  await expect(row).toHaveAttribute('data-duration-minutes', '25');
  await expect(row).toContainText('25 min');
  await expect(row).toContainText('Study');
  const startedAt = await row.getAttribute('data-started-at');
  const endedAt = await row.getAttribute('data-ended-at');
  expect(startedAt, 'startedAt is recorded').toBeTruthy();
  expect(endedAt, 'endedAt is recorded').toBeTruthy();
  expect(Date.parse(startedAt as string)).toBeLessThan(Date.parse(endedAt as string));

  // The seven-day total reflects the saved session, and a finished focus timer
  // offers a break instead of another save.
  await expect(page.locator('.focus-weekly__value')).toHaveText('25');
  await expect(page.getByRole('button', { name: 'Start break' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop & save' })).toBeHidden();

  // No stray interval may create a second session after completion.
  await page.clock.runFor(10 * MINUTE);
  await expect(rows).toHaveCount(1);

  expect(consoleErrors).toEqual([]);
});

test('manual stop saves once and the timer screen fits a 360px viewport', async ({ page }) => {
  const consoleErrors = trackConsoleErrors(page);
  await page.setViewportSize({ width: 360, height: 800 });

  await installFrozenClock(page);
  await page.goto('/#/focus');
  await expect(page.getByRole('heading', { level: 1, name: 'Focus sessions', exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page, 'focus empty');

  await page.clock.pauseAt(new Date('2026-01-10T09:00:00.000Z'));

  // The main controls are all ≥44px touch targets at 360px.
  await expectTouchTarget(page.getByRole('button', { name: 'Start timer' }), 'start timer');
  await expectTouchTarget(
    page.getByRole('button', { name: 'Focus · 25 min', exact: true }),
    'focus preset'
  );

  await page.getByRole('button', { name: 'Start timer' }).click();
  await expectNoHorizontalOverflow(page, 'focus running');
  await expectTouchTarget(page.getByRole('button', { name: 'Pause' }), 'pause');
  await expectTouchTarget(page.getByRole('button', { name: 'Stop & save' }), 'stop');

  // 31 seconds is above the short-session guard, so Stop & save works directly.
  await page.clock.runFor(31_000);
  await page.getByRole('button', { name: 'Stop & save' }).click();

  const rows = page.locator('.focus-history__item');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-duration-minutes', '1');
  await expect(page.locator('.focus-state')).toContainText('Focus session saved.');
  await expectNoHorizontalOverflow(page, 'focus with history');

  // Advancing the clock must not trigger a second save.
  await page.clock.runFor(5 * MINUTE);
  await expect(rows).toHaveCount(1);

  expect(consoleErrors).toEqual([]);
});
