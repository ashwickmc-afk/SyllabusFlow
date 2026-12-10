import 'fake-indexeddb/auto';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createChapter,
  createExam,
  createSubject,
  createTopic,
  deleteEntity,
  getDeleteImpact,
  getSyllabusOverview,
  listChapters,
  listSubjects,
  listTopics,
  updateChapter,
  updateExam,
  updateSubject,
  updateTopic
} from '../src/services/academic';
import type { Repositories } from '../src/data/repositories';
import type { TopicStatus } from '../src/types/constants';
import { openTestDatabase } from './helpers';

async function seedChain(repositories: Repositories) {
  const exam = await createExam(repositories, {
    name: 'Final examinations',
    examDate: '2026-03-01',
    description: 'Term two finals'
  });
  assert.equal(exam.ok, true);
  if (!exam.ok) throw new Error('exam fixture failed');

  const subject = await createSubject(repositories, {
    examId: exam.value.id,
    name: 'Biology',
    color: '#1d5b47',
    targetMinutesPerWeek: 180
  });
  assert.equal(subject.ok, true);
  if (!subject.ok) throw new Error('subject fixture failed');

  const chapter = await createChapter(repositories, {
    subjectId: subject.value.id,
    name: 'Cell structure'
  });
  assert.equal(chapter.ok, true);
  if (!chapter.ok) throw new Error('chapter fixture failed');

  const topic = await createTopic(repositories, {
    chapterId: chapter.value.id,
    name: 'Mitochondria',
    status: 'learning'
  });
  assert.equal(topic.ok, true);
  if (!topic.ok) throw new Error('topic fixture failed');

  return { exam: exam.value, subject: subject.value, chapter: chapter.value, topic: topic.value };
}

test('academic services create a validated exam → subject → chapter → topic chain', async () => {
  const db = await openTestDatabase();
  try {
    const chain = await seedChain(db.repositories);

    assert.equal(chain.subject.examId, chain.exam.id);
    assert.equal(chain.chapter.subjectId, chain.subject.id);
    assert.equal(chain.topic.chapterId, chain.chapter.id);
    assert.equal(chain.topic.subjectId, chain.subject.id);
    assert.equal(chain.topic.status, 'learning');
    assert.equal(chain.topic.reviewStage, 0);
    assert.equal(chain.chapter.position, 0);

    const [subjects, chapters, topics] = await Promise.all([
      listSubjects(db.repositories, chain.exam.id),
      listChapters(db.repositories, chain.subject.id),
      listTopics(db.repositories, chain.chapter.id)
    ]);
    assert.deepEqual(subjects.map((subject) => subject.name), ['Biology']);
    assert.deepEqual(chapters.map((chapter) => chapter.name), ['Cell structure']);
    assert.deepEqual(topics.map((topic) => topic.name), ['Mitochondria']);
  } finally {
    await db.close();
  }
});

test('names are trimmed and duplicates are rejected case-insensitively per parent', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;

    const first = await createExam(repositories, { name: '  Biology  ' });
    assert.equal(first.ok, true);
    if (!first.ok) return;
    assert.equal(first.value.name, 'Biology');

    const duplicateExam = await createExam(repositories, { name: 'biology' });
    assert.equal(duplicateExam.ok, false);
    if (!duplicateExam.ok) assert.ok(duplicateExam.errors.name);

    const secondExam = await createExam(repositories, { name: 'Physics' });
    assert.equal(secondExam.ok, true);
    if (!secondExam.ok) return;

    const subject = await createSubject(repositories, {
      examId: first.value.id,
      name: '  Chemistry  '
    });
    assert.equal(subject.ok, true);
    if (!subject.ok) return;
    assert.equal(subject.value.name, 'Chemistry');

    const duplicateSubject = await createSubject(repositories, {
      examId: first.value.id,
      name: 'chemistry'
    });
    assert.equal(duplicateSubject.ok, false);

    const sameNameOtherExam = await createSubject(repositories, {
      examId: secondExam.value.id,
      name: 'Chemistry'
    });
    assert.equal(sameNameOtherExam.ok, true);

    const chapter = await createChapter(repositories, {
      subjectId: subject.value.id,
      name: '  Atoms  '
    });
    assert.equal(chapter.ok, true);
    if (!chapter.ok) return;

    const duplicateChapter = await createChapter(repositories, {
      subjectId: subject.value.id,
      name: 'ATOMS'
    });
    assert.equal(duplicateChapter.ok, false);

    const topic = await createTopic(repositories, {
      chapterId: chapter.value.id,
      name: '  Isotopes  '
    });
    assert.equal(topic.ok, true);
    if (!topic.ok) return;
    assert.equal(topic.value.name, 'Isotopes');

    const duplicateTopic = await createTopic(repositories, {
      chapterId: chapter.value.id,
      name: 'isotopes'
    });
    assert.equal(duplicateTopic.ok, false);

    const invalid = await createTopic(repositories, {
      chapterId: 'missing-chapter',
      name: 'Orphan'
    });
    assert.equal(invalid.ok, false);
  } finally {
    await db.close();
  }
});

