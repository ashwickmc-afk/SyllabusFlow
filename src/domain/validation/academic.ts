import type { Chapter, Exam, Subject, Topic } from '../../types/models';
import { TOPIC_STATUSES } from '../../types/constants';
import {
  FieldCollector,
  isPlainObject,
  optionalBoolean,
  optionalInteger,
  optionalIsoTimestamp,
  optionalLocalDate,
  optionalString,
  readBaseRecord,
  requiredEnum,
  requiredInteger,
  requiredString,
  type Validator
} from './common';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const validateExam: Validator<Exam> = (value) => {
  const collector = new FieldCollector();
  if (!isPlainObject(value)) {
    collector.add('_root', 'must be an object');
    return collector.fail();
  }

  const base = readBaseRecord(value, collector);
  const name = requiredString(value, 'name', collector, { max: 120 });
  const description = optionalString(value, 'description', collector, { max: 2_000 });
  const examDate = optionalLocalDate(value, 'examDate', collector);
  const isArchived = optionalBoolean(value, 'isArchived', collector);

  if (!base || name === undefined || collector.hasErrors) return collector.fail();
  return collector.ok({
    ...base,
    name,
    ...(description !== undefined ? { description } : {}),
    ...(examDate !== undefined ? { examDate } : {}),
    ...(isArchived !== undefined ? { isArchived } : {})
  });
};

export const validateSubject: Validator<Subject> = (value) => {
  const collector = new FieldCollector();
  if (!isPlainObject(value)) {
    collector.add('_root', 'must be an object');
    return collector.fail();
  }

  const base = readBaseRecord(value, collector);
  const examId = requiredString(value, 'examId', collector, { max: 200 });
  if (examId !== undefined && examId.trim().length === 0) {
    collector.add('examId', 'must reference an exam');
  }
  const name = requiredString(value, 'name', collector, { max: 120 });
  const description = optionalString(value, 'description', collector, { max: 2_000 });
  const color = optionalString(value, 'color', collector, { max: 7 });
  if (color !== undefined && !HEX_COLOR.test(color)) {
    collector.add('color', 'must be a six-digit hex colour such as #1d5b47');
  }
  const targetMinutesPerWeek = optionalInteger(
    value,
    'targetMinutesPerWeek',
    collector,
    0,
    10_080
  );

  if (!base || examId === undefined || name === undefined || collector.hasErrors) {
    return collector.fail();
  }
  return collector.ok({
    ...base,
    examId,
    name,
    ...(description !== undefined ? { description } : {}),
    ...(color !== undefined ? { color } : {}),
    ...(targetMinutesPerWeek !== undefined ? { targetMinutesPerWeek } : {})
  });
};

export const validateChapter: Validator<Chapter> = (value) => {
  const collector = new FieldCollector();
  if (!isPlainObject(value)) {
    collector.add('_root', 'must be an object');
    return collector.fail();
  }

  const base = readBaseRecord(value, collector);
  const subjectId = requiredString(value, 'subjectId', collector, { max: 200 });
  const name = requiredString(value, 'name', collector, { max: 160 });
  const description = optionalString(value, 'description', collector, { max: 2_000 });
  const position = requiredInteger(value, 'position', collector, 0, 100_000);

  if (!base || subjectId === undefined || name === undefined || position === undefined) {
    return collector.fail();
  }
  if (collector.hasErrors) return collector.fail();
  return collector.ok({
    ...base,
    subjectId,
    name,
    position,
    ...(description !== undefined ? { description } : {})
  });
};

export const validateTopic: Validator<Topic> = (value) => {
  const collector = new FieldCollector();
  if (!isPlainObject(value)) {
    collector.add('_root', 'must be an object');
    return collector.fail();
  }

  const base = readBaseRecord(value, collector);
  const chapterId = requiredString(value, 'chapterId', collector, { max: 200 });
  const subjectId = requiredString(value, 'subjectId', collector, { max: 200 });
  const name = requiredString(value, 'name', collector, { max: 200 });
  const status = requiredEnum(value, 'status', TOPIC_STATUSES, collector);
  const reviewStage = requiredInteger(value, 'reviewStage', collector, 0, 10_000);
  const nextRevisionAt = optionalIsoTimestamp(value, 'nextRevisionAt', collector);
  const lastReviewedAt = optionalIsoTimestamp(value, 'lastReviewedAt', collector);
  const difficulty = optionalInteger(value, 'difficulty', collector, 1, 5);
  const notes = optionalString(value, 'notes', collector, { max: 10_000 });

  if (
    !base ||
    chapterId === undefined ||
    subjectId === undefined ||
    name === undefined ||
    status === undefined ||
    reviewStage === undefined ||
    collector.hasErrors
  ) {
    return collector.fail();
  }
  return collector.ok({
    ...base,
    chapterId,
    subjectId,
    name,
    status,
    reviewStage,
    ...(nextRevisionAt !== undefined ? { nextRevisionAt } : {}),
    ...(lastReviewedAt !== undefined ? { lastReviewedAt } : {}),
    ...(difficulty !== undefined ? { difficulty } : {}),
    ...(notes !== undefined ? { notes } : {})
  });
};
