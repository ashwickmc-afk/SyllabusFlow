import type { EntityStoreName } from './schema';
import type { TransactionContext } from './storage';

/**
 * Cascade rules (documented in docs/DATA_MODEL.md):
 * exam -> subjects -> chapters -> topics / flashcards / practice questions
 * chapter -> flashcards -> review events
 * topic -> review events, study tasks, study sessions
 * practice question -> attempts
 * Deleting a study task/session/attempt/review event has no children.
 */
export class CascadeDeleter {
  private readonly tx: TransactionContext;

  constructor(tx: TransactionContext) {
    this.tx = tx;
  }

  async delete(store: EntityStoreName, id: string): Promise<boolean> {
    const existing = await this.tx.store(store).get(id);
    if (!existing) return false;

    switch (store) {
      case 'exams':
        await this.deleteWhere('subjects', 'examId', id);
        break;
      case 'subjects':
        await this.deleteWhere('chapters', 'subjectId', id);
        await this.deleteWhere('studyTasks', 'subjectId', id);
        await this.deleteWhere('studySessions', 'subjectId', id);
        break;
      case 'chapters':
        await this.deleteWhere('topics', 'chapterId', id);
        await this.deleteWhere('flashcards', 'chapterId', id);
        await this.deleteWhere('practiceQuestions', 'chapterId', id);
        break;
      case 'topics':
        await this.deleteWhere('studyTasks', 'topicId', id);
        await this.deleteWhere('studySessions', 'topicId', id);
        await this.deleteReviewEvents('topic', id);
        break;
      case 'flashcards':
        await this.deleteReviewEvents('flashcard', id);
        break;
      case 'practiceQuestions':
        await this.deleteWhere('practiceAttempts', 'questionId', id);
        break;
      case 'studyTasks':
      case 'studySessions':
      case 'practiceAttempts':
      case 'reviewEvents':
      case 'settings':
        break;
    }

    await this.tx.store(store).delete(id);
    return true;
  }

  private async deleteWhere(
    store: EntityStoreName,
    indexName: string,
    parentId: string
  ): Promise<void> {
    const keys = await this.tx.store(store).getKeysByIndex(indexName, parentId);
    for (const key of keys) {
      if (typeof key === 'string') {
        await this.delete(store, key);
      }
    }
  }

  private async deleteReviewEvents(
    entityType: 'topic' | 'flashcard',
    entityId: string
  ): Promise<void> {
    const keys = await this.tx.store('reviewEvents').getKeysByIndex('entity', [
      entityType,
      entityId
    ]);
    for (const key of keys) {
      if (typeof key === 'string') {
        await this.delete('reviewEvents', key);
      }
    }
  }
}
