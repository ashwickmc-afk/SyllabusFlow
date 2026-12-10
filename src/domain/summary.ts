import type { StudyTask, Topic } from '../types/models';
import type { TopicStatus } from '../types/constants';
import { isTimestampDueBy } from './dates';
import type { LocalDate } from '../types/models';

/** Safe percentage helper: returns 0 for an empty denominator and clamps 0–100. */
export function safePercent(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part / total) * 100)));
}

export function countTopicStatuses(topics: readonly Topic[]): Record<TopicStatus, number> {
  const counts: Record<TopicStatus, number> = {
    not_started: 0,
    learning: 0,
    needs_revision: 0,
    completed: 0
  };
  for (const topic of topics) {
    counts[topic.status] += 1;
  }
  return counts;
}

export function topicCompletionPercent(topics: readonly Topic[]): number {
  const completed = topics.filter((topic) => topic.status === 'completed').length;
  return safePercent(completed, topics.length);
}

export interface DueReviewItem {
  nextRevisionAt?: string;
  isSuspended?: boolean;
}

/** A card/topic is due when its next revision timestamp is on or before today. */
export function isReviewDue(
  item: DueReviewItem,
  today: LocalDate
): boolean {
  if (item.isSuspended) return false;
  if (!item.nextRevisionAt) return false;
  return isTimestampDueBy(item.nextRevisionAt, today);
}

export function countDueReviews(items: readonly DueReviewItem[], today: LocalDate): number {
  return items.reduce((total, item) => total + (isReviewDue(item, today) ? 1 : 0), 0);
}

export interface TaskSummary {
  open: number;
  dueToday: number;
  overdue: number;
  completed: number;
}

export function summarizeTasks(tasks: readonly StudyTask[], today: LocalDate): TaskSummary {
  let open = 0;
  let dueToday = 0;
  let overdue = 0;
  let completed = 0;

  for (const task of tasks) {
    if (task.status === 'completed') {
      completed += 1;
      continue;
    }
    open += 1;
    if (task.dueDate < today) overdue += 1;
    else if (task.dueDate === today) dueToday += 1;
  }

  return { open, dueToday, overdue, completed };
}

export interface DashboardSummary {
  subjectCount: number;
  chapterCount: number;
  topicCount: number;
  flashcardCount: number;
  dueReviewCount: number;
  tasks: TaskSummary;
  topicStatusCounts: Record<TopicStatus, number>;
  topicCompletionPercent: number;
}

/**
 * Pure aggregation used by the Dashboard. Counts are passed in from the
 * repositories so this can be tested without IndexedDB.
 */
export function calculateDashboardSummary(input: {
  subjects: number;
  chapters: number;
  topics: readonly Topic[];
  flashcards: readonly DueReviewItem[];
  tasks: readonly StudyTask[];
  today: LocalDate;
}): DashboardSummary {
  const dueTopicCount = countDueReviews(input.topics, input.today);
  const dueFlashcardCount = countDueReviews(input.flashcards, input.today);
  return {
    subjectCount: input.subjects,
    chapterCount: input.chapters,
    topicCount: input.topics.length,
    flashcardCount: input.flashcards.length,
    dueReviewCount: dueTopicCount + dueFlashcardCount,
    tasks: summarizeTasks(input.tasks, input.today),
    topicStatusCounts: countTopicStatuses(input.topics),
    topicCompletionPercent: topicCompletionPercent(input.topics)
  };
}