test('updates rename, clear optional fields, and still reject duplicates', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;
    const chain = await seedChain(repositories);

    const renamed = await updateExam(repositories, chain.exam.id, {
      name: '  Board examinations ',
      examDate: '',
      description: ''
    });
    assert.equal(renamed.ok, true);
    if (!renamed.ok) return;
    assert.equal(renamed.value.name, 'Board examinations');
    assert.equal(renamed.value.examDate, undefined);
    assert.equal(renamed.value.description, undefined);

    const clearedSubject = await updateSubject(repositories, chain.subject.id, {
      description: '',
      color: '',
      targetMinutesPerWeek: null
    });
    assert.equal(clearedSubject.ok, true);
    if (!clearedSubject.ok) return;
    assert.equal(clearedSubject.value.description, undefined);
    assert.equal(clearedSubject.value.color, undefined);
    assert.equal(clearedSubject.value.targetMinutesPerWeek, undefined);

    const noOpRename = await updateChapter(repositories, chain.chapter.id, {
      name: 'Cell structure'
    });
    assert.equal(noOpRename.ok, true);

    const clearedTopic = await updateTopic(repositories, chain.topic.id, {
      notes: '  ',
      difficulty: null,
      status: 'needs_revision'
    });
    assert.equal(clearedTopic.ok, true);
    if (!clearedTopic.ok) return;
    assert.equal(clearedTopic.value.notes, undefined);
    assert.equal(clearedTopic.value.difficulty, undefined);
    assert.equal(clearedTopic.value.status, 'needs_revision');

    const other = await createChapter(repositories, {
      subjectId: chain.subject.id,
      name: 'Genetics'
    });
    assert.equal(other.ok, true);
    if (!other.ok) return;

    const conflict = await updateChapter(repositories, other.value.id, { name: 'cell STRUCTURE' });
    assert.equal(conflict.ok, false);
    if (!conflict.ok) assert.ok(conflict.errors.name);

    const missing = await updateTopic(repositories, 'missing-topic', { name: 'Nope' });
    assert.equal(missing.ok, false);
  } finally {
    await db.close();
  }
});

