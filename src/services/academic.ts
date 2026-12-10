import type { Repositories } from '../data/repositories';
import { ValidationError, type FieldErrors } from '../domain/validation';
import { countDueReviews, safePercent } from '../domain/summary';
import type { Chapter, Exam, Flashcard, PracticeAttempt, PracticeQuestion, ReviewEvent, StudySession, StudyTask, Subject, Topic } from '../types/models';
import type { TopicStatus } from '../types/constants';

/**
 * Academic (syllabus) services.
 *
 * The UI never touches repositories directly for this module. Every mutation
 * goes through one of these functions, which:
 * - normalises user input (trimmed names, empty optionals removed),
 * - checks name uniqueness within the relevant parent,
 * - delegates record/reference validation to the repositories,
 * - returns a field-keyed result the forms can render without throwing.
 */

export type AcademicFailure = {
  ok: false;
  message: string;
  errors: FieldErrors;
};

export type AcademicResult<T> = { ok: true; value: T } | AcademicFailure;

function failure(errors: FieldErrors, message = 'Please correct the highlighted fields.'): AcademicFailure {
  return { ok: false, errors, message };
}

function fromError(error: unknown, fallback: string): AcademicFailure {
  if (error instanceof ValidationError) {
    return { ok: false, errors: error.errors, message: error.message };
  }
  return {
    ok: false,
    errors: {},
    message: error instanceof Error ? error.message : fallback
  };
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

function hasNameConflict(
  records: readonly { id: string; name: string }[],
  name: string,
  exceptId?: string
): boolean {
  return records.some((record) => record.id !== exceptId && sameName(record.name, name));
}

function cleanOptional(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function sortByName<T extends { name: string }>(records: T[]): T[] {
  return records.sort((a, b) => a.name.localeCompare(b.name));
}

/* Exams ------------------------------------------------------------------ */

export interface ExamInput {
  name: string;
  examDate?: string;
  description?: string;
}

export interface ExamPatch {
  name?: string;
  examDate?: string | null;
  description?: string | null;
  isArchived?: boolean;
}

export async function listExams(repositories: Repositories): Promise<Exam[]> {
  const exams = await repositories.exams.getAll();
  return exams.sort(
    (a, b) =>
      (a.examDate ?? '9999-12-31').localeCompare(b.examDate ?? '9999-12-31') ||
      a.name.localeCompare(b.name)
  );
}

export async function createExam(
  repositories: Repositories,
  input: ExamInput
): Promise<AcademicResult<Exam>> {
  const name = input.name.trim();
  const errors: FieldErrors = {};
  if (name.length === 0) errors.name = ['Enter an exam name.'];
  else if (name.length > 120) errors.name = ['Use 120 characters or fewer.'];
  else if (hasNameConflict(await repositories.exams.getAll(), name)) {
    errors.name = ['An exam with this name already exists.'];
  }
  if (Object.keys(errors).length > 0) return failure(errors);

  try {
    const value = await repositories.exams.create({
      name,
      ...(cleanOptional(input.description) ? { description: cleanOptional(input.description) } : {}),
      ...(cleanOptional(input.examDate) ? { examDate: cleanOptional(input.examDate) } : {})
    });
    return { ok: true, value };
  } catch (error) {
    return fromError(error, 'The exam could not be saved.');
  }
}

export async function updateExam(
  repositories: Repositories,
  id: string,
  patch: ExamPatch
): Promise<AcademicResult<Exam>> {
  const existing = await repositories.exams.get(id);
  if (!existing) return failure({}, 'That exam no longer exists.');

  const next: Record<string, unknown> = { ...existing };
  const errors: FieldErrors = {};

  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (name.length === 0) errors.name = ['Enter an exam name.'];
    else if (name.length > 120) errors.name = ['Use 120 characters or fewer.'];
    else if (hasNameConflict(await repositories.exams.getAll(), name, id)) {
      errors.name = ['An exam with this name already exists.'];
    } else next.name = name;
  }
  if (Object.keys(errors).length > 0) return failure(errors);

  if (patch.examDate !== undefined) {
    const examDate = cleanOptional(patch.examDate ?? undefined);
    if (examDate) next.examDate = examDate;
    else delete next.examDate;
  }
  if (patch.description !== undefined) {
    const description = cleanOptional(patch.description ?? undefined);
    if (description) next.description = description;
    else delete next.description;
  }
  if (patch.isArchived !== undefined) next.isArchived = patch.isArchived;
  next.updatedAt = new Date().toISOString();

  try {
    const value = await repositories.exams.put(next as unknown as Exam);
    return { ok: true, value };
  } catch (error) {
    return fromError(error, 'The exam could not be updated.');
  }
}

/* Subjects --------------------------------------------------------------- */

export interface SubjectInput {
  examId: string;
  name: string;
  description?: string;
  color?: string;
  targetMinutesPerWeek?: number;
}

export interface SubjectPatch {
  name?: string;
  description?: string | null;
  color?: string | null;
  targetMinutesPerWeek?: number | null;
  examId?: string;
}

export async function listSubjects(
  repositories: Repositories,
  examId?: string
): Promise<Subject[]> {
  const subjects = examId
    ? await repositories.subjects.listBy('examId', examId)
    : await repositories.subjects.getAll();
  return sortByName(subjects);
}

export async function createSubject(
  repositories: Repositories,
  input: SubjectInput
): Promise<AcademicResult<Subject>> {
  const exam = await repositories.exams.get(input.examId);
  if (!exam) {
    return failure({ examId: ['Choose an existing exam.'] }, 'That exam no longer exists.');
  }

  const name = input.name.trim();
  const errors: FieldErrors = {};
  if (name.length === 0) errors.name = ['Enter a subject name.'];
  else if (name.length > 120) errors.name = ['Use 120 characters or fewer.'];
  else {
    const siblings = await repositories.subjects.listBy('examId', input.examId);
    if (hasNameConflict(siblings, name)) {
      errors.name = ['This exam already has a subject with that name.'];
    }
  }
  if (Object.keys(errors).length > 0) return failure(errors);

  try {
    const value = await repositories.subjects.create({
      examId: input.examId,
      name,
      ...(cleanOptional(input.description) ? { description: cleanOptional(input.description) } : {}),
      ...(cleanOptional(input.color) ? { color: cleanOptional(input.color) } : {}),
      ...(input.targetMinutesPerWeek !== undefined
        ? { targetMinutesPerWeek: input.targetMinutesPerWeek }
        : {})
    });
    return { ok: true, value };
  } catch (error) {
    return fromError(error, 'The subject could not be saved.');
  }
}

export async function updateSubject(
  repositories: Repositories,
  id: string,
  patch: SubjectPatch
): Promise<AcademicResult<Subject>> {
  const existing = await repositories.subjects.get(id);
  if (!existing) return failure({}, 'That subject no longer exists.');

  const targetExamId = patch.examId ?? existing.examId;
  const movingExam = patch.examId !== undefined && patch.examId !== existing.examId;
  if (movingExam) {
    const targetExam = await repositories.exams.get(targetExamId);
    if (!targetExam) {
      return failure({ examId: ['Choose an existing exam.'] }, 'That exam no longer exists.');
    }
  }

  const errors: FieldErrors = {};
  let nextName: string | undefined;

  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (name.length === 0) errors.name = ['Enter a subject name.'];
    else if (name.length > 120) errors.name = ['Use 120 characters or fewer.'];
    else nextName = name;
  }
  if (Object.keys(errors).length > 0) return failure(errors);

  // Duplicate names are scoped to the exam the subject will live in after the
  // update, so a rename or a move into another exam cannot collide silently.
  if (patch.name !== undefined || movingExam) {
    const siblings = await repositories.subjects.listBy('examId', targetExamId);
    if (hasNameConflict(siblings, nextName ?? existing.name, id)) {
      return failure({ name: ['This exam already has a subject with that name.'] });
    }
  }

  const next: Record<string, unknown> = { ...existing };
  if (nextName !== undefined) next.name = nextName;

  if (patch.description !== undefined) {
    const description = cleanOptional(patch.description ?? undefined);
    if (description) next.description = description;
    else delete next.description;
  }
  if (patch.color !== undefined) {
    const color = cleanOptional(patch.color ?? undefined);
    if (color) next.color = color;
    else delete next.color;
  }
  if (patch.targetMinutesPerWeek !== undefined) {
    if (patch.targetMinutesPerWeek === null) delete next.targetMinutesPerWeek;
    else next.targetMinutesPerWeek = patch.targetMinutesPerWeek;
  }
  if (patch.examId !== undefined) next.examId = patch.examId;
  next.updatedAt = new Date().toISOString();

  try {
    const value = await repositories.subjects.put(next as unknown as Subject);
    return { ok: true, value };
  } catch (error) {
    return fromError(error, 'The subject could not be updated.');
  }
}

