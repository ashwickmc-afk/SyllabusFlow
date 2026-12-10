import { getRepositories } from '../data';
import type { Repositories } from '../data/repositories';
import { formatLocalDate, daysBetweenLocalDates, todayLocalDate } from '../domain/dates';
import {
  createExam,
  createSubject,
  getSyllabusOverview,
  updateExam,
  updateSubject,
  type ExamGroup,
  type SubjectProgress
} from '../services/academic';
import type { Exam, Subject } from '../types/models';
import type { ScreenResult } from '../routes';
import {
  createBadge,
  createButton,
  createButtonLink,
  createEmptyState,
  createProgress,
  showToast
} from '../ui/components';
import { confirmAndDelete } from '../ui/delete-confirm';
import { h } from '../ui/dom';
import { openFormDialog } from '../ui/form-dialog';
import { createPage } from '../ui/page';

function subjectHref(subject: Subject): string {
  return `#/subjects/${encodeURIComponent(subject.id)}`;
}

function examCountdown(exam: Exam, today: string): string | null {
  if (!exam.examDate) return null;
  const days = daysBetweenLocalDates(today, exam.examDate);
  if (days === 0) return 'Exam today';
  if (days === 1) return 'Exam tomorrow';
  if (days > 1) return `${days} days to go`;
  return 'Exam date passed';
}

function createSubjectCard(
  repositories: Repositories,
  progress: SubjectProgress,
  refresh: () => Promise<void>
): HTMLElement {
  const { subject } = progress;
  const colorMark = h('span', { class: 'subject-card__mark', attrs: { 'aria-hidden': 'true' } });
  if (subject.color) colorMark.style.background = subject.color;

  const heading = h('h3', { class: 'subject-card__title' });
  heading.append(
    h('a', {
      class: 'subject-card__link',
      text: subject.name,
      attrs: { href: subjectHref(subject) }
    })
  );

  const description = subject.description
    ? h('p', { class: 'subject-card__description', text: subject.description })
    : null;

  const meta = h(
    'p',
    { class: 'subject-card__meta' },
    h('span', { text: `${progress.chapterCount} chapter${progress.chapterCount === 1 ? '' : 's'}` }),
    h('span', { attrs: { 'aria-hidden': 'true' }, text: '\u00B7' }),
    h('span', { text: `${progress.topicCount} topic${progress.topicCount === 1 ? '' : 's'}` }),
    progress.dueReviews > 0
      ? h('span', { class: 'subject-card__due', text: `${progress.dueReviews} due today` })
      : null
  );

  const edit = createButton({
    label: 'Edit',
    variant: 'ghost',
    icon: 'pencil',
    ariaLabel: `Edit ${subject.name}`,
    onClick: () => void editSubject(repositories, subject, refresh)
  });
  const remove = createButton({
    label: 'Delete',
    variant: 'danger-ghost',
    icon: 'trash',
    ariaLabel: `Delete ${subject.name}`,
    onClick: () => void removeRecord(repositories, 'subject', subject.id, refresh)
  });

  return h(
    'article',
    { class: 'subject-card' },
    h(
      'div',
      { class: 'subject-card__header' },
      colorMark,
      heading,
      createBadge(`${progress.completionPercent}%`, progress.completionPercent === 100 ? 'sage' : 'outline')
    ),
    description,
    meta,
    createProgress({
      value: progress.completedTopics,
      max: Math.max(progress.topicCount, 1),
      label: 'Topics completed',
      valueText: `${progress.completedTopics} of ${progress.topicCount}`
    }),
    h('div', { class: 'subject-card__actions' }, edit, remove)
  );
}

function createExamSection(
  repositories: Repositories,
  group: ExamGroup,
  today: string,
  refresh: () => Promise<void>
): HTMLElement {
  const { exam } = group;
  const countdown = examCountdown(exam, today);

  const heading = h('h2', { class: 'exam-block__title' });
  heading.append(
    h('span', { text: exam.name })
  );

  const metaParts: HTMLElement[] = [];
  if (exam.examDate) {
    metaParts.push(h('span', { text: formatLocalDate(exam.examDate) }));
    if (countdown) {
      metaParts.push(
        h('span', { class: countdown === 'Exam date passed' ? 'exam-block__meta-muted' : 'exam-block__meta-accent', text: countdown })
      );
    }
  }
  metaParts.push(
    h('span', {
      text: `${group.subjects.length} subject${group.subjects.length === 1 ? '' : 's'} \u00B7 ${group.topicCount} topic${group.topicCount === 1 ? '' : 's'}`
    })
  );
  const meta = h('p', { class: 'exam-block__meta' }, ...metaParts);

  const addSubject = createButton({
    label: 'Add subject',
    variant: 'primary',
    icon: 'plus',
    ariaLabel: `Add a subject to ${exam.name}`,
    onClick: () => void createSubjectFlow(repositories, exam, refresh)
  });
  const edit = createButton({
    label: 'Edit exam',
    variant: 'ghost',
    icon: 'pencil',
    ariaLabel: `Edit ${exam.name}`,
    onClick: () => void editExam(repositories, exam, refresh)
  });
  const remove = createButton({
    label: 'Delete',
    variant: 'danger-ghost',
    icon: 'trash',
    ariaLabel: `Delete ${exam.name}`,
    onClick: () => void removeRecord(repositories, 'exam', exam.id, refresh)
  });

  const body =
    group.subjects.length > 0
      ? h(
          'div',
          { class: 'subject-grid' },
          ...group.subjects.map((progress) => createSubjectCard(repositories, progress, refresh))
        )
      : h(
          'div',
          { class: 'exam-block__empty' },
          h('p', {
            text: 'No subjects yet. Add the subjects that sit under this exam, then build chapters and topics inside each one.'
          }),
          addSubject
        );

  return h(
    'section',
    { class: 'exam-block' },
    h(
      'header',
      { class: 'exam-block__header' },
      h(
        'div',
        { class: 'exam-block__heading' },
        h('p', { class: 'eyebrow', text: 'Exam' }),
        heading,
        meta
      ),
      h('div', { class: 'exam-block__actions' }, addSubject, edit, remove)
    ),
    body
  );
}

