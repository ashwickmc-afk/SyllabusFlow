import type {
  Flashcard,
  PracticeAttempt,
  PracticeQuestion,
  UserSettings
} from '../../types/models';
import {
  QUESTION_TYPES,
  SETTINGS_ID,
  THEME_MODES
} from '../../types/constants';
import {
  FieldCollector,
  hasDuplicateValues,
  isPlainObject,
  optionalBoolean,
  optionalIsoTimestamp,
  optionalString,
  optionalStringArray,
  readBaseRecord,
  requiredBoolean,
  requiredEnum,
  requiredInteger,
  requiredIsoTimestamp,
  requiredString,
  type Validator
} from './common';

export const validateFlashcard: Validator<Flashcard> = (value) => {
  const collector = new FieldCollector();
  if (!isPlainObject(value)) {
    collector.add('_root', 'must be an object');
    return collector.fail();
  }

  const base = readBaseRecord(value, collector);
  const chapterId = requiredString(value, 'chapterId', collector, { max: 200 });
  const subjectId = requiredString(value, 'subjectId', collector, { max: 200 });
  const front = requiredString(value, 'front', collector, { max: 1_000 });
  const back = requiredString(value, 'back', collector, { max: 4_000 });
  const reviewStage = requiredInteger(value, 'reviewStage', collector, 0, 10_000);
  const nextRevisionAt = requiredIsoTimestamp(value, 'nextRevisionAt', collector);
  const lastReviewedAt = optionalIsoTimestamp(value, 'lastReviewedAt', collector);
  const isSuspended = optionalBoolean(value, 'isSuspended', collector);

  if (
    !base ||
    chapterId === undefined ||
    subjectId === undefined ||
    front === undefined ||
    back === undefined ||
    reviewStage === undefined ||
    nextRevisionAt === undefined ||
    collector.hasErrors
  ) {
    return collector.fail();
  }
  return collector.ok({
    ...base,
    chapterId,
    subjectId,
    front,
    back,
    reviewStage,
    nextRevisionAt,
    ...(lastReviewedAt !== undefined ? { lastReviewedAt } : {}),
    ...(isSuspended !== undefined ? { isSuspended } : {})
  });
};

export const validatePracticeQuestion: Validator<PracticeQuestion> = (value) => {
  const collector = new FieldCollector();
  if (!isPlainObject(value)) {
    collector.add('_root', 'must be an object');
    return collector.fail();
  }

  const base = readBaseRecord(value, collector);
  const chapterId = requiredString(value, 'chapterId', collector, { max: 200 });
  const subjectId = requiredString(value, 'subjectId', collector, { max: 200 });
  const type = requiredEnum(value, 'type', QUESTION_TYPES, collector);
  const prompt = requiredString(value, 'prompt', collector, { max: 5_000 });
  const options = optionalStringArray(value, 'options', collector, 2, 8);
  const correctAnswer = requiredString(value, 'correctAnswer', collector, { max: 2_000 });
  const explanation = optionalString(value, 'explanation', collector, { max: 5_000 });

  if (type === 'multiple_choice') {
    if (value.options === undefined) {
      collector.add('options', 'is required for multiple choice questions');
    } else if (options !== undefined) {
      if (hasDuplicateValues(options)) {
        collector.add('options', 'must not contain duplicate choices');
      }
      if (correctAnswer !== undefined && !options.includes(correctAnswer)) {
        collector.add('correctAnswer', 'must exactly match one of the options');
      }
    }
  } else if (value.options !== undefined) {
    collector.add('options', 'must be omitted unless the question type is multiple_choice');
  }

  if (
    type === 'true_false' &&
    correctAnswer !== undefined &&
    correctAnswer !== 'true' &&
    correctAnswer !== 'false'
  ) {
    collector.add('correctAnswer', 'must be "true" or "false" for true/false questions');
  }

  if (
    !base ||
    chapterId === undefined ||
    subjectId === undefined ||
    type === undefined ||
    prompt === undefined ||
    correctAnswer === undefined ||
    collector.hasErrors
  ) {
    return collector.fail();
  }
  return collector.ok({
    ...base,
    chapterId,
    subjectId,
    type,
    prompt,
    correctAnswer,
    ...(options !== undefined ? { options } : {}),
    ...(explanation !== undefined ? { explanation } : {})
  });
};

export const validatePracticeAttempt: Validator<PracticeAttempt> = (value) => {
  const collector = new FieldCollector();
  if (!isPlainObject(value)) {
    collector.add('_root', 'must be an object');
    return collector.fail();
  }

  const base = readBaseRecord(value, collector);
  const questionId = requiredString(value, 'questionId', collector, { max: 200 });
  const answer = requiredString(value, 'answer', collector, { max: 10_000 });
  const isCorrect = requiredBoolean(value, 'isCorrect', collector);
  const attemptedAt = requiredIsoTimestamp(value, 'attemptedAt', collector);

  if (
    !base ||
    questionId === undefined ||
    answer === undefined ||
    isCorrect === undefined ||
    attemptedAt === undefined ||
    collector.hasErrors
  ) {
    return collector.fail();
  }
  return collector.ok({ ...base, questionId, answer, isCorrect, attemptedAt });
};

export const validateUserSettings: Validator<UserSettings> = (value) => {
  const collector = new FieldCollector();
  if (!isPlainObject(value)) {
    collector.add('_root', 'must be an object');
    return collector.fail();
  }

  const base = readBaseRecord(value, collector);
  if (base && base.id !== SETTINGS_ID) {
    collector.add('id', `must be the singleton settings id "${SETTINGS_ID}"`);
  }
  const theme = requiredEnum(value, 'theme', THEME_MODES, collector);
  const dailyGoalMinutes = requiredInteger(value, 'dailyGoalMinutes', collector, 5, 1_440);
  const displayName = optionalString(value, 'displayName', collector, { max: 80 });
  const onboardingDismissed = optionalBoolean(value, 'onboardingDismissed', collector);

  let revisionIntervalsDays: number[] | undefined;
  if (!Array.isArray(value.revisionIntervalsDays)) {
    collector.add('revisionIntervalsDays', 'is required and must be an array of day intervals');
  } else {
    const intervals = value.revisionIntervalsDays;
    if (intervals.length === 0 || intervals.length > 12) {
      collector.add('revisionIntervalsDays', 'must contain between 1 and 12 intervals');
    }
    const numbers: number[] = [];
    intervals.forEach((interval, index) => {
      if (typeof interval !== 'number' || !Number.isInteger(interval) || interval < 1 || interval > 365) {
        collector.add(
          'revisionIntervalsDays',
          `interval ${index + 1} must be a whole number of days between 1 and 365`
        );
      } else {
        numbers.push(interval);
      }
    });
    if (numbers.length === intervals.length) {
      for (let index = 1; index < numbers.length; index += 1) {
        if ((numbers[index] ?? 0) <= (numbers[index - 1] ?? 0)) {
          collector.add('revisionIntervalsDays', 'must be strictly increasing');
          break;
        }
      }
    }
    revisionIntervalsDays = numbers;
  }

  if (
    !base ||
    theme === undefined ||
    dailyGoalMinutes === undefined ||
    revisionIntervalsDays === undefined ||
    collector.hasErrors
  ) {
    return collector.fail();
  }
  return collector.ok({
    ...base,
    theme,
    revisionIntervalsDays,
    dailyGoalMinutes,
    ...(displayName !== undefined ? { displayName } : {}),
    ...(onboardingDismissed !== undefined ? { onboardingDismissed } : {})
  });
};