/* Chapters --------------------------------------------------------------- */

export interface ChapterInput {
  subjectId: string;
  name: string;
  description?: string;
}

export interface ChapterPatch {
  name?: string;
  description?: string | null;
}

export async function listChapters(
  repositories: Repositories,
  subjectId: string
): Promise<Chapter[]> {
  const chapters = await repositories.chapters.listBy('subjectId', subjectId);
  return chapters.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

export async function createChapter(
  repositories: Repositories,
  input: ChapterInput
): Promise<AcademicResult<Chapter>> {
  const subject = await repositories.subjects.get(input.subjectId);
  if (!subject) {
    return failure({ subjectId: ['Choose an existing subject.'] }, 'That subject no longer exists.');
  }

  const name = input.name.trim();
  const errors: FieldErrors = {};
  const siblings = await repositories.chapters.listBy('subjectId', input.subjectId);

  if (name.length === 0) errors.name = ['Enter a chapter name.'];
  else if (name.length > 160) errors.name = ['Use 160 characters or fewer.'];
  else if (hasNameConflict(siblings, name)) {
    errors.name = ['This subject already has a chapter with that name.'];
  }
  if (Object.keys(errors).length > 0) return failure(errors);

  const position = siblings.reduce((max, chapter) => Math.max(max, chapter.position + 1), 0);
  try {
    const value = await repositories.chapters.create({
      subjectId: input.subjectId,
      name,
      position,
      ...(cleanOptional(input.description) ? { description: cleanOptional(input.description) } : {})
    });
    return { ok: true, value };
  } catch (error) {
    return fromError(error, 'The chapter could not be saved.');
  }
}

export async function updateChapter(
  repositories: Repositories,
  id: string,
  patch: ChapterPatch
): Promise<AcademicResult<Chapter>> {
  const existing = await repositories.chapters.get(id);
  if (!existing) return failure({}, 'That chapter no longer exists.');

  const next: Record<string, unknown> = { ...existing };
  const errors: FieldErrors = {};

  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (name.length === 0) errors.name = ['Enter a chapter name.'];
    else if (name.length > 160) errors.name = ['Use 160 characters or fewer.'];
    else {
      const siblings = await repositories.chapters.listBy('subjectId', existing.subjectId);
      if (hasNameConflict(siblings, name, id)) {
        errors.name = ['This subject already has a chapter with that name.'];
      } else next.name = name;
    }
  }
  if (Object.keys(errors).length > 0) return failure(errors);

  if (patch.description !== undefined) {
    const description = cleanOptional(patch.description ?? undefined);
    if (description) next.description = description;
    else delete next.description;
  }
  next.updatedAt = new Date().toISOString();

  try {
    const value = await repositories.chapters.put(next as unknown as Chapter);
    return { ok: true, value };
  } catch (error) {
    return fromError(error, 'The chapter could not be updated.');
  }
}

