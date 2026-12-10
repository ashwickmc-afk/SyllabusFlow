import { expect, test, type Page } from '@playwright/test';
import {
  createReplacementBackup,
  createValidBackup,
  serializeFixture
} from './fixtures';

async function uploadBackup(page: Page, name: string, text: string): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(text)
  });
}

async function mergeValidBackup(page: Page): Promise<void> {
  await uploadBackup(page, 'valid-backup.json', serializeFixture(createValidBackup()));
  await expect(page.locator('.import-summary')).toBeVisible();
  await expect(page.locator('.import-summary')).toContainText('11 records');
  await page.getByRole('button', { name: 'Review and import' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Merge this backup?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Merge backup' }).click();

  await expect(page.getByText('Merged 11 record(s).')).toBeVisible();
}

test('valid backup merge populates the database and dashboard', async ({ page }) => {
  await page.goto('/#/settings');
  await mergeValidBackup(page);

  const subjectRow = page.locator('.storage-list__item').filter({ hasText: 'Subjects' });
  await expect(subjectRow).toContainText('1');

  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('E2E Final Exam')).toBeVisible();
  await expect(
    page.locator('.metric-card').filter({ hasText: 'Syllabus progress' }).locator('.metric-card__value')
  ).toHaveText('100%');
});

test('invalid import is rejected and existing data is not changed', async ({ page }) => {
  await page.goto('/#/settings');
  await mergeValidBackup(page);

  await uploadBackup(page, 'broken.json', '{ this is not valid JSON');
  await expect(page.getByText('This file was rejected. No data was changed.')).toBeVisible();
  await expect(page.locator('.issue-list')).toContainText('not valid JSON');

  const subjectRow = page.locator('.storage-list__item').filter({ hasText: 'Subjects' });
  await expect(subjectRow).toContainText('1');

  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByText('E2E Final Exam')).toBeVisible();
  await expect(
    page.locator('.metric-card').filter({ hasText: 'Syllabus progress' }).locator('.metric-card__value')
  ).toHaveText('100%');
});

test('replace import requires the exact typed confirmation', async ({ page }) => {
  await page.goto('/#/settings');
  await mergeValidBackup(page);

  await uploadBackup(
    page,
    'replacement-backup.json',
    serializeFixture(createReplacementBackup())
  );
  await expect(page.locator('.import-summary')).toBeVisible();
  await page.getByRole('radio', { name: /Replace all data/ }).check();
  await page.getByRole('button', { name: 'Review and import' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Replace all local data?' })).toBeVisible();
  const confirmButton = dialog.getByRole('button', { name: 'Replace all data' });
  await expect(confirmButton).toBeDisabled();

  const phrase = dialog.getByLabel('Type REPLACE to confirm');
  await expect(phrase).toBeFocused();
  await phrase.fill('replace');
  await expect(confirmButton).toBeDisabled();
  await phrase.fill('REPLACE');
  await expect(confirmButton).toBeEnabled();
  await confirmButton.click();

  await expect(page.getByText('Replaced 1 record(s).')).toBeVisible();

  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('Replacement exam')).toBeVisible();
  await expect(page.getByText('E2E Final Exam')).toHaveCount(0);

  await page.getByRole('link', { name: 'Settings' }).click();
  const subjectRow = page.locator('.storage-list__item').filter({ hasText: 'Subjects' });
  await expect(subjectRow).toContainText('0');
});

test('backup export downloads a JSON file with the format marker', async ({ page }) => {
  await page.goto('/#/settings');
  await mergeValidBackup(page);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON backup' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^syllabusflow-backup-.*\.json$/);

  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
    format: string;
    formatVersion: number;
    entities: { topics: unknown[] };
  };
  expect(parsed.format).toBe('syllabusflow-backup');
  expect(parsed.formatVersion).toBe(1);
  expect(parsed.entities.topics).toHaveLength(1);
});