test('delete impact counts the full cascade for a chapter', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;
    const chain = await seedChain(repositories);

    await repositories.studyTasks.create({
      title: 'Review mitochondria',
      type: 'revision',
      status: 'pending',
      dueDate: '2026-02-01',
      subjectId: chain.subject.id,
      topicId: chain.topic.id
    });
    await repositories.studySessions.create({
      type: 'study',
      startedAt: '2026-01-02T09:00:00.000Z',
      endedAt: '2026-01-02T09:30:00.000Z',
      durationMinutes: 30,
      subjectId: chain.subject.id,
      topicId: chain.topic.id
    });
    await repositories.flashcards.create({
      chapterId: chain.chapter.id,
      subjectId: chain.subject.id,
      front: 'Powerhouse?',
      back: 'Mitochondrion',
      reviewStage: 0,
      nextRevisionAt: '2026-01-05T09:00:00.000Z'
    });
    const question = await repositories.practiceQuestions.create({
      chapterId: chain.chapter.id,
      subjectId: chain.subject.id,
      type: 'short_answer',
      prompt: 'What does the mitochondrion produce?',
      correctAnswer: 'ATP'
    });
    await repositories.practiceAttempts.create({
      questionId: question.id,
      answer: 'Glucose',
      isCorrect: false,
      attemptedAt: '2026-01-02T10:00:00.000Z'
    });
    await repositories.reviewEvents.create({
      entityType: 'topic',
      entityId: chain.topic.id,
      rating: 'okay',
      reviewedAt: '2026-01-02T09:00:00.000Z',
      previousStage: 0,
      nextStage: 1,
      intervalDays: 1,
      nextRevisionAt: '2026-01-03T09:00:00.000Z'
    });

    const impact = await getDeleteImpact(repositories, 'chapter', chain.chapter.id);
    assert.ok(impact);
    assert.equal(impact.chapters, 1);
    assert.equal(impact.topics, 1);
    assert.equal(impact.studyTasks, 1);
    assert.equal(impact.studySessions, 1);
    assert.equal(impact.flashcards, 1);
    assert.equal(impact.practiceQuestions, 1);
    assert.equal(impact.practiceAttempts, 1);
    assert.equal(impact.reviewEvents, 1);
    assert.equal(impact.total, 8);

    const removed = await deleteEntity(repositories, 'chapter', chain.chapter.id);
    assert.equal(removed.ok, true);
    assert.equal(await repositories.chapters.count(), 0);
    assert.equal(await repositories.topics.count(), 0);
    assert.equal(await repositories.studyTasks.count(), 0);
    assert.equal(await repositories.studySessions.count(), 0);
    assert.equal(await repositories.flashcards.count(), 0);
    assert.equal(await repositories.practiceQuestions.count(), 0);
    assert.equal(await repositories.practiceAttempts.count(), 0);
    assert.equal(await repositories.reviewEvents.count(), 0);
    assert.equal(await repositories.subjects.count(), 1);
    assert.equal(await repositories.exams.count(), 1);
  } finally {
    await db.close();
  }
});

test('delete impact spans subjects for an exam and removal is atomic', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;
    const chain = await seedChain(repositories);
    const secondSubject = await createSubject(repositories, {
      examId: chain.exam.id,
      name: 'Physics'
    });
    assert.equal(secondSubject.ok, true);
    if (!secondSubject.ok) return;
    const secondChapter = await createChapter(repositories, {
      subjectId: secondSubject.value.id,
      name: 'Motion'
    });
    assert.equal(secondChapter.ok, true);
    if (!secondChapter.ok) return;

    // Focus sessions can be linked by subject only or by subject + topic; both
    // paths are removed by the exam cascade.
    await repositories.studySessions.create({
      type: 'study',
      startedAt: '2026-01-02T09:00:00.000Z',
      endedAt: '2026-01-02T09:25:00.000Z',
      durationMinutes: 25,
      subjectId: chain.subject.id,
      topicId: chain.topic.id
    });
    await repositories.studySessions.create({
      type: 'revision',
      startedAt: '2026-01-03T09:00:00.000Z',
      endedAt: '2026-01-03T09:25:00.000Z',
      durationMinutes: 25,
      subjectId: secondSubject.value.id
    });

    const impact = await getDeleteImpact(repositories, 'exam', chain.exam.id);
    assert.ok(impact);
    assert.equal(impact.exams, 1);
    assert.equal(impact.subjects, 2);
    assert.equal(impact.chapters, 2);
    assert.equal(impact.topics, 1);
    assert.equal(impact.studySessions, 2);

    const removed = await deleteEntity(repositories, 'exam', chain.exam.id);
    assert.equal(removed.ok, true);
    if (removed.ok) assert.equal(removed.value, true);

    for (const repository of [
      repositories.exams,
      repositories.subjects,
      repositories.chapters,
      repositories.topics,
      repositories.studySessions
    ]) {
      assert.equal(await repository.count(), 0);
    }

    const missingImpact = await getDeleteImpact(repositories, 'exam', chain.exam.id);
    assert.equal(missingImpact, null);

    const missingDelete = await deleteEntity(repositories, 'exam', chain.exam.id);
    assert.equal(missingDelete.ok, true);
    if (missingDelete.ok) assert.equal(missingDelete.value, false);
  } finally {
    await db.close();
  }
});