/* Topics ----------------------------------------------------------------- */

export interface TopicInput {
  chapterId: string;
  name: string;
  status?: TopicStatus;
  notes?: string;
  difficulty?: number;
}

export interface TopicPatch {
  name?: string;
  status?: TopicStatus;
  notes?: string | null;
  difficulty?: number | null;
}

export async function listTopics(
  repositories: Repositories,
  chapterId: string
): Promise<Topic[]> {
  const topics = await repositories.topics.listBy('chapterId', chapterId);
  return sortByName(topics);
}

export async function createTopic(
  repositories: Repositories,
  input: TopicInput
): Promise<AcademicResult<Topic>> {
  const chapter = await repositories.chapters.get(input.chapterId);
  if (!chapter) return failure({ chapterId: ['Choose an existing chapter.'] });

  const name = input.name.trim();
  const errors: FieldErrors = {};
  if (name.length === 0) errors.name = ['Enter a topic name.'];
  else if (name.length > 200) errors.name = ['Use 200 characters or fewer.'];
  else {
    const siblings = await repositories.topics.listBy('chapterId', chapter.id);
    if (hasNameConflict(siblings, name)) {
      errors.name = ['This chapter already has a topic with that name.'];
    }
  }
  if (Object.keys(errors).length > 0) return failure(errors);

  try {
    const value = await repositories.topics.create({
      chapterId: chapter.id,
      subjectId: chapter.subjectId,
      name,
      status: input.status ?? 'not_started',
      reviewStage: 0,
      ...(cleanOptional(input.notes) ? { notes: cleanOptional(input.notes) } : {}),
      ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {})
    });
    return { ok: true, value };
  } catch (error) {
    return fromError(error, 'The topic could not be saved.');
  }
}

