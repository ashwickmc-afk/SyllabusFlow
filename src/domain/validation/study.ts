import type { ReviewEvent, StudySession, StudyTask } from '../../types/models';
import {
  REVIEW_ENTITY_TYPES,
  REVIEW_RATINGS,
  SESSION_TYPES,
  TASK_STATUSES,
  TASK_TYPES
} from '../../types/constants';
import {
  FieldCollector,
  isPlainObject,
  optionalInteger,
  optionalIsoTimestamp,
  optionalString,
  readBaseRecord,
  requiredEnum,
  requiredInteger,
  requiredIsoTimestamp,
  requiredLocalDate,
  requiredString,
  type Validator
} from './common';

export const validateStudyTask: Validator<StudyTask> = (value) => {
  const collector = new FieldCollector();
  if (!isPlainObject(value)) {
    collector.add('_root', 'must be an object');
    return collector.fail();
  }

  const base = readBaseRecord(value, collector);
  const title = requiredString(value, 'title', collector, { max: 200 });
  const description = optionalString(value, 'description', collector, { max: 2_000 });
  const type = requiredEnum(value, 'type', TASK_TYPES, collector);
  const status = requiredEnum(value, 'status', TASK_STATUSES, collector);
  const dueDate = requiredLocalDate(value, 'dueDate', collector);
  const subjectId = optionalString(value, 'subjectId', collector, { max: 200 });
  const topicId = optionalString(value, 'topicId', collector, { max: 200 });
  const estimatedMinutes = optionalInteger(value, 'estimatedMinutes', collector, 1, 1_440);
  const completedAt = optionalIsoTimestamp(value, 'completedAt', collector);

  if (status === 'completed' && value.completedAt === undefined) {
    collector.add('completedAt', 'is required when status is completed');
  }
  if (status !== undefined && status !== 'completed' && value.completedAt !== undefined) {
    collector.add('completedAt', 'must be omitted unless status is completed');
  }

  if (
    !base ||
    title === undefined ||
    type === undefined ||
    status === undefined ||
    dueDate === undefined ||
    collector.hasErrors
  ) {
    return collector.fail();
  }
  return collector.ok({
    ...base,
    title,
    type,
    status,
    dueDate,
    ...(description !== undefined ? { description } : {}),
    ...(subjectId !== undefined ? { subjectId } : {}),
    ...(topicId !== undefined ? { topicId } : {}),
    ...(estimatedMinutes !== undefined ? { estimatedMinutes } : {}),
    ...(completedAt !== undefined ? { completedAt } : {})
  });
};

export const validateStudySession: Validator<StudySession> = (value) => {
  const collector = new FieldCollector();
  if (!isPlainObject(value)) {
    collector.add('_root', 'must be an object');
    return collector.fail();
  }

  const base = readBaseRecord(value, collector);
  const type = requiredEnum(value, 'type', SESSION_TYPES, collector);
  const startedAt = requiredIsoTimestamp(value, 'startedAt', collector);
  const endedAt = requiredIsoTimestamp(value, 'endedAt', collector);
  const durationMinutes = requiredInteger(value, 'durationMinutes', collector, 0, 1_440);
  const subjectId = optionalString(value, 'subjectId', collector, { max: 200 });
  const topicId = optionalString(value, 'topicId', collector, { max: 200 });
  const notes = optionalString(value, 'notes', collector, { max: 5_000 });

  if (startedAt !== undefined && endedAt !== undefined && endedAt < startedAt) {
    collector.add('endedAt', 'must be the same as or later than startedAt');
  }

  if (
    !base ||
    type === undefined ||
    startedAt === undefined ||
    endedAt === undefined ||
    durationMinutes === undefined ||
    collector.hasErrors
  ) {
    return collector.fail();
  }
  return collector.ok({
    ...base,
    type,
    startedAt,
    endedAt,
    durationMinutes,
    ...(subjectId !== undefined ? { subjectId } : {}),
    ...(topicId !== undefined ? { topicId } : {}),
    ...(notes !== undefined ? { notes } : {})
  });
};

export const validateReviewEvent: Validator<ReviewEvent> = (value) => {
  const collector = new FieldCollector();
  if (!isPlainObject(value)) {
    collector.add('_root', 'must be an object');
    return collector.fail();
  }

  const base = readBaseRecord(value, collector);
  const entityType = requiredEnum(value, 'entityType', REVIEW_ENTITY_TYPES, collector);
  const entityId = requiredString(value, 'entityId', collector, { max: 200 });
  const rating = requiredEnum(value, 'rating', REVIEW_RATINGS, collector);
  const reviewedAt = requiredIsoTimestamp(value, 'reviewedAt', collector);
  const previousStage = requiredInteger(value, 'previousStage', collector, 0, 10_000);
  const nextStage = requiredInteger(value, 'nextStage', collector, 0, 10_000);
  const intervalDays = requiredInteger(value, 'intervalDays', collector, 1, 3_650);
  const previousNextRevisionAt = optionalIsoTimestamp(
    value,
    'previousNextRevisionAt',
    collector
  );
  const nextRevisionAt = requiredIsoTimestamp(value, 'nextRevisionAt', collector);

  if (reviewedAt !== undefined && nextRevisionAt !== undefined && nextRevisionAt < reviewedAt) {
    collector.add('nextRevisionAt', 'must not be earlier than reviewedAt');
  }

  if (
    !base ||
    entityType === undefined ||
    entityId === undefined ||
    rating === undefined ||
    reviewedAt === undefined ||
    previousStage === undefined ||
    nextStage === undefined ||
    intervalDays === undefined ||
    nextRevisionAt === undefined ||
    collector.hasErrors
  ) {
    return collector.fail();
  }
  return collector.ok({
    ...base,
    entityType,
    entityId,
    rating,
    reviewedAt,
    previousStage,
    nextStage,
    intervalDays,
    ...(previousNextRevisionAt !== undefined ? { previousNextRevisionAt } : {}),
    nextRevisionAt
  });
};
