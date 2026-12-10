import type { Repositories } from '../data/repositories';
import {
  deleteEntity,
  getDeleteImpact,
  type AcademicEntityKind,
  type DeleteImpact
} from '../services/academic';
import { confirmAction, showToast } from './components';
import { h } from './dom';

const KIND_LABELS: Record<AcademicEntityKind, string> = {
  exam: 'exam',
  subject: 'subject',
  chapter: 'chapter',
  topic: 'topic'
};

const IMPACT_LABELS: Array<{ key: keyof DeleteImpact; singular: string; plural: string }> = [
  { key: 'subjects', singular: 'subject', plural: 'subjects' },
  { key: 'chapters', singular: 'chapter', plural: 'chapters' },
  { key: 'topics', singular: 'topic', plural: 'topics' },
  { key: 'studyTasks', singular: 'study task', plural: 'study tasks' },
  { key: 'studySessions', singular: 'study session', plural: 'study sessions' },
  { key: 'flashcards', singular: 'flashcard', plural: 'flashcards' },
  { key: 'practiceQuestions', singular: 'practice question', plural: 'practice questions' },
  { key: 'practiceAttempts', singular: 'practice attempt', plural: 'practice attempts' },
  { key: 'reviewEvents', singular: 'review event', plural: 'review events' }
];

function impactList(impact: DeleteImpact): HTMLElement {
  const list = h('ul', { class: 'delete-impact' });
  let hasChildren = false;
  for (const entry of IMPACT_LABELS) {
    const value = impact[entry.key];
    if (typeof value !== 'number' || value === 0) continue;
    hasChildren = true;
    list.append(
      h('li', {
        text: `${value} ${value === 1 ? entry.singular : entry.plural}`
      })
    );
  }
  if (!hasChildren) {
    list.append(h('li', { text: 'No related records' }));
  }
  return list;
}

/**
 * Result of a delete attempt. Screens refresh on `deleted` and `missing`
 * (the latter means the row is stale) and leave the DOM — and therefore focus —
 * untouched for `cancelled` and `error`.
 */
export type DeleteOutcome = 'deleted' | 'cancelled' | 'missing' | 'error';

/**
 * Explains the cascade, requires the user to type DELETE, then removes the
 * record in one atomic repository transaction.
 */
export async function confirmAndDelete(
  repositories: Repositories,
  kind: AcademicEntityKind,
  id: string
): Promise<DeleteOutcome> {
  let impact: DeleteImpact | null;
  try {
    impact = await getDeleteImpact(repositories, kind, id);
  } catch (error) {
    console.error('Could not calculate the delete impact.', error);
    showToast('The record could not be inspected. Nothing was deleted.', 'error');
    return 'error';
  }

  if (!impact) {
    showToast('That record no longer exists. The view will refresh.', 'warning');
    return 'missing';
  }

  const confirmed = await confirmAction({
    title: `Delete this ${KIND_LABELS[kind]}?`,
    message: `“${impact.label}” and everything inside it will be permanently removed from this browser.`,
    details: [
      h('div', { class: 'callout callout--danger' }, h('div', {}, h('strong', { text: `${impact.total} record${impact.total === 1 ? '' : 's'} will be deleted` }), impactList(impact))),
      h('p', {
        class: 'text-sm',
        text: 'Export a JSON backup first if you might need this material again. Deletion cannot be undone.'
      })
    ],
    confirmLabel: 'Delete permanently',
    cancelLabel: 'Keep it',
    tone: 'danger',
    requirePhrase: 'DELETE'
  });

  if (!confirmed) return 'cancelled';

  const result = await deleteEntity(repositories, kind, id);
  if (!result.ok) {
    showToast(result.message, 'error');
    return 'error';
  }
  if (!result.value) {
    showToast('That record no longer exists. The view will refresh.', 'warning');
    return 'missing';
  }

  showToast(
    impact.total <= 1
      ? `Deleted the ${KIND_LABELS[kind]} “${impact.label}”.`
      : `Deleted the ${KIND_LABELS[kind]} “${impact.label}” and ${impact.total - 1} related record${impact.total - 1 === 1 ? '' : 's'}.`,
    'success'
  );
  return 'deleted';
}
