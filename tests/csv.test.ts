import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAcademicCsv, escapeCsvField } from '../src/data/csv';
import { makeChapter, makeSubject, makeTopic } from './helpers';

test('escapes CSV fields and neutralises formula injection', () => {
  assert.equal(escapeCsvField('plain'), 'plain');
  assert.equal(escapeCsvField('a,b'), '"a,b"');
  assert.equal(escapeCsvField('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvField('line\nbreak'), '"line\nbreak"');
  assert.equal(escapeCsvField('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvField('+1'), "'+1");
  assert.equal(escapeCsvField('-1'), "'-1");
  assert.equal(escapeCsvField('@cmd'), "'@cmd");
});

test('creates a sorted syllabus CSV and skips orphan topics', () => {
  const subject = makeSubject({ id: 'subject-1', name: 'Biology' });
  const chapter = makeChapter({ id: 'chapter-1', subjectId: subject.id, name: 'Cells', position: 0 });
  const topics = [
    makeTopic({
      id: 'topic-b',
      chapterId: chapter.id,
      subjectId: subject.id,
      name: 'Zeta',
      status: 'completed'
    }),
    makeTopic({
      id: 'topic-a',
      chapterId: chapter.id,
      subjectId: subject.id,
      name: 'Alpha',
      status: 'learning'
    }),
    makeTopic({
      id: 'orphan',
      chapterId: 'missing-chapter',
      subjectId: subject.id,
      name: 'Orphan',
      status: 'learning'
    })
  ];

  const csv = createAcademicCsv([subject], [chapter], topics);
  const lines = csv.trimEnd().split('\r\n');
  assert.equal(lines[0], 'Subject,Chapter,Topic,Status,Next revision,Last reviewed');
  assert.equal(lines.length, 3);
  assert.ok(lines[1]?.includes(',Alpha,Learning,'));
  assert.ok(lines[2]?.includes(',Zeta,Completed,'));
  assert.equal(csv.includes('Orphan'), false);

  const injected = createAcademicCsv(
    [makeSubject({ name: '=HYPERLINK("https://example.com")' })],
    [chapter],
    [makeTopic({ chapterId: chapter.id, subjectId: subject.id, name: '=1+1' })]
  );
  assert.ok(injected.includes("'=HYPERLINK"));
  assert.ok(injected.includes("'=1+1"));
});
