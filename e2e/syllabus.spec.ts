import { expect, test, type Locator, type Page } from '@playwright/test';

async function expectTouchTarget(locator: Locator, label: string): Promise<void> {
  const box = await locator.boundingBox();
  expect(box, `${label} should be rendered`).not.toBeNull();
  expect(box?.width ?? 0, `${label} width`).toBeGreaterThanOrEqual(43.5);
  expect(box?.height ?? 0, `${label} height`).toBeGreaterThanOrEqual(43.5);
}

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

async function deleteWithConfirmation(
  page: Page,
  triggerName: string,
  dialogTitle: string
): Promise<void> {
  await page.getByRole('button', { name: triggerName }).click();
  const dialog = page.getByRole('dialog', { name: dialogTitle });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  await dialog.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(dialog).toBeHidden();
}

test('manages exams, subjects, chapters and topics end to end', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(String(error)));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/syllabus');
  await expect(page.getByRole('heading', { level: 1, name: 'Syllabus' })).toBeVisible();

  // Empty state → required-field validation → create the exam.
  await page.getByRole('button', { name: 'Create your first exam' }).click();
  const examDialog = page.getByRole('dialog', { name: 'New exam' });
  await expect(examDialog).toBeVisible();
  await examDialog.getByRole('button', { name: 'Create exam' }).click();
  await expect(examDialog.getByText('Exam name is required.')).toBeVisible();

  await examDialog.getByLabel(/^Exam name/).fill('Term 2 finals');
  await examDialog.getByLabel(/^Exam date/).fill('2027-03-15');
  await examDialog.getByLabel(/^Description/).fill('End of year assessment');
  await examDialog.getByRole('button', { name: 'Create exam' }).click();
  await expect(examDialog).toBeHidden();
  await expect(page.getByRole('heading', { level: 2, name: 'Term 2 finals' })).toBeVisible();

  // Exam → subject.
  await page.getByRole('button', { name: 'Add a subject to Term 2 finals' }).click();
  const subjectDialog = page.getByRole('dialog', { name: 'Add a subject to Term 2 finals' });
  await expect(subjectDialog).toBeVisible();
  await subjectDialog.getByLabel(/^Subject name/).fill('Biology');
  await subjectDialog.getByLabel(/^Colour/).fill('#1d5b47');
  await subjectDialog.getByLabel(/^Weekly study target/).fill('240');
  await subjectDialog.getByRole('button', { name: 'Add subject' }).click();
  await expect(subjectDialog).toBeHidden();

  const subjectLink = page.getByRole('link', { name: 'Biology' });
  await expect(subjectLink).toBeVisible();
  await subjectLink.click();
  await expect(page).toHaveURL(/#\/subjects\//);
  await expect(page.getByRole('heading', { level: 1, name: 'Biology' })).toBeVisible();

  // Subject → chapter.
  await page.getByRole('button', { name: 'Add chapter' }).first().click();
  const chapterDialog = page.getByRole('dialog', { name: 'Add chapter' });
  await expect(chapterDialog).toBeVisible();
  await chapterDialog.getByLabel(/^Chapter name/).fill('Cell structure');
  await chapterDialog.getByLabel(/^Description/).fill('Organelles and membranes');
  await chapterDialog.getByRole('button', { name: 'Add chapter' }).click();
  await expect(chapterDialog).toBeHidden();
  await expect(page.getByRole('heading', { level: 3, name: 'Cell structure' })).toBeVisible();

  // Chapter → topic (with status and difficulty).
  await page.getByRole('button', { name: 'Add a topic to Cell structure' }).first().click();
  const topicDialog = page.getByRole('dialog', { name: 'Add a topic to Cell structure' });
  await expect(topicDialog).toBeVisible();
  await topicDialog.getByLabel(/^Topic name/).fill('Mitochondria');
  await topicDialog.getByLabel(/^Status/).selectOption('learning');
  // Guards against corrupted em-dash labels in the difficulty options.
  await expect(
    topicDialog.getByLabel(/^Difficulty/).locator('option[value="3"]')
  ).toHaveText('3 — medium');
  await topicDialog.getByLabel(/^Difficulty/).selectOption('3');
  await topicDialog.getByLabel(/^Notes/).fill('Energy production and ATP.');
  await topicDialog.getByRole('button', { name: 'Add topic' }).click();
  await expect(topicDialog).toBeHidden();
  await expect(page.getByText('Mitochondria', { exact: true })).toBeVisible();
  await expect(
    page.locator('.topic-row').getByText('Learning', { exact: true })
  ).toBeVisible();

  // Edit the topic and change its status.
  await page.getByRole('button', { name: 'Edit topic Mitochondria' }).click();
  const editDialog = page.getByRole('dialog', { name: 'Edit topic' });
  await expect(editDialog).toBeVisible();
  await expect(editDialog.getByLabel(/^Topic name/)).toHaveValue('Mitochondria');
  await expect(editDialog.getByLabel(/^Difficulty/)).toHaveValue('3');
  await expect(editDialog.getByLabel(/^Notes/)).toHaveValue('Energy production and ATP.');
  await editDialog.getByLabel(/^Status/).selectOption('completed');
  await editDialog.getByRole('button', { name: 'Save topic' }).click();
  await expect(editDialog).toBeHidden();
  await expect(page.getByText('Completed', { exact: true }).first()).toBeVisible();

  // Delete the topic, then the chapter, using the typed confirmation.
  await deleteWithConfirmation(page, 'Delete topic Mitochondria', 'Delete this topic?');
  await expect(page.getByText('No topics have been added to this chapter yet.')).toBeVisible();

  await deleteWithConfirmation(page, 'Delete chapter Cell structure', 'Delete this chapter?');
  await expect(page.getByRole('heading', { level: 3, name: 'Cell structure' })).toBeHidden();

  // Back on the syllabus, remove the subject and then the exam.
  await page.goto('/#/syllabus');
  await deleteWithConfirmation(page, 'Delete Biology', 'Delete this subject?');
  await expect(page.getByRole('link', { name: 'Biology' })).toBeHidden();

  await deleteWithConfirmation(page, 'Delete Term 2 finals', 'Delete this exam?');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Your syllabus starts with an exam' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create your first exam' })).toBeVisible();

  expect(consoleErrors).toEqual([]);
});

