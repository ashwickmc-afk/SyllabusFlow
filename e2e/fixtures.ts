/**
 * E2E fixtures. They are shaped exactly like a real export so the Settings
 * import path exercises the production parser, validator and importer.
 */

const CREATED_AT = '2026-01-01T09:00:00.000Z';
const UPDATED_AT = '2026-01-02T10:30:00.000Z';
const FUTURE_REVISION = '2030-01-05T09:00:00.000Z';

export interface ValidBackupOptions {
  examName?: string;
  topicName?: string;
}

export function createValidBackup(options: ValidBackupOptions = {}): Record<string, unknown> {
  const examName = options.examName ?? 'E2E Final Exam';
  const topicName = options.topicName ?? 'E2E Cell Respiration';

  return {
    format: 'syllabusflow-backup',
    formatVersion: 1,
    schemaVersion: 1,
    exportedAt: UPDATED_AT,
    appVersion: '0.1.0',
    entities: {
      exams: [
        {
          id: 'e2e-exam',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          name: examName,
          description: 'Fixture exam for the browser test suite.',
          examDate: '2030-06-15'
        }
      ],
      subjects: [
        {
          id: 'e2e-subject',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          examId: 'e2e-exam',
          name: 'E2E Biology',
          description: 'Fixture subject.',
          color: '#e7b87f'
        }
      ],
      chapters: [
        {
          id: 'e2e-chapter',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          subjectId: 'e2e-subject',
          name: 'E2E Cells',
          position: 0
        }
      ],
      topics: [
        {
          id: 'e2e-topic',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          chapterId: 'e2e-chapter',
          subjectId: 'e2e-subject',
          name: topicName,
          status: 'completed',
          reviewStage: 4,
          nextRevisionAt: FUTURE_REVISION,
          lastReviewedAt: UPDATED_AT,
          difficulty: 2
        }
      ],
      studyTasks: [
        {
          id: 'e2e-task',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          title: 'E2E read chapter',
          type: 'study',
          status: 'pending',
          dueDate: '2030-01-10',
          subjectId: 'e2e-subject',
          topicId: 'e2e-topic',
          estimatedMinutes: 45
        }
      ],
      studySessions: [
        {
          id: 'e2e-session',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          type: 'study',
          startedAt: CREATED_AT,
          endedAt: UPDATED_AT,
          durationMinutes: 60,
          subjectId: 'e2e-subject',
          topicId: 'e2e-topic'
        }
      ],
      flashcards: [
        {
          id: 'e2e-card',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          chapterId: 'e2e-chapter',
          subjectId: 'e2e-subject',
          front: 'E2E flashcard front',
          back: 'E2E flashcard back',
          reviewStage: 1,
          nextRevisionAt: FUTURE_REVISION
        }
      ],
      practiceQuestions: [
        {
          id: 'e2e-question',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          chapterId: 'e2e-chapter',
          subjectId: 'e2e-subject',
          type: 'multiple_choice',
          prompt: 'E2E question prompt',
          options: ['Alpha', 'Beta'],
          correctAnswer: 'Alpha',
          explanation: 'Alpha is the fixture answer.'
        }
      ],
      practiceAttempts: [
        {
          id: 'e2e-attempt',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          questionId: 'e2e-question',
          answer: 'Alpha',
          isCorrect: true,
          attemptedAt: CREATED_AT
        }
      ],
      reviewEvents: [
        {
          id: 'e2e-review',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          entityType: 'topic',
          entityId: 'e2e-topic',
          rating: 'easy',
          reviewedAt: CREATED_AT,
          previousStage: 2,
          nextStage: 4,
          intervalDays: 7,
          nextRevisionAt: FUTURE_REVISION
        }
      ],
      settings: [
        {
          id: 'user',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          theme: 'dark',
          revisionIntervalsDays: [1, 3, 7, 14],
          dailyGoalMinutes: 60
        }
      ]
    }
  };
}

export function serializeFixture(backup: Record<string, unknown>): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

/** A valid but deliberately sparse backup used for the replace flow. */
export function createReplacementBackup(): Record<string, unknown> {
  return {
    format: 'syllabusflow-backup',
    formatVersion: 1,
    schemaVersion: 1,
    exportedAt: UPDATED_AT,
    appVersion: '0.1.0',
    entities: {
      exams: [
        {
          id: 'e2e-replacement-exam',
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
          name: 'Replacement exam',
          examDate: '2030-12-01'
        }
      ],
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
    }
  };
}
