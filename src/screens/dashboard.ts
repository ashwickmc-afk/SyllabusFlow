import { getRepositories } from '../data';
import {
  daysBetweenLocalDates,
  formatLocalDate,
  todayLocalDate
} from '../domain/dates';
import {
  calculateDashboardSummary,
  countDueReviews,
  isReviewDue
} from '../domain/summary';
import { TASK_TYPE_LABELS, type TaskType } from '../types/constants';
import type { Exam, Flashcard, StudyTask, Topic } from '../types/models';
import type { ScreenResult } from '../routes';
import {
  createBadge,
  createButtonLink,
  createCard,
  createProgressRing
} from '../ui/components';
import { h } from '../ui/dom';
import { createIcon } from '../ui/icons';
import { createPage } from '../ui/page';

const TASK_TONES: Record<TaskType, 'amber' | 'sage' | 'violet' | 'orange'> = {
  study: 'amber',
  revision: 'violet',
  practice: 'sage',
  other: 'orange'
};

function truncate(value: string, limit: number): string {
  const characters = Array.from(value);
  return characters.length > limit ? `${characters.slice(0, limit - 1).join('')}…` : value;
}

function createMetricCard(label: string, value: string, hint: string, iconName: 'repeat' | 'book'): HTMLElement {
  const labelElement = h('p', { class: 'metric-card__label' }, createIcon(iconName));
  labelElement.append(document.createTextNode(label));
  return h(
    'div',
    { class: 'metric-card' },
    labelElement,
    h('p', { class: 'metric-card__value', text: value }),
    h('p', { class: 'metric-card__hint', text: hint })
  );
}

function createPanel(
  eyebrow: string,
  title: string,
  badge: string | null,
  content: readonly HTMLElement[]
): HTMLElement {
  const header = h(
    'div',
    { class: 'panel__header' },
    h(
      'div',
      {},
      h('p', { class: 'panel__eyebrow', text: eyebrow }),
      h('h2', { class: 'panel__title', text: title })
    )
  );
  if (badge) header.append(createBadge(badge, 'outline'));
  return h('section', { class: 'panel' }, header, ...content);
}

function miniEmpty(iconName: 'calendar' | 'clipboard', text: string, hint: string): HTMLElement {
  return h(
    'div',
    { class: 'mini-empty' },
    h('div', { class: 'mini-empty__icon' }, createIcon(iconName)),
    h('div', {}, h('p', { text }), h('p', { text: hint }))
  );
}

function findNextDueItem(
  topics: readonly Topic[],
  flashcards: readonly Flashcard[],
  today: string
): { kind: 'topic' | 'flashcard'; title: string; dueAt: string } | null {
  const candidates: Array<{ kind: 'topic' | 'flashcard'; title: string; dueAt: string }> = [];

  for (const topic of topics) {
    if (isReviewDue(topic, today) && topic.nextRevisionAt) {
      candidates.push({ kind: 'topic', title: topic.name, dueAt: topic.nextRevisionAt });
    }
  }
  for (const card of flashcards) {
    if (isReviewDue(card, today) && card.nextRevisionAt) {
      candidates.push({
        kind: 'flashcard',
        title: truncate(card.front, 80),
        dueAt: card.nextRevisionAt
      });
    }
  }

  candidates.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  return candidates[0] ?? null;
}

function upcomingExams(exams: readonly Exam[], today: string): Exam[] {
  return exams
    .filter(
      (exam) => !exam.isArchived && exam.examDate !== undefined && exam.examDate >= today
    )
    .sort((a, b) => (a.examDate ?? '').localeCompare(b.examDate ?? ''));
}

function openTasks(tasks: readonly StudyTask[]): StudyTask[] {
  return tasks
    .filter((task) => task.status !== 'completed')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
}