test('the syllabus manager and its dialogs fit a 360px viewport', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(String(error)));

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/#/syllabus');
  await expect(page.getByRole('heading', { level: 1, name: 'Syllabus' })).toBeVisible();
  await expectNoHorizontalOverflow(page, 'empty syllabus');

  await page.getByRole('button', { name: 'Create your first exam' }).click();
  const examDialog = page.getByRole('dialog', { name: 'New exam' });
  await expect(examDialog).toBeVisible();
  await examDialog.getByLabel(/^Exam name/).fill('Mock week');
  await examDialog.getByRole('button', { name: 'Create exam' }).click();
  await expect(examDialog).toBeHidden();
  await expectNoHorizontalOverflow(page, 'syllabus with an exam');

  await expectTouchTarget(page.getByRole('button', { name: 'Edit Mock week' }), 'exam edit');
  await expectTouchTarget(page.getByRole('button', { name: 'Delete Mock week' }), 'exam delete');

  await page.getByRole('button', { name: 'Add a subject to Mock week' }).click();
  const subjectDialog = page.getByRole('dialog', { name: 'Add a subject to Mock week' });
  await expect(subjectDialog).toBeVisible();
  await subjectDialog.getByLabel(/^Subject name/).fill('Chemistry');
  await subjectDialog.getByRole('button', { name: 'Add subject' }).click();
  await expect(subjectDialog).toBeHidden();
  await expectNoHorizontalOverflow(page, 'syllabus with a subject');

  // Action buttons for every academic level must stay 44px touch targets.
  await expectTouchTarget(
    page.getByRole('button', { name: 'Edit Chemistry' }),
    'subject edit'
  );
  await expectTouchTarget(
    page.getByRole('button', { name: 'Delete Chemistry' }),
    'subject delete'
  );

  const subjectLink = page.getByRole('link', { name: 'Chemistry' });
  await subjectLink.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Chemistry' })).toBeVisible();
  await expectNoHorizontalOverflow(page, 'subject detail');

  await page.getByRole('button', { name: 'Add chapter' }).first().click();
  const chapterDialog = page.getByRole('dialog', { name: 'Add chapter' });
  await chapterDialog.getByLabel(/^Chapter name/).fill('Cells');
  await chapterDialog.getByRole('button', { name: 'Add chapter' }).click();
  await expect(chapterDialog).toBeHidden();
  await expectTouchTarget(page.getByRole('button', { name: 'Edit chapter Cells' }), 'chapter edit');
  await expectTouchTarget(
    page.getByRole('button', { name: 'Delete chapter Cells' }),
    'chapter delete'
  );
  await expectTouchTarget(
    page.getByRole('button', { name: 'Add a topic to Cells' }).first(),
    'chapter add topic'
  );

  await page.getByRole('button', { name: 'Add a topic to Cells' }).first().click();
  const topicDialog = page.getByRole('dialog', { name: 'Add a topic to Cells' });
  await topicDialog.getByLabel(/^Topic name/).fill('ATP');
  await topicDialog.getByRole('button', { name: 'Add topic' }).click();
  await expect(topicDialog).toBeHidden();
  await expectTouchTarget(page.getByRole('button', { name: 'Edit topic ATP' }), 'topic edit');
  await expectTouchTarget(page.getByRole('button', { name: 'Delete topic ATP' }), 'topic delete');
  await expectNoHorizontalOverflow(page, 'subject detail with a chapter and topic');

  expect(consoleErrors).toEqual([]);
});

