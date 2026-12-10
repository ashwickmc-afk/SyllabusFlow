import { expect, test } from '@playwright/test';

test('skip link, route heading focus and visible focus ring work', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skipLink).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();

  await page.getByRole('link', { name: 'Planner' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Planner' })).toBeVisible();
  await expect(page.locator('h1')).toBeFocused();

  const outline = await page.locator('h1').evaluate((element) => {
    const style = getComputedStyle(element);
    return { style: style.outlineStyle, width: style.outlineWidth };
  });
  expect(outline.style).toBe('solid');
  expect(Number.parseFloat(outline.width)).toBeGreaterThanOrEqual(2);

  await expect(page.locator('.sidebar .nav__link[aria-current="page"]')).toHaveText(/Planner/);
});

test('mobile drawer navigation is usable and touch targets are at least 44px', async ({
  page
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');

  const menuButton = page.getByRole('button', { name: 'Open navigation' });
  const menuBox = await menuButton.boundingBox();
  expect(menuBox?.width ?? 0).toBeGreaterThanOrEqual(43.5);
  expect(menuBox?.height ?? 0).toBeGreaterThanOrEqual(43.5);

  // Regression: the mobile brand link used to be only 36 px tall.
  const brandBox = await page.locator('.mobile-topbar .brand').boundingBox();
  expect(brandBox?.width ?? 0).toBeGreaterThanOrEqual(43.5);
  expect(brandBox?.height ?? 0).toBeGreaterThanOrEqual(43.5);

  await menuButton.click();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
  const drawer = page.locator('#mobile-navigation');
  await expect(drawer).toBeVisible();

  const linkHeights = await drawer.locator('.nav__link').evaluateAll((links) =>
    links.map((link) => link.getBoundingClientRect().height)
  );
  expect(linkHeights.length).toBeGreaterThan(0);
  for (const height of linkHeights) expect(height).toBeGreaterThanOrEqual(43.5);

  await drawer.getByRole('link', { name: 'Revision' }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Revision' })).toBeVisible();
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false');
});

test('destructive dialog traps focus, requires the phrase and closes on Escape', async ({
  page
}) => {
  await page.goto('/#/settings');
  const eraseButton = page.getByRole('button', { name: 'Erase all data' });
  await eraseButton.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const phrase = dialog.getByLabel('Type ERASE to confirm');
  await expect(phrase).toBeFocused();
  const confirmButton = dialog.getByRole('button', { name: 'Erase everything' });
  await expect(confirmButton).toBeDisabled();

  await phrase.fill('ERASE');
  await expect(confirmButton).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(eraseButton).toBeFocused();
});

test('reduced motion removes meaningful animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const durations = await page.locator('.button--primary').evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.transitionDuration, style.animationDuration];
  });
  for (const value of durations) {
    const milliseconds = value.endsWith('ms')
      ? Number.parseFloat(value)
      : Number.parseFloat(value) * 1_000;
    expect(milliseconds).toBeLessThanOrEqual(0.05);
  }
});
