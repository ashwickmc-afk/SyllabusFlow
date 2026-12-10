import type { Chapter, Subject, Topic } from '../types/models';
import { TOPIC_STATUS_LABELS } from '../types/constants';
import { timestampLocalDate } from '../domain/dates';

/** CSV field escaping plus formula-injection protection for spreadsheet apps. */
export function escapeCsvField(value: string): string {
  let safe = value;
  if (/^[=+\-@\t\r]/.test(safe)) {
    safe = `'${safe}`;
  }
  if (/[",\r\n]/.test(safe)) {
    safe = `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function createAcademicCsv(
  subjects: readonly Subject[],
  chapters: readonly Chapter[],
  topics: readonly Topic[]
): string {
  const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));
  const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]));

  const rows = topics
    .map((topic) => {
      const chapter = chapterById.get(topic.chapterId);
      const subject = subjectById.get(topic.subjectId);
      if (!chapter || !subject) return null;
      return {
        subject: subject.name,
        subjectPosition: subject.name.toLocaleLowerCase(),
        chapter: chapter.name,
        chapterPosition: chapter.position,
        topic: topic.name,
        status: TOPIC_STATUS_LABELS[topic.status],
        nextRevision: topic.nextRevisionAt ? timestampLocalDate(topic.nextRevisionAt) : '',
        lastReviewed: topic.lastReviewedAt ? timestampLocalDate(topic.lastReviewedAt) : ''
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort(
      (a, b) =>
        a.subjectPosition.localeCompare(b.subjectPosition) ||
        a.chapterPosition - b.chapterPosition ||
        a.topic.localeCompare(b.topic)
    );

  const header = ['Subject', 'Chapter', 'Topic', 'Status', 'Next revision', 'Last reviewed'];
  const lines = [header.map(escapeCsvField).join(',')];
  for (const row of rows) {
    lines.push(
      [row.subject, row.chapter, row.topic, row.status, row.nextRevision, row.lastReviewed]
        .map(escapeCsvField)
        .join(',')
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}
