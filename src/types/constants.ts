/** App-wide constants including enums. Enums are const arrays so they are also
 * usable for runtime validation and UI option lists. */

export const APP_NAME = 'SyllabusFlow';
export const APP_VERSION = '0.1.0';

export const THEME_MODES = ['system', 'light', 'dark'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const TOPIC_STATUSES = ['not_started', 'learning', 'needs_revision', 'completed'] as const;
export type TopicStatus = (typeof TOPIC_STATUSES)[number];

export const QUESTION_TYPES = [
  'multiple_choice',
  'true_false',
  'short_answer',
  'long_answer'
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const REVIEW_RATINGS = ['difficult', 'okay', 'easy'] as const;
export type ReviewRating = (typeof REVIEW_RATINGS)[number];

export const REVIEW_ENTITY_TYPES = ['topic', 'flashcard'] as const;
export type ReviewEntityType = (typeof REVIEW_ENTITY_TYPES)[number];

export const TASK_TYPES = ['study', 'revision', 'practice', 'other'] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_STATUSES = ['pending', 'in_progress', 'completed'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const SESSION_TYPES = ['study', 'revision', 'practice'] as const;
export type SessionType = (typeof SESSION_TYPES)[number];

export const DEFAULT_REVISION_INTERVALS: readonly number[] = [1, 3, 7, 14];
export const DEFAULT_DAILY_GOAL_MINUTES = 60;
export const SETTINGS_ID = 'user';

export const BACKUP_FORMAT = 'syllabusflow-backup';
export const BACKUP_FORMAT_VERSION = 1;
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
export const MAX_IMPORT_RECORDS = 50_000;
export const MAX_REPORTED_ISSUES = 100;

export const DB_NAME = 'syllabusflow';
export const DB_VERSION = 1;

export const TOPIC_STATUS_LABELS: Record<TopicStatus, string> = {
  not_started: 'Not started',
  learning: 'Learning',
  needs_revision: 'Needs revision',
  completed: 'Completed'
};

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  study: 'Study',
  revision: 'Revision',
  practice: 'Practice',
  other: 'Other'
};

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: 'Multiple choice',
  true_false: 'True / false',
  short_answer: 'Short answer',
  long_answer: 'Long answer'
};