test('overview groups subjects by exam and reports completion and due reviews', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;
    const chain = await seedChain(repositories);

    await updateTopic(repositories, chain.topic.id, { status: 'completed' });
    const learning = await createTopic(repositories, {
      chapterId: chain.chapter.id,
      name: 'Cell membrane',
      status: 'learning'
    });
    assert.equal(learning.ok, true);
    if (!learning.ok) return;
    await updateTopic(repositories, learning.value.id, { status: 'learning' });
    await repositories.topics.put({
      ...learning.value,
      nextRevisionAt: '2026-01-05T12:00:00.000Z'
    });

    // A due flashcard in the same subject must be included in the subject's
    // due-review count, not just due topics.
    await repositories.flashcards.create({
      chapterId: chain.chapter.id,
      subjectId: chain.subject.id,
      front: 'Powerhouse of the cell?',
      back: 'Mitochondrion',
      reviewStage: 1,
      nextRevisionAt: '2026-01-04T12:00:00.000Z'
    });

    const physics = await createSubject(repositories, {
      examId: chain.exam.id,
      name: 'Physics'
    });
    assert.equal(physics.ok, true);
    if (!physics.ok) return;

    const archived = await createExam(repositories, { name: 'Old mock', examDate: '2025-01-01' });
    assert.equal(archived.ok, true);
    if (!archived.ok) return;
    await updateExam(repositories, archived.value.id, { isArchived: true });

    const groups = await getSyllabusOverview(repositories, '2026-01-10');
    assert.equal(groups.length, 1);
    const group = groups[0];
    assert.ok(group);
    assert.equal(group.exam.id, chain.exam.id);
    assert.equal(group.subjects.length, 2);
    assert.equal(group.topicCount, 2);
    assert.equal(group.completedTopics, 1);
    assert.equal(group.completionPercent, 50);

    const biology = group.subjects.find((item) => item.subject.name === 'Biology');
    assert.ok(biology);
    assert.equal(biology.chapterCount, 1);
    assert.equal(biology.topicCount, 2);
    assert.equal(biology.completedTopics, 1);
    assert.equal(biology.completionPercent, 50);
    assert.equal(biology.dueReviews, 2);
  } finally {
    await db.close();
  }
});

test('rejects blank and overlong names for every academic record', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;

    const blankExam = await createExam(repositories, { name: '   ' });
    assert.equal(blankExam.ok, false);
    if (!blankExam.ok) assert.ok(blankExam.errors.name);

    const longExam = await createExam(repositories, { name: 'x'.repeat(121) });
    assert.equal(longExam.ok, false);
    if (!longExam.ok) assert.ok(longExam.errors.name);

    const exam = await createExam(repositories, { name: 'Valid exam' });
    assert.equal(exam.ok, true);
    if (!exam.ok) return;

    const blankSubject = await createSubject(repositories, {
      examId: exam.value.id,
      name: '\t  '
    });
    assert.equal(blankSubject.ok, false);
    if (!blankSubject.ok) assert.ok(blankSubject.errors.name);

    const longSubject = await createSubject(repositories, {
      examId: exam.value.id,
      name: 's'.repeat(121)
    });
    assert.equal(longSubject.ok, false);
    if (!longSubject.ok) assert.ok(longSubject.errors.name);

    const subject = await createSubject(repositories, {
      examId: exam.value.id,
      name: 'Valid subject'
    });
    assert.equal(subject.ok, true);
    if (!subject.ok) return;

    const blankChapter = await createChapter(repositories, {
      subjectId: subject.value.id,
      name: '  '
    });
    assert.equal(blankChapter.ok, false);
    if (!blankChapter.ok) assert.ok(blankChapter.errors.name);

    const longChapter = await createChapter(repositories, {
      subjectId: subject.value.id,
      name: 'c'.repeat(161)
    });
    assert.equal(longChapter.ok, false);
    if (!longChapter.ok) assert.ok(longChapter.errors.name);

    const chapter = await createChapter(repositories, {
      subjectId: subject.value.id,
      name: 'Valid chapter'
    });
    assert.equal(chapter.ok, true);
    if (!chapter.ok) return;

    const blankTopic = await createTopic(repositories, {
      chapterId: chapter.value.id,
      name: '  '
    });
    assert.equal(blankTopic.ok, false);
    if (!blankTopic.ok) assert.ok(blankTopic.errors.name);

    const longTopic = await createTopic(repositories, {
      chapterId: chapter.value.id,
      name: 't'.repeat(201)
    });
    assert.equal(longTopic.ok, false);
    if (!longTopic.ok) assert.ok(longTopic.errors.name);

    const blankRename = await updateSubject(repositories, subject.value.id, { name: ' ' });
    assert.equal(blankRename.ok, false);
    if (!blankRename.ok) assert.ok(blankRename.errors.name);
  } finally {
    await db.close();
  }
});