test('rejects duplicate names inline and cancelling a delete changes nothing', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(String(error)));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/#/syllabus');
  await expect(page.getByRole('heading', { level: 1, name: 'Syllabus' })).toBeVisible();

  await page.getByRole('button', { name: 'Create your first exam' }).click();
  const examDialog = page.getByRole('dialog', { name: 'New exam' });
  await examDialog.getByLabel(/^Exam name/).fill('Boundary exam');
  await examDialog.getByRole('button', { name: 'Create exam' }).click();
  await expect(examDialog).toBeHidden();

  const addSubject = page.getByRole('button', { name: 'Add a subject to Boundary exam' });
  await addSubject.click();
  const subjectDialog = page.getByRole('dialog', { name: 'Add a subject to Boundary exam' });
  await subjectDialog.getByLabel(/^Subject name/).fill('Biology');
  await subjectDialog.getByRole('button', { name: 'Add subject' }).click();
  await expect(subjectDialog).toBeHidden();

  // Case-insensitive duplicate in the same exam is rejected without closing.
  await addSubject.click();
  const duplicateDialog = page.getByRole('dialog', { name: 'Add a subject to Boundary exam' });
  await duplicateDialog.getByLabel(/^Subject name/).fill('biology');
  await duplicateDialog.getByRole('button', { name: 'Add subject' }).click();
  await expect(
    duplicateDialog.getByText('This exam already has a subject with that name.')
  ).toBeVisible();
  await expect(duplicateDialog).toBeVisible();
  await expect(duplicateDialog.getByLabel(/^Subject name/)).toHaveValue('biology');
  await expect(duplicateDialog.getByLabel(/^Subject name/)).toHaveAttribute(
    'aria-invalid',
    'true'
  );
  await duplicateDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(duplicateDialog).toBeHidden();
  await expect(addSubject).toBeFocused();
  await expect(page.getByRole('link', { name: 'Biology' })).toHaveCount(1);

  // Typed confirmation is mandatory, and Keep it cancels without deleting.
  await page.getByRole('button', { name: 'Delete Biology' }).click();
  const deleteDialog = page.getByRole('dialog', { name: 'Delete this subject?' });
  await expect(deleteDialog).toBeVisible();
  const confirmDelete = deleteDialog.getByRole('button', { name: 'Delete permanently' });
  await expect(confirmDelete).toBeDisabled();
  await deleteDialog.getByRole('button', { name: 'Keep it' }).click();
  await expect(deleteDialog).toBeHidden();
  await expect(page.getByRole('link', { name: 'Biology' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete Biology' })).toBeFocused();

  expect(consoleErrors).toEqual([]);
});
