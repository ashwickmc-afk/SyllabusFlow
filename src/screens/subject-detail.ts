import { getRepositories } from '../data';
import type { Repositories } from '../data/repositories';
import {
  formatIsoTimestamp,
  formatLocalDate,
  timestampLocalDate,
  todayLocalDate
} from '../domain/dates';
import { countDueReviews, countTopicStatuses, safePercent } from '../domain/summary';
import {
  createChapter,
  createTopic,
  updateChapter,
  updateTopic
} from '../services/academic';
import {
  TOPIC_STATUS_LABELS,
  TOPIC_STATUSES,
  type TopicStatus
} from '../types/constants';
import type { Chapter, Topic } from '../types/models';
import type { ScreenContext, ScreenResult } from '../routes';
import {
  createBadge,
  createButton,
  createButtonLink,
  createCard,
  createEmptyState,
  createProgressRing,
  showToast,
  type BadgeTone
} from '../ui/components';
import { confirmAndDelete } from '../ui/delete-confirm';
import { h } from '../ui/dom';
import { openFormDialog } from '../ui/form-dialog';
import { createPage } from '../ui/page';

const STATUS_TONES: Record<TopicStatus, BadgeTone> = {
  not_started: 'neutral',
  learning: 'accent',
  needs_revision: 'orange',
  completed: 'sage'
};

function dueText(topic: Topic): string {
  if (topic.nextRevisionAt) {
    return `Next review ${formatLocalDate(timestampLocalDate(topic.nextRevisionAt))}`;
  }
  if (topic.status === 'completed') return 'Revision complete';
  return 'No review scheduled yet';
}

function parseDifficulty(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 1 || value > 5) return 'invalid';
  return value;
}

function statusOptions(): Array<{ value: TopicStatus; label: string }> {
  return TOPIC_STATUSES.map((status) => ({ value: status, label: TOPIC_STATUS_LABELS[status] }));
}

function difficultyOptions(): Array<{ value: string; label: string }> {
  return [
    { value: '', label: 'Not set' },
    { value: '1', label: '1 \u2014 easy' },
    { value: '2', label: '2' },
    { value: '3', label: '3 \u2014 medium' },
    { value: '4', label: '4' },
    { value: '5', label: '5 \u2014 hard' }
  ];
}

async function openChapterForm(
  repositories: Repositories,
  subjectId: string,
  refresh: () => Promise<void>,
  chapter?: Chapter
): Promise<void> {
  const saved = await openFormDialog({
    title: chapter ? 'Edit chapter' : 'Add chapter',
    description: chapter
      ? 'Rename the chapter or update its description.'
      : 'Chapters group related topics inside this subject.',
    submitLabel: chapter ? 'Save chapter' : 'Add chapter',
    fields: [
      {
        name: 'name',
        label: 'Chapter name',
        type: 'text',
        value: chapter?.name ?? '',
        required: true,
        maxLength: 160,
        placeholder: 'e.g. Cell structure',
        autocomplete: 'off'
      },
      {
        name: 'description',
        label: 'Description',
        type: 'textarea',
        value: chapter?.description ?? '',
        maxLength: 2_000
      }
    ],
    onSubmit: async (values) => {
      const result = chapter
        ? await updateChapter(repositories, chapter.id, {
            name: values.name ?? '',
            description: values.description ?? ''
          })
        : await createChapter(repositories, {
            subjectId,
            name: values.name ?? '',
            description: values.description
          });
      return result.ok
        ? { ok: true }
        : { ok: false, errors: result.errors, message: result.message };
    }
  });
  if (!saved) return;
  await refresh();
  showToast(chapter ? 'Chapter updated.' : 'Chapter added.', 'success');
}

