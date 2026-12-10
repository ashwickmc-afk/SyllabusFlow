import 'fake-indexeddb/auto';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  exportBackup,
  importBackup,
  createBackup,
  serializeBackup
} from '../src/data/backup';
import { RecordNotFoundError } from '../src/data/repositories';
import { STORE_NAMES } from '../src/data/schema';
import { DB_VERSION } from '../src/types/constants';
import { ValidationError } from '../src/domain/validation';
import {
  CREATED_AT,
  UPDATED_AT,
  emptyBackupEntities,
  makeExam,
  makeSubject,
  openTestDatabase,
  seedFullDatabase
} from './helpers';

test('opens schema version 1 with all 11 entity stores plus meta', async () => {
  const db = await openTestDatabase();
  try {
    assert.equal(db.storage.version, DB_VERSION);
    const stores = Array.from(db.storage.rawDatabaseForTests.objectStoreNames).sort();
    assert.deepEqual(stores, [...STORE_NAMES].sort());
  } finally {
    await db.close();
  }
});

test('repositories create, read, update and validate references', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;
    const exam = await repositories.exams.create({ name: 'Final exam' });
    const subject = await repositories.subjects.create({
      examId: exam.id,
      name: 'Chemistry'
    });
    const otherSubject = await repositories.subjects.create({
      examId: exam.id,
      name: 'Physics'
    });
    const chapter = await repositories.chapters.create({
      subjectId: subject.id,
      name: 'Atoms',
      position: 0
    });
    const topic = await repositories.topics.create({
      chapterId: chapter.id,
      subjectId: subject.id,
      name: 'Electron shells',
      status: 'learning',
      reviewStage: 0
    });

    assert.equal((await repositories.topics.get(topic.id))?.name, 'Electron shells');
    assert.equal(await repositories.topics.get('missing'), undefined);

    const updated = await repositories.topics.update(topic.id, { status: 'completed' });
    assert.equal(updated.status, 'completed');
    assert.equal(updated.createdAt, topic.createdAt);
    assert.equal(updated.updatedAt.length > 0, true);

    await assert.rejects(
      repositories.subjects.create({ examId: 'missing-exam', name: 'Bad subject' }),
      (error: unknown) => {
        assert.ok(error instanceof ValidationError);
        assert.ok(error.errors.examId);
        return true;
      }
    );

    await assert.rejects(
      repositories.topics.create({
        chapterId: chapter.id,
        subjectId: otherSubject.id,
        name: 'Mismatched topic',
        status: 'learning',
        reviewStage: 0
      }),
      (error: unknown) => {
        assert.ok(error instanceof ValidationError);
        assert.ok(error.errors.subjectId);
        return true;
      }
    );

    await assert.rejects(
      repositories.subjects.update(subject.id, { examId: 'gone' }),
      ValidationError
    );
    assert.equal((await repositories.subjects.get(subject.id))?.examId, exam.id);

    await assert.rejects(
      repositories.topics.update('missing-topic', { name: 'Nope' }),
      RecordNotFoundError
    );
  } finally {
    await db.close();
  }
});

test('chapter deletion cascades through topics, cards, questions, attempts and events', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;
    await seedFullDatabase(repositories);

    assert.equal(await repositories.chapters.remove('chapter-1'), true);
    assert.equal(await repositories.topics.count(), 0);
    assert.equal(await repositories.flashcards.count(), 0);
    assert.equal(await repositories.practiceQuestions.count(), 0);
    assert.equal(await repositories.practiceAttempts.count(), 0);
    assert.equal(await repositories.reviewEvents.count(), 0);
    assert.equal(await repositories.studyTasks.count(), 0);
    assert.equal(await repositories.studySessions.count(), 0);
    assert.equal(await repositories.subjects.count(), 1);
    assert.equal(await repositories.exams.count(), 1);

    await repositories.studyTasks.create({
      title: 'Subject-level task',
      type: 'other',
      status: 'pending',
      dueDate: '2026-02-01',
      subjectId: 'subject-1'
    });
    await repositories.studySessions.create({
      type: 'study',
      startedAt: CREATED_AT,
      endedAt: UPDATED_AT,
      durationMinutes: 30,
      subjectId: 'subject-1'
    });

    assert.equal(await repositories.exams.remove('exam-1'), true);
    assert.equal(await repositories.subjects.count(), 0);
    assert.equal(await repositories.chapters.count(), 0);
    assert.equal(await repositories.studyTasks.count(), 0);
    assert.equal(await repositories.studySessions.count(), 0);
    assert.equal(await repositories.settings.count(), 1);

    assert.equal(await repositories.exams.remove('exam-1'), false);
  } finally {
    await db.close();
  }
});

