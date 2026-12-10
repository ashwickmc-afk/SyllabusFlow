/**
 * Offline smoke check for the production build.
 * Starts `vite preview`, loads the app, waits for the service worker, then
 * reloads with the network disabled and asserts the app shell still renders.
 * Requires `npm run build` first and Chromium installed.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from '@playwright/test';

const PORT = 4175;
const BASE_URL = `http://127.0.0.1:${PORT}/SyllabusFlow/`;
const VITE_BIN = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));

function startPreview() {
  // Launch Vite directly instead of through npm: spawning a .cmd shim requires
  // shell mode on Windows and would leave the real server running on kill.
  return spawn(
    process.execPath,
    [VITE_BIN, 'preview', '--host', '127.0.0.1', '--port', String(PORT)],
    { stdio: 'ignore' }
  );
}

async function waitForServer(url, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // server not up yet
    }
    await delay(250);
  }
  throw new Error(`Preview server did not start at ${url}`);
}

const server = startPreview();
let browser;
try {
  await waitForServer(BASE_URL);
  browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(String(error)));

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const registration = await navigator.serviceWorker.getRegistration();
    return Boolean(registration?.active);
  });

  // Reload once online so the page is controlled by the active worker.
  await page.reload({ waitUntil: 'networkidle' });
  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  if (!controlled) throw new Error('Page is not controlled by the service worker after reload.');

  await context.setOffline(true);
  const response = await page.reload({ waitUntil: 'domcontentloaded' });
  if (!response) throw new Error('Offline reload produced no document response.');
  await page.getByRole('heading', { level: 1, name: 'Dashboard' }).waitFor();

  const errorsWhileOnline = consoleErrors.filter((text) => !/Failed to fetch/i.test(text));
  if (errorsWhileOnline.length > 0) {
    throw new Error(
      `Console errors observed before offline reload: ${errorsWhileOnline.join(' | ')}`
    );
  }
  console.log('Offline reload: PASS');
  console.log(`HTTP status while offline: ${response.status()}`);
  console.log(`Heading rendered offline: ${await page.locator('h1').innerText()}`);
  console.log('Console errors while online: 0');
  await browser.close();
  browser = undefined;
} catch (error) {
  console.error('Offline reload: FAIL');
  console.error(error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill();
}