async function openTopicForm(
  repositories: Repositories,
  chapter: Chapter,
  refresh: () => Promise<void>,
  topic?: Topic
): Promise<void> {
  const saved = await openFormDialog({
    title: topic ? 'Edit topic' : `Add a topic to ${chapter.name}`,
    submitLabel: topic ? 'Save topic' : 'Add topic',
    fields: [
      {
        name: 'name',
        label: 'Topic name',
        type: 'text',
        value: topic?.name ?? '',
        required: true,
        maxLength: 200,
        placeholder: 'e.g. Mitochondria',
        autocomplete: 'off'
      },
      {
        name: 'status',
        label: 'Status',
        type: 'select',
        value: topic?.status ?? 'not_started',
        options: statusOptions()
      },
      {
        name: 'notes',
        label: 'Notes',
        type: 'textarea',
        value: topic?.notes ?? '',
        maxLength: 10_000,
        hint: 'Optional. Keep a short reminder of what needs attention.'
      },
      {
        name: 'difficulty',
        label: 'Difficulty',
        type: 'select',
        value: topic?.difficulty !== undefined ? String(topic.difficulty) : '',
        options: difficultyOptions(),
        hint: 'Optional self-assessment. You can change it at any time.'
      }
    ],
    onSubmit: async (values) => {
      const difficulty = parseDifficulty(values.difficulty ?? '');
      if (difficulty === 'invalid') {
        return {
          ok: false,
          errors: { difficulty: ['Choose a value from 1 to 5.'] }
        };
      }
      const status = values.status as TopicStatus;
      const result = topic
        ? await updateTopic(repositories, topic.id, {
            name: values.name ?? '',
            status,
            notes: values.notes ?? '',
            difficulty
          })
        : await createTopic(repositories, {
            chapterId: chapter.id,
            name: values.name ?? '',
            status,
            notes: values.notes,
            difficulty: difficulty === null ? undefined : difficulty
          });
      return result.ok
        ? { ok: true }
        : { ok: false, errors: result.errors, message: result.message };
    }
  });
  if (!saved) return;
  await refresh();
  showToast(topic ? 'Topic updated.' : 'Topic added.', 'success');
}

function createTopicRow(
  repositories: Repositories,
  topic: Topic,
  chapter: Chapter,
  refresh: () => Promise<void>
): HTMLElement {
  const edit = createButton({
    label: 'Edit',
    variant: 'ghost',
    icon: 'pencil',
    ariaLabel: `Edit topic ${topic.name}`,
    onClick: () => void openTopicForm(repositories, chapter, refresh, topic)
  });
  const remove = createButton({
    label: 'Delete',
    variant: 'danger-ghost',
    icon: 'trash',
    ariaLabel: `Delete topic ${topic.name}`,
    onClick: () => void deleteTopic()
  });

  async function deleteTopic(): Promise<void> {
    const outcome = await confirmAndDelete(repositories, 'topic', topic.id);
    if (outcome === 'deleted' || outcome === 'missing') await refresh();
  }

  return h(
    'li',
    { class: 'topic-row' },
    h(
      'div',
      { class: 'topic-row__main' },
      h('p', { class: 'topic-row__name', text: topic.name }),
      h('p', { class: 'topic-row__meta', text: dueText(topic) })
    ),
    h(
      'div',
      { class: 'topic-row__side' },
      createBadge(TOPIC_STATUS_LABELS[topic.status], STATUS_TONES[topic.status]),
      h('div', { class: 'topic-row__actions' }, edit, remove)
    )
  );
}