async function removeRecord(
  repositories: Repositories,
  kind: 'exam' | 'subject',
  id: string,
  refresh: () => Promise<void>
): Promise<void> {
  const outcome = await confirmAndDelete(repositories, kind, id);
  // Refresh after a delete or when the row was stale. On cancel keep the DOM
  // (and the focus restored by <dialog>) exactly as it was.
  if (outcome === 'deleted' || outcome === 'missing') await refresh();
}

async function editExam(
  repositories: Repositories,
  exam: Exam,
  refresh: () => Promise<void>
): Promise<void> {
  const saved = await openFormDialog({
    title: 'Edit exam',
    description: 'Rename it, change the date, or leave the date blank if it is not fixed yet.',
    submitLabel: 'Save exam',
    fields: [
      { name: 'name', label: 'Exam name', type: 'text', value: exam.name, required: true, maxLength: 120, autocomplete: 'off' },
      { name: 'examDate', label: 'Exam date', type: 'date', value: exam.examDate ?? '' },
      { name: 'description', label: 'Description', type: 'textarea', value: exam.description ?? '', maxLength: 2_000 }
    ],
    onSubmit: async (values) => {
      const result = await updateExam(repositories, exam.id, {
        name: values.name ?? '',
        examDate: values.examDate ?? '',
        description: values.description ?? ''
      });
      return result.ok
        ? { ok: true }
        : { ok: false, errors: result.errors, message: result.message };
    }
  });
  if (!saved) return;
  await refresh();
  showToast('Exam updated.', 'success');
}

async function createExamFlow(
  repositories: Repositories,
  refresh: () => Promise<void>
): Promise<void> {
  const saved = await openFormDialog({
    title: 'New exam',
    description:
      'Start with the exam you are preparing for. Subjects, chapters and topics will sit underneath it.',
    submitLabel: 'Create exam',
    fields: [
      { name: 'name', label: 'Exam name', type: 'text', required: true, maxLength: 120, placeholder: 'e.g. Term 2 finals', autocomplete: 'off' },
      { name: 'examDate', label: 'Exam date', type: 'date', hint: 'Optional. You can set or change this later.' },
      { name: 'description', label: 'Description', type: 'textarea', maxLength: 2_000 }
    ],
    onSubmit: async (values) => {
      const result = await createExam(repositories, {
        name: values.name ?? '',
        examDate: values.examDate,
        description: values.description
      });
      return result.ok
        ? { ok: true }
        : { ok: false, errors: result.errors, message: result.message };
    }
  });
  if (!saved) return;
  await refresh();
  showToast('Exam created.', 'success');
}

async function createSubjectFlow(
  repositories: Repositories,
  exam: Exam,
  refresh: () => Promise<void>
): Promise<void> {
  const saved = await openFormDialog({
    title: `Add a subject to ${exam.name}`,
    description: 'Subjects hold chapters, topics and revision state.',
    submitLabel: 'Add subject',
    fields: [
      { name: 'name', label: 'Subject name', type: 'text', required: true, maxLength: 120, placeholder: 'e.g. Biology', autocomplete: 'off' },
      { name: 'description', label: 'Description', type: 'textarea', maxLength: 2_000 },
      { name: 'color', label: 'Colour', type: 'text', maxLength: 7, placeholder: '#1d5b47', hint: 'Optional six-digit hex colour used as a marker.' },
      { name: 'targetMinutesPerWeek', label: 'Weekly study target (minutes)', type: 'number', min: 0, max: 10_080, step: 15, hint: 'Optional. Between 0 and 10,080 minutes.' }
    ],
    onSubmit: async (values) => {
      const target = parseTargetMinutes(values.targetMinutesPerWeek ?? '');
      if (target === 'invalid') {
        return {
          ok: false,
          errors: { targetMinutesPerWeek: ['Enter a whole number of minutes between 0 and 10,080.'] }
        };
      }
      const result = await createSubject(repositories, {
        examId: exam.id,
        name: values.name ?? '',
        description: values.description,
        color: values.color,
        targetMinutesPerWeek: target === null ? undefined : target
      });
      return result.ok
        ? { ok: true }
        : { ok: false, errors: result.errors, message: result.message };
    }
  });
  if (!saved) return;
  await refresh();
  showToast('Subject added.', 'success');
}

