import type {
  QuestionType,
  ReviewEntityType,
  ReviewRating,
  SessionType,
  TaskStatus,
  TaskType,
  ThemeMode,
  TopicStatus
} from './constants';

/** A local calendar date in the form YYYY-MM-DD. Never a UTC instant. */
export type LocalDate = string;
/** A UTC instant in the form produced by Date#toISOString(). */
export type IsoTimestamp = string;

export interface BaseRecord {
  id: string;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

export interface Exam extends BaseRecord {
  name: string;
  description?: string;
  examDate?: LocalDate;
  isArchived?: boolean;
}

export interface Subject extends BaseRecord {
  examId: string;
  name: string;
  description?: string;
  color?: string;
  targetMinutesPerWeek?: number;
}

export interface Chapter extends BaseRecord {
  subjectId: string;
  name: string;
  description?: string;
  /** Zero-based ordering within the subject. */
  position: number;
}

export interface Topic extends BaseRecord {
  chapterId: string;
  /** Denormalised for fast subject-level queries; must match the chapter's subject. */
  subjectId: string;
  name: string;
  status: TopicStatus;
  /** Number of completed revisions; starts at 0. */
  reviewStage: number;
  /** When revision is next due. Absent until the topic is first reviewed. */
  nextRevisionAt?: IsoTimestamp;
  lastReviewedAt?: IsoTimestamp;
  /** Self-reported confidence, 1 (low) to 5 (high). */
  difficulty?: number;
  notes?: string;
}

export interface StudyTask extends BaseRecord {
  title: string;
  description?: string;
  type: TaskType;
  status: TaskStatus;
  dueDate: LocalDate;
  subjectId?: string;
  topicId?: string;
  estimatedMinutes?: number;
  completedAt?: IsoTimestamp;
}

export interface StudySession extends BaseRecord {
  type: SessionType;
  startedAt: IsoTimestamp;
  endedAt: IsoTimestamp;
  durationMinutes: number;
  subjectId?: string;
  topicId?: string;
  notes?: string;
}

export interface Flashcard extends BaseRecord {
  chapterId: string;
  subjectId: string;
  front: string;
  back: string;
  reviewStage: number;
  nextRevisionAt: IsoTimestamp;
  lastReviewedAt?: IsoTimestamp;
  isSuspended?: boolean;
}

export interface PracticeQuestion extends BaseRecord {
  chapterId: string;
  subjectId: string;
  type: QuestionType;
  prompt: string;
  options?: string[];
  correctAnswer: string;
  explanation?: string;
}

export interface PracticeAttempt extends BaseRecord {
  questionId: string;
  answer: string;
  isCorrect: boolean;
  attemptedAt: IsoTimestamp;
}

export interface ReviewEvent extends BaseRecord {
  entityType: ReviewEntityType;
  entityId: string;
  rating: ReviewRating;
  reviewedAt: IsoTimestamp;
  previousStage: number;
  nextStage: number;
  intervalDays: number;
  previousNextRevisionAt?: IsoTimestamp;
  nextRevisionAt: IsoTimestamp;
}

export interface UserSettings extends BaseRecord {
  /** Singleton record, always SETTINGS_ID. */
  theme: ThemeMode;
  revisionIntervalsDays: number[];
  dailyGoalMinutes: number;
  displayName?: string;
  onboardingDismissed?: boolean;
}