function createChapterItem(
  repositories: Repositories,
  chapter: Chapter,
  topics: readonly Topic[],
  index: number,
  refresh: () => Promise<void>
): HTMLElement {
  const completed = topics.filter((topic) => topic.status === 'completed').length;
  const headingId = `chapter-${chapter.id}-title`;

  const addTopic = createButton({
    label: 'Add topic',
    variant: 'ghost',
    icon: 'plus',
    ariaLabel: `Add a topic to ${chapter.name}`,
    onClick: () => void openTopicForm(repositories, chapter, refresh)
  });
  const edit = createButton({
    label: 'Edit',
    variant: 'ghost',
    icon: 'pencil',
    ariaLabel: `Edit chapter ${chapter.name}`,
    onClick: () => void openChapterForm(repositories, chapter.subjectId, refresh, chapter)
  });
  const remove = createButton({
    label: 'Delete',
    variant: 'danger-ghost',
    icon: 'trash',
    ariaLabel: `Delete chapter ${chapter.name}`,
    onClick: () => void deleteChapter()
  });

  async function deleteChapter(): Promise<void> {
    const outcome = await confirmAndDelete(repositories, 'chapter', chapter.id);
    if (outcome === 'deleted' || outcome === 'missing') await refresh();
  }

  const header = h(
    'header',
    { class: 'chapter__header' },
    h('span', {
      class: 'chapter__index',
      text: String(index + 1).padStart(2, '0'),
      attrs: { 'aria-hidden': 'true' }
    }),
    h(
      'div',
      { class: 'chapter__heading' },
      h('h3', { class: 'chapter__title', text: chapter.name, attrs: { id: headingId } }),
      h('p', {
        class: 'chapter__meta',
        text: `${topics.length} topic${topics.length === 1 ? '' : 's'} \u00B7 ${completed} completed`
      })
    ),
    h('div', { class: 'chapter__actions' }, addTopic, edit, remove)
  );

  let body: HTMLElement;
  if (topics.length === 0) {
    body = h(
      'div',
      { class: 'chapter__empty' },
      h('p', { text: 'No topics have been added to this chapter yet.' }),
      addTopic
    );
  } else {
    const list = h('ul', { class: 'topic-list' });
    for (const topic of topics) {
      list.append(createTopicRow(repositories, topic, chapter, refresh));
    }
    body = list;
  }

  return h(
    'article',
    { class: 'chapter', attrs: { 'aria-labelledby': headingId } },
    header,
    body
  );
}