async function editSubject(
  repositories: Repositories,
  subject: Subject,
  refresh: () => Promise<void>
): Promise<void> {
  const saved = await openFormDialog({
    title: 'Edit subject',
    submitLabel: 'Save subject',
    fields: [
      { name: 'name', label: 'Subject name', type: 'text', value: subject.name, required: true, maxLength: 120, autocomplete: 'off' },
      { name: 'description', label: 'Description', type: 'textarea', value: subject.description ?? '', maxLength: 2_000 },
      { name: 'color', label: 'Colour', type: 'text', value: subject.color ?? '', maxLength: 7, placeholder: '#1d5b47', hint: 'Leave blank to remove the colour marker.' },
      {
        name: 'targetMinutesPerWeek',
        label: 'Weekly study target (minutes)',
        type: 'number',
        value: subject.targetMinutesPerWeek !== undefined ? String(subject.targetMinutesPerWeek) : '',
        min: 0,
        max: 10_080,
        step: 15
      }
    ],
    onSubmit: async (values) => {
      const target = parseTargetMinutes(values.targetMinutesPerWeek ?? '');
      if (target === 'invalid') {
        return {
          ok: false,
          errors: { targetMinutesPerWeek: ['Enter a whole number of minutes between 0 and 10,080.'] }
        };
      }
      const result = await updateSubject(repositories, subject.id, {
        name: values.name ?? '',
        description: values.description ?? '',
        color: values.color ?? '',
        targetMinutesPerWeek: target
      });
      return result.ok
        ? { ok: true }
        : { ok: false, errors: result.errors, message: result.message };
    }
  });
  if (!saved) return;
  await refresh();
  showToast('Subject updated.', 'success');
}

function parseTargetMinutes(raw: string): number | undefined | null | 'invalid' {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0 || value > 10_080) return 'invalid';
  return value;
}

export async function renderSyllabus(): Promise<ScreenResult> {
  const repositories = await getRepositories();
  const summary = h('div', { class: 'syllabus-summary' });
  const list = h('div', { class: 'syllabus-list', attrs: { tabindex: -1 } });

  async function refresh(): Promise<void> {
    let groups: ExamGroup[];
    try {
      groups = await getSyllabusOverview(repositories, todayLocalDate());
    } catch (error) {
      console.error('Could not load the syllabus.', error);
      list.replaceChildren(
        h('p', { class: 'callout callout--danger', text: 'The syllabus could not be read from this browser.' })
      );
      summary.replaceChildren();
      return;
    }

    const examCount = groups.length;
    const subjectCount = groups.reduce((total, group) => total + group.subjects.length, 0);
    const topicCount = groups.reduce((total, group) => total + group.topicCount, 0);
    const completed = groups.reduce((total, group) => total + group.completedTopics, 0);

    if (examCount > 0) {
      summary.replaceChildren(
        h(
          'div',
          { class: 'syllabus-summary__facts' },
          h('p', { class: 'syllabus-summary__count', text: String(examCount) }),
          h('p', { text: `exam${examCount === 1 ? '' : 's'} \u00B7 ${subjectCount} subject${subjectCount === 1 ? '' : 's'} \u00B7 ${topicCount} topic${topicCount === 1 ? '' : 's'}` })
        ),
        h(
          'div',
          { class: 'syllabus-summary__progress' },
          createProgress({
            value: completed,
            max: Math.max(topicCount, 1),
            label: 'Overall topic completion',
            valueText: `${completed} of ${topicCount}`
          })
        )
      );
    } else {
      summary.replaceChildren();
    }

    if (groups.length === 0) {
      list.replaceChildren(
        createEmptyState({
          icon: 'book',
          title: 'Your syllabus starts with an exam',
          description:
            'Create the exam you are preparing for, add its subjects, then fill in chapters and topics. Everything is stored locally in this browser.',
          headingLevel: 2,
          actions: [
            createButton({
              label: 'Create your first exam',
              variant: 'primary',
              icon: 'plus',
              onClick: () => void createExamFlow(repositories, refresh)
            }),
            createButtonLink({
              label: 'Restore a backup',
              href: '#/settings',
              variant: 'secondary',
              icon: 'upload'
            })
          ]
        })
      );
      return;
    }

    const today = todayLocalDate();
    list.replaceChildren(
      ...groups.map((group) => createExamSection(repositories, group, today, refresh))
    );
  }

  await refresh();

  const createButtonHeader = createButton({
    label: 'New exam',
    variant: 'primary',
    icon: 'plus',
    onClick: () => void createExamFlow(repositories, refresh)
  });

  return {
    title: 'Syllabus',
    element: createPage({
      eyebrow: 'Study structure',
      title: 'Syllabus',
      subtitle:
        'Your exams, subjects, chapters and topics. Progress is calculated from the topic statuses you set.',
      actions: [createButtonHeader],
      children: [summary, list],
      className: 'syllabus-page'
    })
  };
}