export async function renderDashboard(): Promise<ScreenResult> {
  const repositories = await getRepositories();
  const [subjectCount, chapterCount, topics, flashcards, tasks, exams] = await Promise.all([
    repositories.subjects.count(),
    repositories.chapters.count(),
    repositories.topics.getAll(),
    repositories.flashcards.getAll(),
    repositories.studyTasks.getAll(),
    repositories.exams.getAll()
  ]);

  const today = todayLocalDate();
  const summary = calculateDashboardSummary({
    subjects: subjectCount,
    chapters: chapterCount,
    topics,
    flashcards,
    tasks,
    today
  });
  const dueTopicCount = countDueReviews(topics, today);
  const dueFlashcardCount = countDueReviews(flashcards, today);
  const nextDue = findNextDueItem(topics, flashcards, today);
  const hasLibrary =
    subjectCount + chapterCount + topics.length + flashcards.length + exams.length + tasks.length >
    0;
  const completedTopics = summary.topicStatusCounts.completed;

  let heroTitle: string;
  let heroDescription: string;
  let heroActions: HTMLElement[];
  let heroEyebrow = 'Next up';

  if (!hasLibrary) {
    heroEyebrow = 'A quiet start';
    heroTitle = 'A calmer way to study, entirely on this device.';
    heroDescription =
      'SyllabusFlow will hold your syllabus, spaced revision, flashcards, practice and focus time. Nothing is sent to a server.';
    heroActions = [
      createButtonLink({
        label: 'Open syllabus',
        href: '#/syllabus',
        variant: 'primary',
        icon: 'book'
      }),
      createButtonLink({
        label: 'Restore a backup',
        href: '#/settings',
        variant: 'secondary',
        icon: 'upload'
      })
    ];
  } else if (nextDue) {
    heroTitle = nextDue.kind === 'topic' ? nextDue.title : `Flashcard · ${nextDue.title}`;
    heroDescription =
      nextDue.kind === 'topic'
        ? 'This topic is due for a spaced review. The scheduler will adapt after you rate the recall.'
        : 'A flashcard is due. Reviewing it now keeps the interval ladder moving.';
    heroActions = [
      createButtonLink({
        label: 'Open revision',
        href: '#/revision',
        variant: 'primary',
        icon: 'repeat'
      }),
      createButtonLink({
        label: 'View syllabus',
        href: '#/syllabus',
        variant: 'secondary',
        icon: 'book'
      })
    ];
  } else {
    heroTitle = 'Nothing due today';
    heroDescription =
      'Your revision queue is clear. Check the syllabus for what is next, or open Today to see the day taking shape.';
    heroActions = [
      createButtonLink({
        label: 'Open today',
        href: '#/today',
        variant: 'primary',
        icon: 'sun'
      }),
      createButtonLink({
        label: 'View syllabus',
        href: '#/syllabus',
        variant: 'secondary',
        icon: 'book'
      })
    ];
  }

  const hero = h(
    'section',
    { class: 'hero' },
    h(
      'div',
      { class: 'hero__body' },
      h('p', { class: 'eyebrow', text: heroEyebrow }),
      h('h2', { class: 'hero__title', text: heroTitle }),
      h('p', { class: 'hero__description', text: heroDescription }),
      h('div', { class: 'hero__actions' }, ...heroActions),
      h('p', {
        class: 'hero__meta',
        text: `${formatLocalDate(today)} · Stored in this browser`
      })
    ),
    h(
      'div',
      { class: 'hero__ring' },
      createProgressRing({
        value: summary.topicCompletionPercent,
        max: 100,
        label: 'Syllabus progress',
        valueText: `${summary.topicCompletionPercent}%`,
        size: 156
      })
    )
  );

  const metrics = h(
    'div',
    { class: 'metrics-grid' },
    createMetricCard(
      'Revision due today',
      String(summary.dueReviewCount),
      `${dueTopicCount} topic${dueTopicCount === 1 ? '' : 's'} · ${dueFlashcardCount} card${
        dueFlashcardCount === 1 ? '' : 's'
      }`,
      'repeat'
    ),
    createMetricCard(
      'Syllabus progress',
      `${summary.topicCompletionPercent}%`,
      `${completedTopics} of ${summary.topicCount} topic${summary.topicCount === 1 ? '' : 's'} completed`,
      'book'
    )
  );

  const children: HTMLElement[] = [hero, metrics];

  if (hasLibrary) {
    const exam = upcomingExams(exams, today)[0];
    let examContent: HTMLElement;
    if (exam?.examDate) {
      const days = daysBetweenLocalDates(today, exam.examDate);
      const unit = days === 0 ? 'today' : days === 1 ? 'day to go' : 'days to go';
      examContent = h(
        'div',
        { class: 'exam-panel__body' },
        h(
          'div',
          { class: 'countdown', attrs: { 'aria-label': `${days} ${unit}` } },
          h('span', { class: 'countdown__value', text: String(days) }),
          h('span', { class: 'countdown__unit', text: unit })
        ),
        h(
          'div',
          {},
          h('p', { class: 'exam-panel__name', text: exam.name }),
          h('p', {
            class: 'exam-panel__date',
            text: formatLocalDate(exam.examDate)
          })
        )
      );
    } else {
      examContent = miniEmpty(
        'calendar',
        'No exam dates on the horizon.',
        'Exam countdowns appear here once your syllabus includes exam dates.'
      );
    }

    const tasksOpen = openTasks(tasks);
    let tasksContent: HTMLElement;
    if (tasksOpen.length === 0) {
      tasksContent = miniEmpty(
        'clipboard',
        'Nothing scheduled yet.',
        'Study tasks will appear here once the planner is available.'
      );
    } else {
      const list = h('ul', { class: 'event-list' });
      for (const task of tasksOpen.slice(0, 4)) {
        const isOverdue = task.dueDate < today;
        const dueText = isOverdue
          ? `Overdue · due ${formatLocalDate(task.dueDate)}`
          : task.dueDate === today
            ? 'Due today'
            : `Due ${formatLocalDate(task.dueDate)}`;
        list.append(
          h(
            'li',
            { class: 'event-list__item' },
            h(
              'span',
              { class: `event-pill event-pill--${TASK_TONES[task.type]}` },
              createIcon(task.type === 'revision' ? 'repeat' : task.type === 'practice' ? 'clipboard' : 'book'),
              document.createTextNode(TASK_TYPE_LABELS[task.type])
            ),
            h(
              'div',
              { class: 'event-list__main' },
              h('p', { class: 'event-list__title', text: task.title }),
              h('p', { class: 'event-list__meta', text: dueText })
            )
          )
        );
      }
      tasksContent = list;
    }

    children.push(
      h(
        'div',
        { class: 'dashboard-panels' },
        createPanel('Exam countdown', 'Next exam', exam ? 'Upcoming' : null, [examContent]),
        createPanel(
          'Study plan',
          'Coming up',
          tasksOpen.length > 0 ? `${tasksOpen.length} open` : null,
          [tasksContent]
        )
      )
    );
  } else {
    const steps = h('ol', { class: 'onboarding__steps' });
    const stepData = [
      [
        'Build the map',
        'Exams become subjects, chapters and topics, so every task has a home.'
      ],
      [
        'Plan the work',
        'Study tasks turn the syllabus into realistic, dated work.'
      ],
      [
        'Revise on time',
        'A spaced scheduler brings topics and cards back when they are due.'
      ],
      ['Keep it yours', 'Everything stays in this browser; JSON backups are the escape hatch.']
    ] as const;
    for (const [title, text] of stepData) {
      steps.append(
        h(
          'li',
          { class: 'onboarding__step' },
          h('strong', { text: title }),
          h('span', { text })
        )
      );
    }

    const onboarding = createCard({
      title: 'How SyllabusFlow fits together',
      description:
        'This foundation build provides local storage, validation, scheduling logic and the app shell. Feature screens labelled “Foundation placeholder” explain what comes next.',
      headingLevel: 2,
      content: [
        steps,
        h('div', {
          class: 'callout callout--info',
          text: 'No sample subjects or statistics are shown here. Every number on this dashboard comes from your local database.'
        })
      ],
      className: 'onboarding'
    });
    children.push(onboarding);
  }

  return {
    element: createPage({
      eyebrow: 'Overview',
      title: 'Dashboard',
      subtitle:
        'A quiet view of what is due, how far the syllabus has come, and what needs attention next.',
      children
    })
  };
}