export async function renderSubjectDetail(context: ScreenContext): Promise<ScreenResult> {
  const subjectId = context.params.id ?? '';
  const repositories = await getRepositories();
  const subject = await repositories.subjects.get(subjectId);

  if (!subject) {
    return {
      title: 'Subject not found',
      element: createPage({
        eyebrow: 'Subject',
        title: 'Subject not found',
        subtitle: 'This subject is not in your local database.',
        children: [
          createEmptyState({
            icon: 'book',
            title: 'We could not find that subject',
            description:
              'It may have been deleted, or the link may come from a backup that is not restored here. Nothing else has changed.',
            headingLevel: 2,
            actions: [
              createButtonLink({
                label: 'Back to dashboard',
                href: '#/',
                variant: 'primary',
                icon: 'dashboard'
              }),
              createButtonLink({
                label: 'Open settings',
                href: '#/settings',
                variant: 'secondary',
                icon: 'sliders'
              })
            ]
          })
        ]
      })
    };
  }

  const activeSubject = subject;
  const content = h('div', { class: 'subject-content' });
  let pageTitleElement: HTMLElement | null = null;

  const addChapter = createButton({
    label: 'Add chapter',
    variant: 'primary',
    icon: 'plus',
    onClick: () => void openChapterForm(repositories, activeSubject.id, refresh)
  });

  const page = createPage({
    eyebrow: 'Subject',
    title: subject.name,
    subtitle:
      subject.description ??
      'The chapters and topics that make up this subject, with their current revision state.',
    actions: [addChapter],
    children: [content],
    className: 'subject-page'
  });
  pageTitleElement = page.querySelector<HTMLElement>('[data-page-title]');

  async function refresh(): Promise<void> {
    try {
      await refreshContent();
    } catch (error) {
      // Keep whatever is already on screen; a failed read must not produce an
      // unhandled rejection from a voided event handler.
      console.error('Could not load the subject.', error);
      showToast('The subject could not be read from this browser. Existing content was kept.', 'error');
      if (content.childElementCount === 0) {
        content.replaceChildren(
          h('p', {
            class: 'callout callout--danger',
            text: 'The subject could not be read from this browser. Try reloading the page.'
          })
        );
      }
    }
  }

  async function refreshContent(): Promise<void> {
    const currentSubject = await repositories.subjects.get(activeSubject.id);
    if (!currentSubject) {
      window.location.hash = '#/syllabus';
      return;
    }

    const [chapters, topics, flashcards] = await Promise.all([
      repositories.chapters.listBy('subjectId', currentSubject.id),
      repositories.topics.listBy('subjectId', currentSubject.id),
      repositories.flashcards.listBy('subjectId', currentSubject.id)
    ]);

    const sortedChapters = [...chapters].sort(
      (a, b) => a.position - b.position || a.name.localeCompare(b.name)
    );
    const topicsByChapter = new Map<string, Topic[]>();
    for (const topic of topics) {
      const list = topicsByChapter.get(topic.chapterId) ?? [];
      list.push(topic);
      topicsByChapter.set(topic.chapterId, list);
    }
    for (const list of topicsByChapter.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    const today = todayLocalDate();
    const statusCounts = countTopicStatuses(topics);
    const completionPercent = safePercent(statusCounts.completed, topics.length);
    const dueTopicCount = countDueReviews(topics, today);
    const dueFlashcardCount = countDueReviews(flashcards, today);
    const dueCount = dueTopicCount + dueFlashcardCount;

    let chapterContent: HTMLElement;
    if (sortedChapters.length === 0) {
      chapterContent = createEmptyState({
        icon: 'book',
        title: 'No chapters yet',
        description:
          'Add the first chapter, then create topics inside it and set their study status.',
        headingLevel: 2,
        actions: [
          createButton({
            label: 'Add chapter',
            variant: 'primary',
            icon: 'plus',
            onClick: () => void openChapterForm(repositories, currentSubject.id, refresh)
          })
        ]
      });
    } else {
      chapterContent = h('div', { class: 'chapter-list' });
      for (const [index, chapter] of sortedChapters.entries()) {
        chapterContent.append(
          createChapterItem(
            repositories,
            chapter,
            topicsByChapter.get(chapter.id) ?? [],
            index,
            refresh
          )
        );
      }
    }

    const statusLine = h(
      'div',
      { class: 'cluster' },
      ...(Object.keys(statusCounts) as TopicStatus[])
        .filter((status) => statusCounts[status] > 0)
        .map((status) =>
          createBadge(`${TOPIC_STATUS_LABELS[status]} ${statusCounts[status]}`, STATUS_TONES[status])
        )
    );

    const overview = h(
      'section',
      { class: 'card' },
      h(
        'div',
        { class: 'subject-summary' },
        h(
          'div',
          { class: 'subject-summary__ring' },
          createProgressRing({
            value: completionPercent,
            max: 100,
            label: 'Topics completed',
            valueText: `${completionPercent}%`,
            size: 140
          })
        ),
        h(
          'div',
          { class: 'subject-summary__facts' },
          h(
            'dl',
            { class: 'facts' },
            h('dt', { text: 'Chapters' }),
            h('dd', { text: String(sortedChapters.length) }),
            h('dt', { text: 'Topics' }),
            h('dd', { text: String(topics.length) }),
            h('dt', { text: 'Completed topics' }),
            h('dd', { text: `${statusCounts.completed} of ${topics.length}` }),
            h('dt', { text: 'Reviews due today' }),
            h('dd', {
              text:
                dueFlashcardCount > 0
                  ? `${dueCount} (${dueTopicCount} topic${dueTopicCount === 1 ? '' : 's'}, ${dueFlashcardCount} card${dueFlashcardCount === 1 ? '' : 's'})`
                  : String(dueCount)
            }),
            h('dt', { text: 'Last updated' }),
            h('dd', { text: formatIsoTimestamp(currentSubject.updatedAt) })
          ),
          statusLine
        )
      )
    );

    const chaptersCard = createCard({
      title: 'Chapters & topics',
      description:
        'Create chapters, add topics and keep each topic status current. Everything is stored locally.',
      headingLevel: 2,
      content: [chapterContent]
    });

    content.replaceChildren(overview, chaptersCard);
    if (pageTitleElement) {
      pageTitleElement.textContent = currentSubject.name;
    }
  }

  await refresh();

  return {
    title: subject.name,
    element: page
  };
}