export async function updateTopic(
  repositories: Repositories,
  id: string,
  patch: TopicPatch
): Promise<AcademicResult<Topic>> {
  const existing = await repositories.topics.get(id);
  if (!existing) return failure({}, 'That topic no longer exists.');

  const next: Record<string, unknown> = { ...existing };
  const errors: FieldErrors = {};

  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (name.length === 0) errors.name = ['Enter a topic name.'];
    else if (name.length > 200) errors.name = ['Use 200 characters or fewer.'];
    else {
      const siblings = await repositories.topics.listBy('chapterId', existing.chapterId);
      if (hasNameConflict(siblings, name, id)) {
        errors.name = ['This chapter already has a topic with that name.'];
      } else next.name = name;
    }
  }
  if (Object.keys(errors).length > 0) return failure(errors);

  if (patch.status !== undefined) next.status = patch.status;
  if (patch.notes !== undefined) {
    const notes = cleanOptional(patch.notes ?? undefined);
    if (notes) next.notes = notes;
    else delete next.notes;
  }
  if (patch.difficulty !== undefined) {
    if (patch.difficulty === null) delete next.difficulty;
    else next.difficulty = patch.difficulty;
  }
  next.updatedAt = new Date().toISOString();

  try {
    const value = await repositories.topics.put(next as unknown as Topic);
    return { ok: true, value };
  } catch (error) {
    return fromError(error, 'The topic could not be updated.');
  }
}

/* Delete impact and removal ---------------------------------------------- */

export type AcademicEntityKind = 'exam' | 'subject' | 'chapter' | 'topic';

export interface DeleteImpact {
  kind: AcademicEntityKind;
  id: string;
  label: string;
  exams: number;
  subjects: number;
  chapters: number;
  topics: number;
  studyTasks: number;
  studySessions: number;
  flashcards: number;
  practiceQuestions: number;
  practiceAttempts: number;
  reviewEvents: number;
  total: number;
}

interface Graph {
  exams: Exam[];
  subjects: Subject[];
  chapters: Chapter[];
  topics: Topic[];
  studyTasks: StudyTask[];
  studySessions: StudySession[];
  flashcards: Flashcard[];
  practiceQuestions: PracticeQuestion[];
  practiceAttempts: PracticeAttempt[];
  reviewEvents: ReviewEvent[];
}

