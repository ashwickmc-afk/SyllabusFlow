import type {
  Chapter,
  Exam,
  Flashcard,
  PracticeAttempt,
  PracticeQuestion,
  ReviewEvent,
  StudySession,
  StudyTask,
  Subject,
  Topic,
  UserSettings
} from '../src/types/models';
import { deleteSyllabusDatabase } from '../src/data/db';
import { createRepositories, type Repositories } from '../src/data/repositories';
import { Storage } from '../src/data/storage';
import type { BackupEntities } from '../src/data/backup';

export const CREATED_AT = '2026-01-01T09:00:00.000Z';
export const UPDATED_AT = '2026-01-02T10:30:00.000Z';
export const NEXT_REVISION_AT = '2026-01-05T09:00:00.000Z';

export function makeExam(overrides: Partial<Exam> = {}): Exam {
  return {
    id: 'exam-1',
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    name: 'Semester exam',
    ...overrides
  };
}

export function makeSubject(overrides: Partial<Subject> = {}): Subject {
  return {
    id: 'subject-1',
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    examId: 'exam-1',
    name: 'Biology',
    ...overrides
  };
}

export function makeChapter(overrides: Partial<Chapter> = {}): Chapter {
  return {
    id: 'chapter-1',
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    subjectId: 'subject-1',
    name: 'Cell structure',
    position: 0,
    ...overrides
  };
}

export function makeTopic(overrides: Partial<Topic> = {}): Topic {
  return {
    id: 'topic-1',
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    chapterId: 'chapter-1',
    subjectId: 'subject-1',
    name: 'Mitochondria',
    status: 'learning',
    reviewStage: 0,
    nextRevisionAt: NEXT_REVISION_AT,
    ...overrides
  };
}

export function makeTask(overrides: Partial<StudyTask> = {}): StudyTask {
  return {
    id: 'task-1',
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    title: 'Read chapter one',
    type: 'study',
    status: 'pending',
    dueDate: '2026-01-10',
    subjectId: 'subject-1',
    topicId: 'topic-1',
    estimatedMinutes: 45,
    ...overrides
  };
}

export function makeSession(overrides: Partial<StudySession> = {}): StudySession {
  return {
    id: 'session-1',
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    type: 'study',
    startedAt: CREATED_AT,
    endedAt: '2026-01-01T10:00:00.000Z',
    durationMinutes: 60,
    subjectId: 'subject-1',
    topicId: 'topic-1',
    ...overrides
  };
}

export function makeFlashcard(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: 'flashcard-1',
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    chapterId: 'chapter-1',
    subjectId: 'subject-1',
    front: 'What is the powerhouse of the cell?',
    back: 'The mitochondrion.',
    reviewStage: 0,
    nextRevisionAt: NEXT_REVISION_AT,
    ...overrides
  };
}

export function makeQuestion(overrides: Partial<PracticeQuestion> = {}): PracticeQuestion {
  return {
    id: 'question-1',
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    chapterId: 'chapter-1',
    subjectId: 'subject-1',
    type: 'multiple_choice',
    prompt: 'Which organelle produces ATP?',
    options: ['Mitochondrion', 'Nucleus'],
    correctAnswer: 'Mitochondrion',
    ...overrides
  };
}

export function makeAttempt(overrides: Partial<PracticeAttempt> = {}): PracticeAttempt {
  return {
    id: 'attempt-1',
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    questionId: 'question-1',
    answer: 'Mitochondrion',
    isCorrect: true,
    attemptedAt: CREATED_AT,
    ...overrides
  };
}

export function makeReviewEvent(overrides: Partial<ReviewEvent> = {}): ReviewEvent {
  return {
    id: 'review-1',
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    entityType: 'topic',
    entityId: 'topic-1',
    rating: 'okay',
    reviewedAt: CREATED_AT,
    previousStage: 0,
    nextStage: 1,
    intervalDays: 1,
    nextRevisionAt: NEXT_REVISION_AT,
    ...overrides
  };
}

export function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    id: 'user',
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    theme: 'dark',
    revisionIntervalsDays: [1, 3, 7, 14],
    dailyGoalMinutes: 60,
    ...overrides
  };
}

export interface TestDatabase {
  storage: Storage;
  repositories: Repositories;
  close: () => Promise<void>;
}

let databaseSequence = 0;

export async function openTestDatabase(): Promise<TestDatabase> {
  databaseSequence += 1;
  const name = `syllabusflow-test-${process.pid}-${Date.now()}-${databaseSequence}`;
  const storage = await Storage.open({ name });
  return {
    storage,
    repositories: createRepositories(storage),
    async close() {
      storage.close();
      await deleteSyllabusDatabase(name);
    }
  };
}

/** Seeds a complete, reference-valid graph used by storage and backup tests. */
export async function seedAcademicGraph(repositories: Repositories): Promise<void> {
  await repositories.exams.create(makeExam());
  await repositories.subjects.create(makeSubject());
  await repositories.chapters.create(makeChapter());
  await repositories.topics.create(makeTopic());
}

export function emptyBackupEntities(): BackupEntities {
  return {
    exams: [],
    subjects: [],
    chapters: [],
    topics: [],
    studyTasks: [],
    studySessions: [],
    flashcards: [],
    practiceQuestions: [],
    practiceAttempts: [],
    reviewEvents: [],
    settings: []
  };
}

/** One valid record per entity store, with a complete reference graph. */
export function fullBackupEntities(): BackupEntities {
  return {
    exams: [makeExam()],
    subjects: [makeSubject()],
    chapters: [makeChapter()],
    topics: [makeTopic()],
    studyTasks: [makeTask()],
    studySessions: [makeSession()],
    flashcards: [makeFlashcard()],
    practiceQuestions: [makeQuestion()],
    practiceAttempts: [makeAttempt()],
    reviewEvents: [makeReviewEvent()],
    settings: [makeSettings()]
  };
}

/** Seeds every entity store through the validating repositories. */
export async function seedFullDatabase(repositories: Repositories): Promise<void> {
  await repositories.exams.create(makeExam());
  await repositories.subjects.create(makeSubject());
  await repositories.chapters.create(makeChapter());
  await repositories.topics.create(makeTopic());
  await repositories.studyTasks.create(makeTask());
  await repositories.studySessions.create(makeSession());
  await repositories.flashcards.create(makeFlashcard());
  await repositories.practiceQuestions.create(makeQuestion());
  await repositories.practiceAttempts.create(makeAttempt());
  await repositories.reviewEvents.create(makeReviewEvent());
  await repositories.settings.create({
    theme: 'dark',
    revisionIntervalsDays: [1, 3, 7, 14],
    dailyGoalMinutes: 60
  });
}
