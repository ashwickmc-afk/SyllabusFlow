import type { RouteDefinition } from './router';
import type { IconName } from './ui/icons';
import { h } from './ui/dom';
import { createBadge, createButtonLink, createCard, createEmptyState } from './ui/components';
import { createPage } from './ui/page';
import { renderDashboard } from './screens/dashboard';
import { renderSettings } from './screens/settings';
import { renderSyllabus } from './screens/syllabus';
import { renderSubjectDetail } from './screens/subject-detail';
import { renderFocus } from './screens/focus';

export type NavGroupName = 'Overview' | 'Study' | 'System';

export interface ScreenContext {
  params: Record<string, string>;
  query: URLSearchParams;
}

export interface ScreenResult {
  element: HTMLElement;
  title?: string;
}

export interface AppRoute extends RouteDefinition {
  icon: IconName;
  navLabel?: string;
  navGroup?: NavGroupName;
  activeNavPath?: string;
  render: (context: ScreenContext) => ScreenResult | Promise<ScreenResult>;
}

export interface PlaceholderConfig {
  title: string;
  eyebrow: string;
  purpose: string;
  emptyTitle: string;
  emptyDescription: string;
  icon?: IconName;
  features: Array<{ title: string; description: string }>;
}

export function createPlaceholderScreen(config: PlaceholderConfig): ScreenResult {
  const featureList = h('ul', { class: 'coming-list' });
  for (const feature of config.features) {
    featureList.append(
      h(
        'li',
        { class: 'coming-list__item' },
        h('strong', { text: feature.title }),
        h('span', { text: feature.description })
      )
    );
  }

  const empty = createEmptyState({
    icon: config.icon ?? 'book',
    title: config.emptyTitle,
    description: config.emptyDescription,
    headingLevel: 2,
    actions: [
      createButtonLink({
        label: 'Back to dashboard',
        href: '#/',
        variant: 'secondary',
        icon: 'dashboard'
      })
    ]
  });

  const planCard = createCard({
    title: 'Planned for later phases',
    description: 'No controls are shown here yet because none of them would work in this build.',
    headingLevel: 2,
    content: [featureList]
  });

  return {
    title: config.title,
    element: createPage({
      eyebrow: config.eyebrow,
      title: config.title,
      subtitle: config.purpose,
      actions: [createBadge('Foundation placeholder', 'accent')],
      children: [empty, planCard],
      className: 'placeholder-page'
    })
  };
}