test('duplicate names are scoped to the direct parent and still checked on update', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;
    const examA = await createExam(repositories, { name: 'Exam A' });
    const examB = await createExam(repositories, { name: 'Exam B' });
    assert.equal(examA.ok, true);
    assert.equal(examB.ok, true);
    if (!examA.ok || !examB.ok) return;

    const biologyA = await createSubject(repositories, {
      examId: examA.value.id,
      name: 'Biology'
    });
    const biologyB = await createSubject(repositories, {
      examId: examB.value.id,
      name: 'Biology'
    });
    assert.equal(biologyA.ok, true);
    assert.equal(biologyB.ok, true);
    if (!biologyA.ok || !biologyB.ok) return;

    const chemistryA = await createSubject(repositories, {
      examId: examA.value.id,
      name: 'Chemistry'
    });
    assert.equal(chemistryA.ok, true);
    if (!chemistryA.ok) return;

    const duplicateSubject = await createSubject(repositories, {
      examId: examA.value.id,
      name: 'biology'
    });
    assert.equal(duplicateSubject.ok, false);
    if (!duplicateSubject.ok) assert.ok(duplicateSubject.errors.name);

    const renamedIntoConflict = await updateSubject(repositories, chemistryA.value.id, {
      name: ' BIOLOGY '
    });
    assert.equal(renamedIntoConflict.ok, false);
    if (!renamedIntoConflict.ok) assert.ok(renamedIntoConflict.errors.name);

    const moveAcrossExam = await updateSubject(repositories, chemistryA.value.id, {
      examId: examB.value.id
    });
    assert.equal(moveAcrossExam.ok, true);
    if (moveAcrossExam.ok) assert.equal(moveAcrossExam.value.examId, examB.value.id);

    // Moving into an exam that already has a case-insensitive match is rejected.
    const moveIntoConflict = await updateSubject(repositories, biologyA.value.id, {
      examId: examB.value.id,
      name: 'biology'
    });
    assert.equal(moveIntoConflict.ok, false);
    if (!moveIntoConflict.ok) assert.ok(moveIntoConflict.errors.name);

    const duplicateExamRename = await updateExam(repositories, examB.value.id, { name: 'exam a' });
    assert.equal(duplicateExamRename.ok, false);
    if (!duplicateExamRename.ok) assert.ok(duplicateExamRename.errors.name);

    // Same chapter/topic names are allowed under different parents.
    const cellsA = await createChapter(repositories, {
      subjectId: biologyA.value.id,
      name: 'Cells'
    });
    const cellsB = await createChapter(repositories, {
      subjectId: biologyB.value.id,
      name: 'Cells'
    });
    assert.equal(cellsA.ok, true);
    assert.equal(cellsB.ok, true);
    if (!cellsA.ok || !cellsB.ok) return;

    const duplicateChapter = await createChapter(repositories, {
      subjectId: biologyA.value.id,
      name: 'CELLS'
    });
    assert.equal(duplicateChapter.ok, false);
    if (!duplicateChapter.ok) assert.ok(duplicateChapter.errors.name);

    const atpA = await createTopic(repositories, {
      chapterId: cellsA.value.id,
      name: 'ATP'
    });
    const atpB = await createTopic(repositories, {
      chapterId: cellsB.value.id,
      name: 'ATP'
    });
    assert.equal(atpA.ok, true);
    assert.equal(atpB.ok, true);
    if (!atpA.ok || !atpB.ok) return;

    const duplicateTopic = await createTopic(repositories, {
      chapterId: cellsA.value.id,
      name: 'atp'
    });
    assert.equal(duplicateTopic.ok, false);
    if (!duplicateTopic.ok) assert.ok(duplicateTopic.errors.name);

    const topicRenameConflict = await updateTopic(repositories, atpB.value.id, { name: 'ATP' });
    assert.equal(topicRenameConflict.ok, true);
  } finally {
    await db.close();
  }
});

