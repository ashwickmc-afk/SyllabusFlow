import type {
  Chapter,
  Exam,
  Flashcard,
  PracticeQuestion,
  Subject,
  Topic
} from '../types/models';
import type { EntityStoreName } from './schema';
import type { FieldErrors } from '../domain/validation';
import type { TransactionContext } from './storage';

export interface ReferenceResolver {
  get(store: EntityStoreName, id: string): Promise<unknown>;
}

async function lookup<T>(resolver: ReferenceResolver, store: EntityStoreName, id: string) {
  return (await resolver.get(store, id)) as T | undefined;
}

function addError(errors: FieldErrors, field: string, message: string): void {
  const list = errors[field] ?? [];
  list.push(message);
  errors[field] = list;
}

/** Cross-entity integrity checks performed inside the writing transaction. */
export async function validateReferenceFields(
  store: EntityStoreName,
  record: Record<string, unknown>,
  resolver: ReferenceResolver
): Promise<FieldErrors> {
  const errors: FieldErrors = {};

  switch (store) {
    case 'subjects': {
      const examId = record.examId;
      if (typeof examId === 'string' && !(await lookup<Exam>(resolver, 'exams', examId))) {
        addError(errors, 'examId', 'references an exam that does not exist');
      }
      break;
    }
    case 'chapters': {
      const subjectId = record.subjectId;
      if (
        typeof subjectId === 'string' &&
        !(await lookup<Subject>(resolver, 'subjects', subjectId))
      ) {
        addError(errors, 'subjectId', 'references a subject that does not exist');
      }
      break;
    }
    case 'topics': {
      const chapterId = record.chapterId;
      const subjectId = record.subjectId;
      if (typeof chapterId === 'string') {
        const chapter = await lookup<Chapter>(resolver, 'chapters', chapterId);
        if (!chapter) {
          addError(errors, 'chapterId', 'references a chapter that does not exist');
        } else if (typeof subjectId === 'string' && chapter.subjectId !== subjectId) {
          addError(errors, 'subjectId', 'must match the chapter’s subjectId');
        }
      }
      break;
    }
    case 'studyTasks':
    case 'studySessions': {
      const subjectId = record.subjectId;
      const topicId = record.topicId;
      const topic =
        typeof topicId === 'string' ? await lookup<Topic>(resolver, 'topics', topicId) : undefined;
      if (typeof topicId === 'string' && !topic) {
        addError(errors, 'topicId', 'references a topic that does not exist');
      }
      if (typeof subjectId === 'string') {
        const subject = await lookup<Subject>(resolver, 'subjects', subjectId);
        if (!subject) {
          addError(errors, 'subjectId', 'references a subject that does not exist');
        } else if (topic && topic.subjectId !== subjectId) {
          addError(errors, 'topicId', 'must belong to the referenced subject');
        }
      }
      break;
    }
    case 'flashcards': {
      const chapterId = record.chapterId;
      const subjectId = record.subjectId;
      if (typeof chapterId === 'string') {
        const chapter = await lookup<Chapter>(resolver, 'chapters', chapterId);
        if (!chapter) {
          addError(errors, 'chapterId', 'references a chapter that does not exist');
        } else if (typeof subjectId === 'string' && chapter.subjectId !== subjectId) {
          addError(errors, 'subjectId', 'must match the chapter’s subjectId');
        }
      }
      break;
    }
    case 'practiceQuestions': {
      const chapterId = record.chapterId;
      const subjectId = record.subjectId;
      if (typeof chapterId === 'string') {
        const chapter = await lookup<Chapter>(resolver, 'chapters', chapterId);
        if (!chapter) {
          addError(errors, 'chapterId', 'references a chapter that does not exist');
        } else if (typeof subjectId === 'string' && chapter.subjectId !== subjectId) {
          addError(errors, 'subjectId', 'must match the chapter’s subjectId');
        }
      }
      break;
    }
    case 'practiceAttempts': {
      const questionId = record.questionId;
      if (
        typeof questionId === 'string' &&
        !(await lookup<PracticeQuestion>(resolver, 'practiceQuestions', questionId))
      ) {
        addError(errors, 'questionId', 'references a practice question that does not exist');
      }
      break;
    }
    case 'reviewEvents': {
      const entityType = record.entityType;
      const entityId = record.entityId;
      if (typeof entityId === 'string') {
        if (entityType === 'topic') {
          if (!(await lookup<Topic>(resolver, 'topics', entityId))) {
            addError(errors, 'entityId', 'references a topic that does not exist');
          }
        } else if (entityType === 'flashcard') {
          if (!(await lookup<Flashcard>(resolver, 'flashcards', entityId))) {
            addError(errors, 'entityId', 'references a flashcard that does not exist');
          }
        }
      }
      break;
    }
    case 'exams':
    case 'settings':
      break;
  }

  return errors;
}

export function transactionReferenceResolver(tx: TransactionContext): ReferenceResolver {
  return {
    async get(store, id) {
      const value = await tx.store(store).get(id);
      return value;
    }
  };
}

/** Used by backup import to validate against the records that will exist. */
export function mapReferenceResolver(
  records: Partial<Record<EntityStoreName, ReadonlyMap<string, unknown>>>
): ReferenceResolver {
  return {
    async get(store, id) {
      return records[store]?.get(id);
    }
  };
}