export const ROUTES: AppRoute[] = [
  {
    path: '/',
    title: 'Dashboard',
    icon: 'dashboard',
    navLabel: 'Dashboard',
    navGroup: 'Overview',
    render: renderDashboard
  },
  {
    path: '/today',
    title: 'Today',
    icon: 'sun',
    navLabel: 'Today',
    navGroup: 'Overview',
    render: () =>
      createPlaceholderScreen({
        title: 'Today',
        eyebrow: 'Daily focus',
        purpose:
          'A single calm view of what is due, what is scheduled, and the next useful thing to study.',
        emptyTitle: 'Your day will take shape here',
        emptyDescription:
          'Today will combine due revisions, planned tasks and focus time. Those features arrive in later phases.',
        features: [
          { title: 'A daily agenda', description: 'Tasks, revisions and sessions in one place.' },
          { title: 'Suggested next step', description: 'A small, explainable recommendation.' },
          { title: 'Daily goal tracking', description: 'Progress towards your study time goal.' }
        ]
      })
  },
  {
    path: '/syllabus',
    title: 'Syllabus',
    icon: 'book',
    navLabel: 'Syllabus',
    navGroup: 'Study',
    render: renderSyllabus
  },
  {
    path: '/subjects/:id',
    title: 'Subject details',
    icon: 'book',
    activeNavPath: '/syllabus',
    render: renderSubjectDetail
  },
  {
    path: '/planner',
    title: 'Planner',
    icon: 'calendar',
    navLabel: 'Planner',
    navGroup: 'Study',
    render: () =>
      createPlaceholderScreen({
        title: 'Planner',
        eyebrow: 'Plan the work',
        purpose:
          'Turn your syllabus into realistic study tasks with due dates and time estimates.',
        emptyTitle: 'Planning is a later-phase feature',
        emptyDescription:
          'This screen will hold your study calendar and task list. It is intentionally empty in the foundation build.',
        features: [
          { title: 'Scheduled study tasks', description: 'Tasks linked to subjects and topics.' },
          { title: 'Due-date awareness', description: 'See overdue and upcoming work.' },
          { title: 'Time estimates', description: 'Plan around the time you actually have.' }
        ]
      })
  },
  {
    path: '/revision',
    title: 'Revision',
    icon: 'repeat',
    navLabel: 'Revision',
    navGroup: 'Study',
    render: () =>
      createPlaceholderScreen({
        title: 'Revision',
        eyebrow: 'Spaced review',
        purpose:
          'Review topics when they are due, rate the recall, and let the schedule adapt.',
        emptyTitle: 'Your revision queue will live here',
        emptyDescription:
          'The scheduling engine and its 1/3/7/14-day intervals exist in the foundation. The review queue interface arrives in a later phase.',
        features: [
          { title: 'Due queue', description: 'Only the topics and cards due today.' },
          { title: 'Recall ratings', description: 'Difficult, okay and easy adjust the next interval.' },
          { title: 'Revision history', description: 'A record of every review event.' }
        ]
      })
  },
  {
    path: '/flashcards',
    title: 'Flashcards',
    icon: 'cards',
    navLabel: 'Flashcards',
    navGroup: 'Study',
    render: () =>
      createPlaceholderScreen({
        title: 'Flashcards',
        eyebrow: 'Active recall',
        purpose:
          'Write cards against chapters, review them on a spaced schedule, and keep the ones that stick.',
        emptyTitle: 'No cards can be created yet',
        emptyDescription:
          'Flashcard authoring and review are planned for Phase 3. This screen will become your card library and review session.',
        features: [
          { title: 'Front/back authoring', description: 'Cards kept close to their chapter.' },
          { title: 'Spaced review', description: 'Due cards scheduled independently.' },
          { title: 'Suspend controls', description: 'Pause a card without deleting it.' }
        ]
      })
  },
  {
    path: '/practice',
    title: 'Practice',
    icon: 'clipboard',
    navLabel: 'Practice',
    navGroup: 'Study',
    render: () =>
      createPlaceholderScreen({
        title: 'Practice',
        eyebrow: 'Test yourself',
        purpose:
          'Work through multiple-choice, true/false, short-answer and long-answer questions by topic.',
        emptyTitle: 'Practice testing is planned for Phase 4',
        emptyDescription:
          'Question authoring and practice sessions are not built yet. Attempt data will be recorded locally when they arrive.',
        features: [
          { title: 'Mixed question types', description: 'Four question formats, one practice flow.' },
          { title: 'Attempt history', description: 'Every attempt stored for later analysis.' },
          { title: 'Explanations', description: 'Learn from the answer, not just the score.' }
        ]
      })
  },
  {
    path: '/mistakes',
    title: 'Mistakes',
    icon: 'alert-triangle',
    navLabel: 'Mistakes',
    navGroup: 'Study',
    render: () =>
      createPlaceholderScreen({
        title: 'Mistake notebook',
        eyebrow: 'Learn from errors',
        purpose:
          'Collect wrong answers and shaky topics so they can be revisited deliberately.',
        emptyTitle: 'Your mistake notebook starts empty',
        emptyDescription:
          'Mistake capture will build on practice attempts in a later phase. There are no entries to show yet.',
        features: [
          { title: 'Automatic capture', description: 'Attempts become reviewable mistakes.' },
          { title: 'Notes and retries', description: 'Record why an answer went wrong.' },
          { title: 'Resolve mistakes', description: 'Mark an item as understood after review.' }
        ]
      })
  },
  {
    path: '/focus',
    title: 'Focus',
    icon: 'timer',
    navLabel: 'Focus',
    navGroup: 'Study',
    render: renderFocus
  },
  {
    path: '/analytics',
    title: 'Analytics',
    icon: 'chart',
    navLabel: 'Analytics',
    navGroup: 'Study',
    render: () =>
      createPlaceholderScreen({
        title: 'Analytics',
        eyebrow: 'Understand progress',
        purpose:
          'See honest, local-only summaries of coverage, revision consistency and practice accuracy.',
        emptyTitle: 'There is not enough activity to analyse yet',
        emptyDescription:
          'Analytics will appear after study sessions, reviews and attempts exist. No sample data is shown in this foundation build.',
        features: [
          { title: 'Syllabus coverage', description: 'Progress by subject and chapter.' },
          { title: 'Revision consistency', description: 'A realistic review-load trend.' },
          { title: 'Practice accuracy', description: 'Accuracy by topic and question type.' }
        ]
      })
  },
  {
    path: '/settings',
    title: 'Settings',
    icon: 'sliders',
    navLabel: 'Settings',
    navGroup: 'System',
    render: renderSettings
  }
];

export const NOT_FOUND_TITLE = 'Page not found';

export const NAV_GROUPS: Array<{ label: NavGroupName; routes: AppRoute[] }> = [
  'Overview',
  'Study',
  'System'
].map((label) => ({
  label: label as NavGroupName,
  routes: ROUTES.filter((route) => route.navGroup === label)
}));