test('missing parents, missing records and invalid values report field failures', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;

    const missingExamParent = await createSubject(repositories, {
      examId: 'missing-exam',
      name: 'Ghost subject'
    });
    assert.equal(missingExamParent.ok, false);
    if (!missingExamParent.ok) assert.ok(missingExamParent.errors.examId);

    const missingSubjectParent = await createChapter(repositories, {
      subjectId: 'missing-subject',
      name: 'Ghost chapter'
    });
    assert.equal(missingSubjectParent.ok, false);
    if (!missingSubjectParent.ok) assert.ok(missingSubjectParent.errors.subjectId);

    const missingChapterParent = await createTopic(repositories, {
      chapterId: 'missing-chapter',
      name: 'Ghost topic'
    });
    assert.equal(missingChapterParent.ok, false);
    if (!missingChapterParent.ok) assert.ok(missingChapterParent.errors.chapterId);

    const chain = await seedChain(repositories);

    const invalidStatus = await createTopic(repositories, {
      chapterId: chain.chapter.id,
      name: 'Invalid status',
      status: 'bogus' as TopicStatus
    });
    assert.equal(invalidStatus.ok, false);
    if (!invalidStatus.ok) assert.ok(invalidStatus.errors.status);

    for (const difficulty of [0, 6]) {
      const invalidDifficulty = await createTopic(repositories, {
        chapterId: chain.chapter.id,
        name: `Invalid difficulty ${difficulty}`,
        difficulty
      });
      assert.equal(invalidDifficulty.ok, false);
      if (!invalidDifficulty.ok) assert.ok(invalidDifficulty.errors.difficulty);
    }

    const invalidColour = await createSubject(repositories, {
      examId: chain.exam.id,
      name: 'Bad colour',
      color: 'blue'
    });
    assert.equal(invalidColour.ok, false);
    if (!invalidColour.ok) assert.ok(invalidColour.errors.color);

    const invalidTarget = await createSubject(repositories, {
      examId: chain.exam.id,
      name: 'Bad target',
      targetMinutesPerWeek: 10_081
    });
    assert.equal(invalidTarget.ok, false);
    if (!invalidTarget.ok) assert.ok(invalidTarget.errors.targetMinutesPerWeek);

    const invalidDate = await createExam(repositories, {
      name: 'Bad date',
      examDate: 'not-a-date'
    });
    assert.equal(invalidDate.ok, false);
    if (!invalidDate.ok) assert.ok(invalidDate.errors.examDate);

    const missingUpdates = await Promise.all([
      updateExam(repositories, 'missing-exam', { name: 'Nope' }),
      updateSubject(repositories, 'missing-subject', { name: 'Nope' }),
      updateChapter(repositories, 'missing-chapter', { name: 'Nope' }),
      updateTopic(repositories, 'missing-topic', { name: 'Nope' })
    ]);
    for (const result of missingUpdates) {
      assert.equal(result.ok, false);
      if (!result.ok) assert.equal(result.errors.name, undefined);
    }
  } finally {
    await db.close();
  }
});

test('chapter positions stay ordered and new chapters append after deletions', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;
    const chain = await seedChain(repositories);

    for (const name of ['Alpha', 'Beta', 'Gamma']) {
      const created = await createChapter(repositories, { subjectId: chain.subject.id, name });
      assert.equal(created.ok, true);
    }

    let chapters = await listChapters(repositories, chain.subject.id);
    assert.deepEqual(
      chapters.map((chapter) => [chapter.name, chapter.position]),
      [
        ['Cell structure', 0],
        ['Alpha', 1],
        ['Beta', 2],
        ['Gamma', 3]
      ]
    );

    await deleteEntity(repositories, 'chapter', chapters[2]?.id ?? '');
    chapters = await listChapters(repositories, chain.subject.id);
    assert.deepEqual(
      chapters.map((chapter) => [chapter.name, chapter.position]),
      [
        ['Cell structure', 0],
        ['Alpha', 1],
        ['Gamma', 3]
      ]
    );

    const appended = await createChapter(repositories, {
      subjectId: chain.subject.id,
      name: 'Delta'
    });
    assert.equal(appended.ok, true);
    if (!appended.ok) return;
    assert.equal(appended.value.position, 4);

    chapters = await listChapters(repositories, chain.subject.id);
    assert.deepEqual(
      chapters.map((chapter) => chapter.name),
      ['Cell structure', 'Alpha', 'Gamma', 'Delta']
    );
  } finally {
    await db.close();
  }
});

