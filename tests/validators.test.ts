import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateChapter,
  validateExam,
  validateFlashcard,
  validatePracticeAttempt,
  validatePracticeQuestion,
  validateReviewEvent,
  validateStudySession,
  validateStudyTask,
  validateSubject,
  validateTopic,
  validateUserSettings,
  type FieldErrors,
  type ValidationResult
} from '../src/domain/validation';
import {
  makeAttempt,
  makeChapter,
  makeExam,
  makeFlashcard,
  makeQuestion,
  makeReviewEvent,
  makeSession,
  makeSettings,
  makeSubject,
  makeTask,
  makeTopic
} from './helpers';

function errorsOf(result: ValidationResult<unknown>): FieldErrors {
  assert.equal(result.ok, false, 'expected validation to fail');
  if (result.ok) throw new Error('unreachable');
  return result.errors;
}

test('accepts a valid exam and drops unknown fields during normalisation', () => {
  const result = validateExam({ ...makeExam({ examDate: '2026-06-15' }), injected: 'nope' });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.name, 'Semester exam');
  assert.equal(result.value.examDate, '2026-06-15');
  assert.equal('injected' in result.value, false);
});

test('reports exam field errors with structured keys', () => {
  const errors = errorsOf(
    validateExam({ ...makeExam(), name: '   ', examDate: '2026-02-30', createdAt: 'bad' })
  );
  assert.ok(errors.name);
  assert.ok(errors.examDate);
  assert.ok(errors.createdAt);
});

test('validates subjects, chapters and topics', () => {
  assert.equal(validateSubject(makeSubject()).ok, true);
  assert.ok(errorsOf(validateSubject(makeSubject({ color: 'green' }))).color);
  assert.ok(errorsOf(validateSubject(makeSubject({ examId: '' }))).examId);

  assert.equal(validateChapter(makeChapter()).ok, true);
  assert.ok(errorsOf(validateChapter(makeChapter({ position: -1 }))).position);

  assert.equal(validateTopic(makeTopic()).ok, true);
  assert.ok(errorsOf(validateTopic(makeTopic({ status: 'unknown' as never }))).status);
  assert.ok(errorsOf(validateTopic(makeTopic({ difficulty: 9 }))).difficulty);
});

test('enforces completed-task timestamp rules', () => {
  assert.equal(validateStudyTask(makeTask()).ok, true);

  const completed = validateStudyTask(
    makeTask({
      status: 'completed',
      completedAt: '2026-01-02T10:30:00.000Z'
    })
  );
  assert.equal(completed.ok, true);
  assert.ok(errorsOf(validateStudyTask(makeTask({ status: 'completed' }))).completedAt);
  assert.ok(
    errorsOf(
      validateStudyTask({
        ...makeTask(),
        status: 'pending',
        completedAt: '2026-01-02T10:30:00.000Z'
      })
    ).completedAt
  );
});

test('validates sessions and review events chronologically', () => {
  assert.equal(validateStudySession(makeSession()).ok, true);
  assert.ok(
    errorsOf(
      validateStudySession(
        makeSession({
          startedAt: '2026-01-01T10:00:00.000Z',
          endedAt: '2026-01-01T09:00:00.000Z'
        })
      )
    ).endedAt
  );
  assert.ok(errorsOf(validateStudySession(makeSession({ durationMinutes: -5 }))).durationMinutes);

  assert.equal(validateReviewEvent(makeReviewEvent()).ok, true);
  assert.ok(
    errorsOf(
      validateReviewEvent(
        makeReviewEvent({
          reviewedAt: '2026-01-05T09:00:00.000Z',
          nextRevisionAt: '2026-01-01T09:00:00.000Z'
        })
      )
    ).nextRevisionAt
  );
  assert.ok(errorsOf(validateReviewEvent(makeReviewEvent({ intervalDays: 0 }))).intervalDays);
});

test('validates flashcards and practice attempts', () => {
  assert.equal(validateFlashcard(makeFlashcard()).ok, true);
  assert.ok(errorsOf(validateFlashcard(makeFlashcard({ back: '' }))).back);
  assert.ok(errorsOf(validateFlashcard(makeFlashcard({ reviewStage: -1 }))).reviewStage);

  assert.equal(validatePracticeAttempt(makeAttempt()).ok, true);
  assert.ok(errorsOf(validatePracticeAttempt(makeAttempt({ answer: '' }))).answer);
});

test('enforces per-question-type answer rules', () => {
  assert.equal(validatePracticeQuestion(makeQuestion()).ok, true);

  assert.ok(
    errorsOf(validatePracticeQuestion(makeQuestion({ correctAnswer: 'Chloroplast' })))
      .correctAnswer
  );
  assert.ok(
    errorsOf(
      validatePracticeQuestion(
        makeQuestion({ options: ['Same', 'Same'], correctAnswer: 'Same' })
      )
    ).options
  );
  assert.ok(
    errorsOf(
      validatePracticeQuestion({
        ...makeQuestion(),
        options: undefined
      })
    ).options
  );

  const trueFalse = validatePracticeQuestion(
    makeQuestion({ type: 'true_false', options: undefined, correctAnswer: 'true' })
  );
  assert.equal(trueFalse.ok, true);
  assert.ok(
    errorsOf(
      validatePracticeQuestion(
        makeQuestion({ type: 'true_false', options: undefined, correctAnswer: 'yes' })
      )
    ).correctAnswer
  );
  const shortAnswerWithOptions = validatePracticeQuestion(
    makeQuestion({ type: 'short_answer', options: ['one', 'two'], correctAnswer: 'one' })
  );
  assert.equal(shortAnswerWithOptions.ok, false);
  if (shortAnswerWithOptions.ok) return;
  assert.ok(shortAnswerWithOptions.errors.options);
});

test('validates settings singleton and strictly increasing intervals', () => {
  const valid = validateUserSettings(makeSettings());
  assert.equal(valid.ok, true);
  if (valid.ok) assert.deepEqual(valid.value.revisionIntervalsDays, [1, 3, 7, 14]);

  assert.ok(errorsOf(validateUserSettings(makeSettings({ id: 'someone-else' }))).id);
  assert.ok(
    errorsOf(validateUserSettings(makeSettings({ theme: 'neon' as unknown as 'dark' }))).theme
  );
  assert.ok(
    errorsOf(validateUserSettings(makeSettings({ revisionIntervalsDays: [3, 1] })))
      .revisionIntervalsDays
  );
  assert.ok(
    errorsOf(validateUserSettings(makeSettings({ revisionIntervalsDays: [] })))
      .revisionIntervalsDays
  );
  assert.ok(
    errorsOf(validateUserSettings(makeSettings({ dailyGoalMinutes: 0 }))).dailyGoalMinutes
  );
  assert.ok(errorsOf(validateUserSettings({ ...makeSettings(), revisionIntervalsDays: null }))
    .revisionIntervalsDays);
});
