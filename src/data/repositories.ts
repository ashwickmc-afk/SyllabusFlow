import { ValidationError, type Validator } from '../domain/validation';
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
  validateUserSettings
} from '../domain/validation';
import { SETTINGS_ID } from '../types/constants';
import type {
  BaseRecord,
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
import { createId, nowIso } from '../domain/ids';
import { CascadeDeleter } from './cascades';
import { validateReferenceFields, transactionReferenceResolver } from './references';
import { ENTITY_STORES, type EntityStoreName } from './schema';
import type { Storage } from './storage';

export type CreateInput<T extends BaseRecord> = Omit<T, keyof BaseRecord> & { id?: string };
export type UpdateInput<T extends BaseRecord> = Partial<Omit<T, keyof BaseRecord>>;

export class RecordNotFoundError extends Error {
  constructor(entityLabel: string, id: string) {
    super(`${entityLabel} with id "${id}" was not found.`);
    this.name = 'RecordNotFoundError';
  }
}

interface EntityDefinition<T extends BaseRecord> {
  store: EntityStoreName;
  label: string;
  validate: Validator<T>;
  fixedId?: string;
}

/**
 * Generic typed repository. Every write:
 * 1. validates field shape with the hand-written validator,
 * 2. validates references inside the same transaction,
 * 3. commits all stores atomically.
 */
export class Repository<T extends BaseRecord> {
  private readonly storage: Storage;
  private readonly definition: EntityDefinition<T>;

  constructor(storage: Storage, definition: EntityDefinition<T>) {
    this.storage = storage;
    this.definition = definition;
  }

  async get(id: string): Promise<T | undefined> {
    return this.storage.transaction([this.definition.store], 'readonly', async (tx) => {
      return (await tx.store(this.definition.store).get(id)) as T | undefined;
    });
  }

  async getAll(): Promise<T[]> {
    return this.storage.transaction([this.definition.store], 'readonly', async (tx) => {
      return (await tx.store(this.definition.store).getAll()) as unknown as T[];
    });
  }

  async listBy(indexName: string, value: IDBValidKey | IDBKeyRange): Promise<T[]> {
    return this.storage.transaction([this.definition.store], 'readonly', async (tx) => {
      return (await tx
        .store(this.definition.store)
        .getAllByIndex(indexName, value)) as unknown as T[];
    });
  }

  async count(): Promise<number> {
    return this.storage.transaction([this.definition.store], 'readonly', async (tx) => {
      return tx.store(this.definition.store).count();
    });
  }

  async create(input: CreateInput<T>): Promise<T> {
    const timestamp = nowIso();
    const id = this.definition.fixedId ?? input.id ?? createId();
    const record = {
      ...input,
      id,
      createdAt: timestamp,
      updatedAt: timestamp
    } as T;

    this.assertValid(record);
    await this.writeRecord(record, 'add');
    return record;
  }

  /** Upsert with validation. Import uses its own bulk path, not this method. */
  async put(record: T): Promise<T> {
    this.assertValid(record);
    await this.writeRecord(record, 'put');
    return record;
  }

  async update(id: string, patch: UpdateInput<T>): Promise<T> {
    return this.storage.transaction(ENTITY_STORES, 'readwrite', async (tx) => {
      const existing = (await tx.store(this.definition.store).get(id)) as T | undefined;
      if (!existing) throw new RecordNotFoundError(this.definition.label, id);

      const next = {
        ...existing,
        ...patch,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: nowIso()
      } as T;
      this.assertValid(next);

      const referenceErrors = await validateReferenceFields(
        this.definition.store,
        next as unknown as Record<string, unknown>,
        transactionReferenceResolver(tx)
      );
      if (Object.keys(referenceErrors).length > 0) {
        throw new ValidationError(
          `Invalid ${this.definition.label}: broken references`,
          referenceErrors
        );
      }

      await tx.store(this.definition.store).put(next as never);
      return next;
    });
  }

  /** Deletes the record and cascades to children in the same transaction. */
  async remove(id: string): Promise<boolean> {
    return this.storage.transaction(ENTITY_STORES, 'readwrite', async (tx) => {
      const deleter = new CascadeDeleter(tx);
      return deleter.delete(this.definition.store, id);
    });
  }

  private assertValid(record: T): void {
    const result = this.definition.validate(record);
    if (!result.ok) {
      throw new ValidationError(`Invalid ${this.definition.label}`, result.errors);
    }
  }

  private async writeRecord(record: T, mode: 'add' | 'put'): Promise<void> {
    await this.storage.transaction(ENTITY_STORES, 'readwrite', async (tx) => {
      const referenceErrors = await validateReferenceFields(
        this.definition.store,
        record as unknown as Record<string, unknown>,
        transactionReferenceResolver(tx)
      );
      if (Object.keys(referenceErrors).length > 0) {
        throw new ValidationError(
          `Invalid ${this.definition.label}: broken references`,
          referenceErrors
        );
      }

      try {
        if (mode === 'add') {
          await tx.store(this.definition.store).add(record as never);
        } else {
          await tx.store(this.definition.store).put(record as never);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'ConstraintError') {
          throw new Error(`A ${this.definition.label} with this id already exists.`);
        }
        throw error;
      }
    });
  }
}

export interface Repositories {
  exams: Repository<Exam>;
  subjects: Repository<Subject>;
  chapters: Repository<Chapter>;
  topics: Repository<Topic>;
  studyTasks: Repository<StudyTask>;
  studySessions: Repository<StudySession>;
  flashcards: Repository<Flashcard>;
  practiceQuestions: Repository<PracticeQuestion>;
  practiceAttempts: Repository<PracticeAttempt>;
  reviewEvents: Repository<ReviewEvent>;
  settings: Repository<UserSettings>;
}

export function createRepositories(storage: Storage): Repositories {
  return {
    exams: new Repository<Exam>(storage, {
      store: 'exams',
      label: 'Exam',
      validate: validateExam
    }),
    subjects: new Repository<Subject>(storage, {
      store: 'subjects',
      label: 'Subject',
      validate: validateSubject
    }),
    chapters: new Repository<Chapter>(storage, {
      store: 'chapters',
      label: 'Chapter',
      validate: validateChapter
    }),
    topics: new Repository<Topic>(storage, {
      store: 'topics',
      label: 'Topic',
      validate: validateTopic
    }),
    studyTasks: new Repository<StudyTask>(storage, {
      store: 'studyTasks',
      label: 'Study task',
      validate: validateStudyTask
    }),
    studySessions: new Repository<StudySession>(storage, {
      store: 'studySessions',
      label: 'Study session',
      validate: validateStudySession
    }),
    flashcards: new Repository<Flashcard>(storage, {
      store: 'flashcards',
      label: 'Flashcard',
      validate: validateFlashcard
    }),
    practiceQuestions: new Repository<PracticeQuestion>(storage, {
      store: 'practiceQuestions',
      label: 'Practice question',
      validate: validatePracticeQuestion
    }),
    practiceAttempts: new Repository<PracticeAttempt>(storage, {
      store: 'practiceAttempts',
      label: 'Practice attempt',
      validate: validatePracticeAttempt
    }),
    reviewEvents: new Repository<ReviewEvent>(storage, {
      store: 'reviewEvents',
      label: 'Review event',
      validate: validateReviewEvent
    }),
    settings: new Repository<UserSettings>(storage, {
      store: 'settings',
      label: 'Settings',
      validate: validateUserSettings,
      fixedId: SETTINGS_ID
    })
  };
}