test('subject delete impact includes every child and cascades atomically', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;
    const chain = await seedChain(repositories);

    await repositories.studyTasks.create({
      title: 'Review the whole subject',
      type: 'revision',
      status: 'pending',
      dueDate: '2026-02-01',
      subjectId: chain.subject.id,
      topicId: chain.topic.id
    });
    await repositories.studySessions.create({
      type: 'study',
      startedAt: '2026-01-02T09:00:00.000Z',
      endedAt: '2026-01-02T09:30:00.000Z',
      durationMinutes: 30,
      subjectId: chain.subject.id,
      topicId: chain.topic.id
    });
    const flashcard = await repositories.flashcards.create({
      chapterId: chain.chapter.id,
      subjectId: chain.subject.id,
      front: 'Powerhouse?',
      back: 'Mitochondrion',
      reviewStage: 0,
      nextRevisionAt: '2026-01-05T09:00:00.000Z'
    });
    const question = await repositories.practiceQuestions.create({
      chapterId: chain.chapter.id,
      subjectId: chain.subject.id,
      type: 'short_answer',
      prompt: 'What does the mitochondrion produce?',
      correctAnswer: 'ATP'
    });
    await repositories.practiceAttempts.create({
      questionId: question.id,
      answer: 'Glucose',
      isCorrect: false,
      attemptedAt: '2026-01-02T10:00:00.000Z'
    });
    await repositories.reviewEvents.create({
      entityType: 'topic',
      entityId: chain.topic.id,
      rating: 'okay',
      reviewedAt: '2026-01-02T09:00:00.000Z',
      previousStage: 0,
      nextStage: 1,
      intervalDays: 1,
      nextRevisionAt: '2026-01-03T09:00:00.000Z'
    });
    await repositories.reviewEvents.create({
      entityType: 'flashcard',
      entityId: flashcard.id,
      rating: 'easy',
      reviewedAt: '2026-01-02T09:00:00.000Z',
      previousStage: 0,
      nextStage: 1,
      intervalDays: 3,
      nextRevisionAt: '2026-01-05T09:00:00.000Z'
    });

    const impact = await getDeleteImpact(repositories, 'subject', chain.subject.id);
    assert.ok(impact);
    assert.equal(impact.label, chain.subject.name);
    assert.equal(impact.subjects, 1);
    assert.equal(impact.chapters, 1);
    assert.equal(impact.topics, 1);
    assert.equal(impact.studyTasks, 1);
    assert.equal(impact.studySessions, 1);
    assert.equal(impact.flashcards, 1);
    assert.equal(impact.practiceQuestions, 1);
    assert.equal(impact.practiceAttempts, 1);
    assert.equal(impact.reviewEvents, 2);
    assert.equal(impact.total, 10);

    const removed = await deleteEntity(repositories, 'subject', chain.subject.id);
    assert.equal(removed.ok, true);
    if (removed.ok) assert.equal(removed.value, true);
    for (const repository of [
      repositories.subjects,
      repositories.chapters,
      repositories.topics,
      repositories.studyTasks,
      repositories.studySessions,
      repositories.flashcards,
      repositories.practiceQuestions,
      repositories.practiceAttempts,
      repositories.reviewEvents
    ]) {
      assert.equal(await repository.count(), 0);
    }
    assert.equal(await repositories.exams.count(), 1);
  } finally {
    await db.close();
  }
});

