import { expect, test } from '@playwright/test';

const ROUTES: Array<{ path: string; heading: string }> = [
  { path: '/', heading: 'Dashboard' },
  { path: '/syllabus', heading: 'Syllabus' },
  { path: '/subjects/e2e-missing', heading: 'Subject not found' },
  { path: '/planner', heading: 'Planner' },
  { path: '/today', heading: 'Today' },
  { path: '/revision', heading: 'Revision' },
  { path: '/flashcards', heading: 'Flashcards' },
  { path: '/practice', heading: 'Practice' },
  { path: '/mistakes', heading: 'Mistake notebook' },
  { path: '/focus', heading: 'Focus sessions' },
  { path: '/analytics', heading: 'Analytics' },
  { path: '/settings', heading: 'Settings' }
];

for (const width of [360, 1440] as const) {
  test(`all 12 routes render without overflow or console errors at ${width}px`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height: 900 });

    const consoleErrors: string[] = [];
    const externalRequests: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => consoleErrors.push(String(error)));
    page.on('request', (request) => {
      const url = request.url();
      if (!url.startsWith('http://127.0.0.1:4174')) externalRequests.push(url);
    });

    for (const route of ROUTES) {
      await page.goto(`/#${route.path}`);
      await expect(
        page.getByRole('heading', { level: 1, name: route.heading, exact: true })
      ).toBeVisible();

      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        bodyScrollWidth: document.body.scrollWidth
      }));
      expect(metrics.scrollWidth, `overflow at ${route.path}`).toBeLessThanOrEqual(
        metrics.clientWidth + 1
      );
      expect(metrics.bodyScrollWidth, `body overflow at ${route.path}`).toBeLessThanOrEqual(
        metrics.clientWidth + 1
      );

      await expect(page).toHaveTitle(new RegExp(`${route.heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · SyllabusFlow`));
    }

    expect(consoleErrors).toEqual([]);
    expect(externalRequests).toEqual([]);
  });
}

test('unknown hash routes render a friendly 404', async ({ page }) => {
  await page.goto('/#/this-does-not-exist');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await expect(page.locator('.not-found__code')).toHaveText('404');
  await expect(page).toHaveTitle('Page not found · SyllabusFlow');
  await expect(page.getByRole('link', { name: 'Back to dashboard' })).toBeVisible();
});