async function loadGraph(repositories: Repositories): Promise<Graph> {
  const [exams, subjects, chapters, topics, studyTasks, studySessions, flashcards, practiceQuestions, practiceAttempts, reviewEvents] =
    await Promise.all([
      repositories.exams.getAll(),
      repositories.subjects.getAll(),
      repositories.chapters.getAll(),
      repositories.topics.getAll(),
      repositories.studyTasks.getAll(),
      repositories.studySessions.getAll(),
      repositories.flashcards.getAll(),
      repositories.practiceQuestions.getAll(),
      repositories.practiceAttempts.getAll(),
      repositories.reviewEvents.getAll()
    ]);
  return {
    exams,
    subjects,
    chapters,
    topics,
    studyTasks,
    studySessions,
    flashcards,
    practiceQuestions,
    practiceAttempts,
    reviewEvents
  };
}

/**
 * Counts everything that would be removed by the repository cascade. This is a
 * read-only snapshot used for confirmation copy; the delete itself is atomic
 * and re-checks existence inside its own transaction.
 */
export async function getDeleteImpact(
  repositories: Repositories,
  kind: AcademicEntityKind,
  id: string
): Promise<DeleteImpact | null> {
  const graph = await loadGraph(repositories);

  let subjectIds = new Set<string>();
  let chapterIds = new Set<string>();
  let topicIds = new Set<string>();
  let flashcardIds = new Set<string>();
  let questionIds = new Set<string>();
  let label = '';

  if (kind === 'exam') {
    const exam = graph.exams.find((item) => item.id === id);
    if (!exam) return null;
    label = exam.name;
    subjectIds = new Set(graph.subjects.filter((subject) => subject.examId === id).map((s) => s.id));
    chapterIds = new Set(
      graph.chapters.filter((chapter) => subjectIds.has(chapter.subjectId)).map((c) => c.id)
    );
  } else if (kind === 'subject') {
    const subject = graph.subjects.find((item) => item.id === id);
    if (!subject) return null;
    label = subject.name;
    subjectIds = new Set([id]);
    chapterIds = new Set(
      graph.chapters.filter((chapter) => chapter.subjectId === id).map((chapter) => chapter.id)
    );
  } else if (kind === 'chapter') {
    const chapter = graph.chapters.find((item) => item.id === id);
    if (!chapter) return null;
    label = chapter.name;
    chapterIds = new Set([id]);
  } else {
    const topic = graph.topics.find((item) => item.id === id);
    if (!topic) return null;
    label = topic.name;
    topicIds = new Set([id]);
  }

  if (kind === 'exam' || kind === 'subject' || kind === 'chapter') {
    topicIds = new Set(
      graph.topics
        .filter(
          (topic) =>
            topicIds.has(topic.id) ||
            chapterIds.has(topic.chapterId) ||
            (subjectIds.size > 0 && subjectIds.has(topic.subjectId))
        )
        .map((topic) => topic.id)
    );
    flashcardIds = new Set(
      graph.flashcards
        .filter((card) => chapterIds.has(card.chapterId) || subjectIds.has(card.subjectId))
        .map((card) => card.id)
    );
    questionIds = new Set(
      graph.practiceQuestions
        .filter(
          (question) =>
            chapterIds.has(question.chapterId) || subjectIds.has(question.subjectId)
        )
        .map((question) => question.id)
    );
  }

  const studyTasks = graph.studyTasks.filter(
    (task) =>
      (task.subjectId !== undefined && subjectIds.has(task.subjectId)) ||
      (task.topicId !== undefined && topicIds.has(task.topicId))
  );
  const studySessions = graph.studySessions.filter(
    (session) =>
      (session.subjectId !== undefined && subjectIds.has(session.subjectId)) ||
      (session.topicId !== undefined && topicIds.has(session.topicId))
  );
  const practiceAttempts = graph.practiceAttempts.filter((attempt) =>
    questionIds.has(attempt.questionId)
  );
  const reviewEvents = graph.reviewEvents.filter(
    (event) =>
      (event.entityType === 'topic' && topicIds.has(event.entityId)) ||
      (event.entityType === 'flashcard' && flashcardIds.has(event.entityId))
  );

  const impact: DeleteImpact = {
    kind,
    id,
    label,
    exams: kind === 'exam' ? 1 : 0,
    subjects: subjectIds.size,
    chapters: chapterIds.size,
    topics: topicIds.size,
    studyTasks: studyTasks.length,
    studySessions: studySessions.length,
    flashcards: flashcardIds.size,
    practiceQuestions: questionIds.size,
    practiceAttempts: practiceAttempts.length,
    reviewEvents: reviewEvents.length,
    total: 0
  };
  impact.total =
    impact.exams +
    impact.subjects +
    impact.chapters +
    impact.topics +
    impact.studyTasks +
    impact.studySessions +
    impact.flashcards +
    impact.practiceQuestions +
    impact.practiceAttempts +
    impact.reviewEvents;
  return impact;
}