test('backup export and merge import round-trip every entity', async () => {
  const source = await openTestDatabase();
  const target = await openTestDatabase();
  try {
    await seedFullDatabase(source.repositories);
    const backup = await exportBackup(source.storage);
    assert.equal(backup.entities.exams.length, 1);
    assert.equal(backup.entities.settings.length, 1);

    const text = serializeBackup(backup);
    const imported = await importBackup(target.storage, text, { mode: 'merge' });
    assert.equal(imported.ok, true);
    if (!imported.ok) return;
    assert.equal(imported.stats.totalImported, 11);
    assert.equal(imported.stats.totalSkipped, 0);

    assert.equal((await target.repositories.topics.get('topic-1'))?.name, 'Mitochondria');
    const card = await target.repositories.flashcards.get('flashcard-1');
    assert.ok(card);
    assert.ok(card.front.length > 0);
    assert.equal((await target.repositories.settings.get('user'))?.theme, 'dark');
    assert.equal(await target.repositories.practiceAttempts.count(), 1);
    assert.equal(await target.repositories.reviewEvents.count(), 1);

    const repeated = await importBackup(source.storage, text, { mode: 'merge' });
    assert.equal(repeated.ok, true);
    if (!repeated.ok) return;
    assert.equal(repeated.stats.totalImported, 0);
    assert.equal(repeated.stats.totalSkipped, 11);
    assert.equal(await source.repositories.exams.count(), 1);
  } finally {
    await source.close();
    await target.close();
  }
});

test('replace import clears existing data only after successful validation', async () => {
  const db = await openTestDatabase();
  try {
    await seedFullDatabase(db.repositories);

    const replacement = createBackup({
      ...emptyBackupEntities(),
      exams: [makeExam({ id: 'exam-new', name: 'Replacement exam' })]
    });
    const replaced = await importBackup(db.storage, serializeBackup(replacement), {
      mode: 'replace'
    });
    assert.equal(replaced.ok, true);
    assert.equal(await db.repositories.exams.count(), 1);
    assert.equal((await db.repositories.exams.get('exam-new'))?.name, 'Replacement exam');
    assert.equal(await db.repositories.subjects.count(), 0);
    assert.equal(await db.repositories.topics.count(), 0);
    assert.equal(await db.repositories.settings.count(), 0);

    const before = await db.storage.getCounts();
    const broken = createBackup({
      ...emptyBackupEntities(),
      subjects: [makeSubject({ id: 'subject-x', examId: 'missing-exam' })]
    });
    const failed = await importBackup(db.storage, serializeBackup(broken), {
      mode: 'replace'
    });
    assert.equal(failed.ok, false);
    if (!failed.ok) {
      assert.equal(failed.totalIssues, 1);
      assert.ok(failed.issues[0]?.path.includes('examId'));
    }

    assert.deepEqual(await db.storage.getCounts(), before);
    assert.equal(await db.repositories.exams.count(), 1);
  } finally {
    await db.close();
  }
});

test('eraseAllData removes every entity and settings record', async () => {
  const db = await openTestDatabase();
  try {
    await seedFullDatabase(db.repositories);
    assert.equal(await db.storage.totalRecordCount(), 11);
    await db.storage.eraseAllData();
    assert.equal(await db.storage.totalRecordCount(), 0);
    assert.equal(await db.repositories.settings.count(), 0);
  } finally {
    await db.close();
  }
});
