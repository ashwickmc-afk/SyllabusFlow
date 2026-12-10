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
} from '../types/models';
import { DB_VERSION } from '../types/constants';

/** The 11 domain stores plus one internal/meta store. */
export const ENTITY_STORES = [
  'exams',
  'subjects',
  'chapters',
  'topics',
  'studyTasks',
  'studySessions',
  'flashcards',
  'practiceQuestions',
  'practiceAttempts',
  'reviewEvents',
  'settings'
] as const;

export type EntityStoreName = (typeof ENTITY_STORES)[number];

export const STORE_NAMES = [...ENTITY_STORES, 'meta'] as const;
export type StoreName = (typeof STORE_NAMES)[number];

export interface EntityTypeMap {
  exams: Exam;
  subjects: Subject;
  chapters: Chapter;
  topics: Topic;
  studyTasks: StudyTask;
  studySessions: StudySession;
  flashcards: Flashcard;
  practiceQuestions: PracticeQuestion;
  practiceAttempts: PracticeAttempt;
  reviewEvents: ReviewEvent;
  settings: UserSettings;
}

export interface MetaRecord {
  key: string;
  value: unknown;
  updatedAt: string;
}

export interface StoreRecordMap extends EntityTypeMap {
  meta: MetaRecord;
}

export const STORE_LABELS: Record<EntityStoreName, string> = {
  exams: 'Exams',
  subjects: 'Subjects',
  chapters: 'Chapters',
  topics: 'Topics',
  studyTasks: 'Study tasks',
  studySessions: 'Study sessions',
  flashcards: 'Flashcards',
  practiceQuestions: 'Practice questions',
  practiceAttempts: 'Practice attempts',
  reviewEvents: 'Review events',
  settings: 'Settings'
};

export interface IndexDefinition {
  name: string;
  keyPath: string | string[];
  unique?: boolean;
}

export interface StoreDefinition {
  name: StoreName;
  keyPath: string;
  indexes: IndexDefinition[];
}

/** Version 1 schema. Future migrations must add new stores/indexes rather than
 * mutating this definition retroactively. */
export const STORE_DEFINITIONS: StoreDefinition[] = [
  {
    name: 'exams',
    keyPath: 'id',
    indexes: [
      { name: 'updatedAt', keyPath: 'updatedAt' },
      { name: 'examDate', keyPath: 'examDate' }
    ]
  },
  {
    name: 'subjects',
    keyPath: 'id',
    indexes: [
      { name: 'examId', keyPath: 'examId' },
      { name: 'updatedAt', keyPath: 'updatedAt' },
      { name: 'name', keyPath: 'name' }
    ]
  },
  {
    name: 'chapters',
    keyPath: 'id',
    indexes: [
      { name: 'subjectId', keyPath: 'subjectId' },
      { name: 'updatedAt', keyPath: 'updatedAt' }
    ]
  },
  {
    name: 'topics',
    keyPath: 'id',
    indexes: [
      { name: 'chapterId', keyPath: 'chapterId' },
      { name: 'subjectId', keyPath: 'subjectId' },
      { name: 'status', keyPath: 'status' },
      { name: 'nextRevisionAt', keyPath: 'nextRevisionAt' },
      { name: 'updatedAt', keyPath: 'updatedAt' }
    ]
  },
  {
    name: 'studyTasks',
    keyPath: 'id',
    indexes: [
      { name: 'dueDate', keyPath: 'dueDate' },
      { name: 'status', keyPath: 'status' },
      { name: 'subjectId', keyPath: 'subjectId' },
      { name: 'topicId', keyPath: 'topicId' },
      { name: 'updatedAt', keyPath: 'updatedAt' }
    ]
  },
  {
    name: 'studySessions',
    keyPath: 'id',
    indexes: [
      { name: 'startedAt', keyPath: 'startedAt' },
      { name: 'subjectId', keyPath: 'subjectId' },
      { name: 'topicId', keyPath: 'topicId' },
      { name: 'updatedAt', keyPath: 'updatedAt' }
    ]
  },
  {
    name: 'flashcards',
    keyPath: 'id',
    indexes: [
      { name: 'chapterId', keyPath: 'chapterId' },
      { name: 'subjectId', keyPath: 'subjectId' },
      { name: 'nextRevisionAt', keyPath: 'nextRevisionAt' },
      { name: 'updatedAt', keyPath: 'updatedAt' }
    ]
  },
  {
    name: 'practiceQuestions',
    keyPath: 'id',
    indexes: [
      { name: 'chapterId', keyPath: 'chapterId' },
      { name: 'subjectId', keyPath: 'subjectId' },
      { name: 'type', keyPath: 'type' },
      { name: 'updatedAt', keyPath: 'updatedAt' }
    ]
  },
  {
    name: 'practiceAttempts',
    keyPath: 'id',
    indexes: [
      { name: 'questionId', keyPath: 'questionId' },
      { name: 'attemptedAt', keyPath: 'attemptedAt' },
      { name: 'updatedAt', keyPath: 'updatedAt' }
    ]
  },
  {
    name: 'reviewEvents',
    keyPath: 'id',
    indexes: [
      { name: 'entity', keyPath: ['entityType', 'entityId'] },
      { name: 'reviewedAt', keyPath: 'reviewedAt' },
      { name: 'updatedAt', keyPath: 'updatedAt' }
    ]
  },
  {
    name: 'settings',
    keyPath: 'id',
    indexes: [{ name: 'updatedAt', keyPath: 'updatedAt' }]
  },
  {
    name: 'meta',
    keyPath: 'key',
    indexes: [{ name: 'updatedAt', keyPath: 'updatedAt' }]
  }
];

export interface Migration {
  version: number;
  description: string;
  /** Called inside the versionchange transaction. */
  upgrade: (db: IDBDatabase, transaction: IDBTransaction) => void;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    description: 'Initial schema: 11 entity stores, meta store, and query indexes',
    upgrade(db) {
      for (const definition of STORE_DEFINITIONS) {
        const store = db.createObjectStore(definition.name, { keyPath: definition.keyPath });
        for (const index of definition.indexes) {
          store.createIndex(index.name, index.keyPath, { unique: index.unique ?? false });
        }
      }
    }
  }
];

const highestMigration = MIGRATIONS.reduce((max, migration) => Math.max(max, migration.version), 0);
if (highestMigration !== DB_VERSION) {
  throw new Error(
    `Database version mismatch: constants say ${DB_VERSION}, migrations reach ${highestMigration}`
  );
}

/**
 * Applies every migration newer than the database's previous version in order.
 * Future versions append to MIGRATIONS; never edit a shipped migration.
 */
export function runMigrations(
  db: IDBDatabase,
  transaction: IDBTransaction,
  oldVersion: number
): void {
  const pending = [...MIGRATIONS]
    .filter((migration) => migration.version > oldVersion)
    .sort((a, b) => a.version - b.version);

  for (const migration of pending) {
    migration.upgrade(db, transaction);
  }
}
