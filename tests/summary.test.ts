import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDashboardSummary,
  countDueReviews,
  countTopicStatuses,
  isReviewDue,
  safePercent,
  summarizeTasks,
  topicCompletionPercent
} from '../src/domain/summary';
import { parseLocalDate } from '../src/domain/dates';
import type { Flashcard, LocalDate, StudyTask, Topic } from '../src/types/models';
import { makeFlashcard, makeTask, makeTopic } from './helpers';

function isoAtLocalNoon(date: LocalDate): string {
  const value = parseLocalDate(date);
  value.setHours(12, 0, 0, 0);
  return value.toISOString();
}

test('safePercent handles empty and out-of-range inputs', () => {
  assert.equal(safePercent(0, 0), 0);
  assert.equal(safePercent(5, 0), 0);
  assert.equal(safePercent(-5, 10), 0);
  assert.equal(safePercent(15, 10), 100);
  assert.equal(safePercent(1, 3), 33);
});

test('review due checks use local calendar days and honour suspension', () => {
  const yesterday = isoAtLocalNoon('2026-01-09');
  const today = isoAtLocalNoon('2026-01-10');
  const tomorrow = isoAtLocalNoon('2026-01-11');

  assert.equal(isReviewDue({ nextRevisionAt: yesterday }, '2026-01-10'), true);
  assert.equal(isReviewDue({ nextRevisionAt: today }, '2026-01-10'), true);
  assert.equal(isReviewDue({ nextRevisionAt: tomorrow }, '2026-01-10'), false);
  assert.equal(isReviewDue({}, '2026-01-10'), false);
  assert.equal(
    isReviewDue({ nextRevisionAt: yesterday, isSuspended: true }, '2026-01-10'),
    false
  );
});

test('counts due topics and flashcards independently', () => {
  const due = isoAtLocalNoon('2026-01-09');
  const later = isoAtLocalNoon('2026-01-20');
  const topics: Topic[] = [
    makeTopic({ id: 't1', nextRevisionAt: due }),
    makeTopic({ id: 't2', nextRevisionAt: later }),
    makeTopic({ id: 't3', nextRevisionAt: undefined })
  ];
  const cards: Flashcard[] = [
    makeFlashcard({ id: 'c1', nextRevisionAt: due }),
    makeFlashcard({ id: 'c2', nextRevisionAt: later, isSuspended: true }),
    makeFlashcard({ id: 'c3', nextRevisionAt: due })
  ];
  assert.equal(countDueReviews(topics, '2026-01-10'), 1);
  assert.equal(countDueReviews(cards, '2026-01-10'), 2);
});

test('summarizes study tasks by status and due date', () => {
  const tasks: StudyTask[] = [
    makeTask({ id: '1', dueDate: '2026-01-09', status: 'pending' }),
    makeTask({ id: '2', dueDate: '2026-01-10', status: 'in_progress' }),
    makeTask({ id: '3', dueDate: '2026-01-12', status: 'pending' }),
    makeTask({
      id: '4',
      dueDate: '2026-01-01',
      status: 'completed',
      completedAt: '2026-01-01T10:00:00.000Z'
    })
  ];
  assert.deepEqual(summarizeTasks(tasks, '2026-01-10'), {
    open: 3,
    dueToday: 1,
    overdue: 1,
    completed: 1
  });
});

test('counts topic statuses and completion without dividing by zero', () => {
  const topics: Topic[] = [
    makeTopic({ id: '1', status: 'not_started' }),
    makeTopic({ id: '2', status: 'learning' }),
    makeTopic({ id: '3', status: 'completed' }),
    makeTopic({ id: '4', status: 'completed' }),
    makeTopic({ id: '5', status: 'needs_revision' })
  ];
  assert.deepEqual(countTopicStatuses(topics), {
    not_started: 1,
    learning: 1,
    needs_revision: 1,
    completed: 2
  });
  assert.equal(topicCompletionPercent(topics), 40);
  assert.equal(topicCompletionPercent([]), 0);
});

test('dashboard summary combines due revisions and syllabus progress', () => {
  const due = isoAtLocalNoon('2026-01-10');
  const topics: Topic[] = [
    makeTopic({ id: '1', status: 'completed', nextRevisionAt: due }),
    makeTopic({ id: '2', status: 'learning', nextRevisionAt: due })
  ];
  const cards: Flashcard[] = [
    makeFlashcard({ id: 'c1', nextRevisionAt: due }),
    makeFlashcard({ id: 'c2', nextRevisionAt: isoAtLocalNoon('2026-01-20') })
  ];
  const summary = calculateDashboardSummary({
    subjects: 2,
    chapters: 4,
    topics,
    flashcards: cards,
    tasks: [makeTask({ id: 'task-a', dueDate: '2026-01-10' })],
    today: '2026-01-10'
  });
  assert.equal(summary.subjectCount, 2);
  assert.equal(summary.chapterCount, 4);
  assert.equal(summary.topicCount, 2);
  assert.equal(summary.flashcardCount, 2);
  assert.equal(summary.dueReviewCount, 3);
  assert.equal(summary.topicCompletionPercent, 50);
  assert.equal(summary.tasks.open, 1);
});