export async function deleteEntity(
  repositories: Repositories,
  kind: AcademicEntityKind,
  id: string
): Promise<AcademicResult<boolean>> {
  try {
    const repository =
      kind === 'exam'
        ? repositories.exams
        : kind === 'subject'
          ? repositories.subjects
          : kind === 'chapter'
            ? repositories.chapters
            : repositories.topics;
    const removed = await repository.remove(id);
    return { ok: true, value: removed };
  } catch (error) {
    return fromError(error, 'The record could not be deleted.');
  }
}

/* Overview --------------------------------------------------------------- */

export interface SubjectProgress {
  subject: Subject;
  chapterCount: number;
  topicCount: number;
  completedTopics: number;
  completionPercent: number;
  dueReviews: number;
}

export interface ExamGroup {
  exam: Exam;
  subjects: SubjectProgress[];
  topicCount: number;
  completedTopics: number;
  completionPercent: number;
}

export async function getSyllabusOverview(
  repositories: Repositories,
  today: string
): Promise<ExamGroup[]> {
  const [exams, subjects, chapters, topics, flashcards] = await Promise.all([
    repositories.exams.getAll(),
    repositories.subjects.getAll(),
    repositories.chapters.getAll(),
    repositories.topics.getAll(),
    repositories.flashcards.getAll()
  ]);

  return exams
    .filter((exam) => !exam.isArchived)
    .sort(
      (a, b) =>
        (a.examDate ?? '9999-12-31').localeCompare(b.examDate ?? '9999-12-31') ||
        a.name.localeCompare(b.name)
    )
    .map((exam) => {
      const examSubjects = subjects
        .filter((subject) => subject.examId === exam.id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map<SubjectProgress>((subject) => {
          const subjectTopics = topics.filter((topic) => topic.subjectId === subject.id);
          const subjectFlashcards = flashcards.filter((card) => card.subjectId === subject.id);
          const completed = subjectTopics.filter((topic) => topic.status === 'completed').length;
          return {
            subject,
            chapterCount: chapters.filter((chapter) => chapter.subjectId === subject.id).length,
            topicCount: subjectTopics.length,
            completedTopics: completed,
            completionPercent: safePercent(completed, subjectTopics.length),
            dueReviews:
              countDueReviews(subjectTopics, today) + countDueReviews(subjectFlashcards, today)
          };
        });
      const topicCount = examSubjects.reduce((total, subject) => total + subject.topicCount, 0);
      const completedTopics = examSubjects.reduce(
        (total, subject) => total + subject.completedTopics,
        0
      );
      return {
        exam,
        subjects: examSubjects,
        topicCount,
        completedTopics,
        completionPercent: safePercent(completedTopics, topicCount)
      };
    });
}