test('topic delete impact only removes the topic and its direct dependants', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;
    const chain = await seedChain(repositories);

    await repositories.studyTasks.create({
      title: 'Revise mitochondria',
      type: 'revision',
      status: 'pending',
      dueDate: '2026-02-01',
      topicId: chain.topic.id
    });
    await repositories.studySessions.create({
      type: 'study',
      startedAt: '2026-01-02T09:00:00.000Z',
      endedAt: '2026-01-02T09:30:00.000Z',
      durationMinutes: 30,
      topicId: chain.topic.id
    });
    await repositories.flashcards.create({
      chapterId: chain.chapter.id,
      subjectId: chain.subject.id,
      front: 'Powerhouse?',
      back: 'Mitochondrion',
      reviewStage: 0,
      nextRevisionAt: '2026-01-05T09:00:00.000Z'
    });
    await repositories.reviewEvents.create({
      entityType: 'topic',
      entityId: chain.topic.id,
      rating: 'okay',
      reviewedAt: '2026-01-02T09:00:00.000Z',
      previousStage: 0,
      nextStage: 1,
      intervalDays: 1,
      nextRevisionAt: '2026-01-03T09:00:00.000Z'
    });

    const impact = await getDeleteImpact(repositories, 'topic', chain.topic.id);
    assert.ok(impact);
    assert.equal(impact.subjects, 0);
    assert.equal(impact.chapters, 0);
    assert.equal(impact.topics, 1);
    assert.equal(impact.studyTasks, 1);
    assert.equal(impact.studySessions, 1);
    assert.equal(impact.flashcards, 0);
    assert.equal(impact.reviewEvents, 1);
    assert.equal(impact.total, 4);

    const removed = await deleteEntity(repositories, 'topic', chain.topic.id);
    assert.equal(removed.ok, true);
    assert.equal(await repositories.topics.count(), 0);
    assert.equal(await repositories.studyTasks.count(), 0);
    assert.equal(await repositories.studySessions.count(), 0);
    assert.equal(await repositories.reviewEvents.count(), 0);
    assert.equal(await repositories.flashcards.count(), 1);
    assert.equal(await repositories.chapters.count(), 1);
  } finally {
    await db.close();
  }
});

test('overview handles zero topics and excludes suspended flashcards from due counts', async () => {
  const db = await openTestDatabase();
  try {
    const repositories = db.repositories;

    const exam = await createExam(repositories, { name: 'Mock week' });
    assert.equal(exam.ok, true);
    if (!exam.ok) return;
    const subject = await createSubject(repositories, {
      examId: exam.value.id,
      name: 'Empty subject'
    });
    assert.equal(subject.ok, true);
    if (!subject.ok) return;

    let groups = await getSyllabusOverview(repositories, '2026-01-10');
    assert.equal(groups.length, 1);
    const emptyGroup = groups[0];
    assert.ok(emptyGroup);
    assert.equal(emptyGroup.completionPercent, 0);
    const emptySubject = emptyGroup.subjects[0];
    assert.ok(emptySubject);
    assert.equal(emptySubject.chapterCount, 0);
    assert.equal(emptySubject.topicCount, 0);
    assert.equal(emptySubject.completionPercent, 0);
    assert.equal(emptySubject.dueReviews, 0);

    const chapter = await createChapter(repositories, {
      subjectId: subject.value.id,
      name: 'Cells'
    });
    assert.equal(chapter.ok, true);
    if (!chapter.ok) return;
    const topic = await createTopic(repositories, {
      chapterId: chapter.value.id,
      name: 'Mitochondria'
    });
    assert.equal(topic.ok, true);
    if (!topic.ok) return;
    await repositories.topics.put({
      ...topic.value,
      nextRevisionAt: '2026-01-05T12:00:00.000Z'
    });
    await repositories.flashcards.create({
      chapterId: chapter.value.id,
      subjectId: subject.value.id,
      front: 'Suspended card',
      back: 'Not due',
      reviewStage: 1,
      nextRevisionAt: '2026-01-04T12:00:00.000Z',
      isSuspended: true
    });

    groups = await getSyllabusOverview(repositories, '2026-01-10');
    const dueSubject = groups[0]?.subjects[0];
    assert.ok(dueSubject);
    assert.equal(dueSubject.dueReviews, 1);
    assert.equal(dueSubject.completionPercent, 0);

    await repositories.flashcards.create({
      chapterId: chapter.value.id,
      subjectId: subject.value.id,
      front: 'Active card',
      back: 'Due',
      reviewStage: 1,
      nextRevisionAt: '2026-01-04T12:00:00.000Z'
    });

    groups = await getSyllabusOverview(repositories, '2026-01-10');
    assert.equal(groups[0]?.subjects[0]?.dueReviews, 2);
  } finally {
    await db.close();
  }
});
