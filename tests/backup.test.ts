import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createBackup,
  parseBackup,
  serializeBackup,
  type BackupEntities
} from '../src/data/backup';
import { DB_VERSION } from '../src/types/constants';
import {
  emptyBackupEntities,
  fullBackupEntities,
  makeExam,
  makeTopic
} from './helpers';

function validText(): string {
  return serializeBackup(createBackup(fullBackupEntities()));
}

test('parses a complete, valid backup and counts every record', () => {
  const result = parseBackup(validText());
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.totalRecords, 11);
  assert.equal(result.backup.schemaVersion, DB_VERSION);
  assert.equal(result.backup.format, 'syllabusflow-backup');
  assert.equal(result.counts.exams, 1);
  assert.equal(result.counts.settings, 1);
  assert.equal(result.backup.entities.topics[0]?.name, 'Mitochondria');
});

test('rejects malformed JSON, wrong markers and future schemas', () => {
  const malformed = parseBackup('{ nope');
  assert.equal(malformed.ok, false);
  if (!malformed.ok) assert.ok(malformed.issues[0]?.message.includes('not valid JSON'));

  const wrongFormat = parseBackup(
    JSON.stringify({ ...JSON.parse(validText()), format: 'something-else' })
  );
  assert.equal(wrongFormat.ok, false);

  const future = createBackup(fullBackupEntities());
  future.schemaVersion = DB_VERSION + 1;
  const futureResult = parseBackup(serializeBackup(future));
  assert.equal(futureResult.ok, false);
  if (!futureResult.ok) {
    assert.ok(
      futureResult.issues.some((issue) => issue.path === 'schemaVersion')
    );
  }

  assert.equal(parseBackup('').ok, false);
  assert.equal(parseBackup('[]').ok, false);
});

test('rejects unknown top-level and entity keys', () => {
  const withTopLevel = JSON.stringify({ ...JSON.parse(validText()), extra: true });
  const topLevelResult = parseBackup(withTopLevel);
  assert.equal(topLevelResult.ok, false);
  if (!topLevelResult.ok) {
    assert.ok(topLevelResult.issues.some((issue) => issue.message.includes('not a recognised')));
  }

  const entities = JSON.parse(validText()) as { entities: Record<string, unknown> };
  entities.entities.aliens = [];
  const unknownEntity = parseBackup(JSON.stringify(entities));
  assert.equal(unknownEntity.ok, false);
  if (!unknownEntity.ok) {
    assert.ok(unknownEntity.issues.some((issue) => issue.path === 'entities.aliens'));
  }
});

test('requires every entity array and enforces limits', () => {
  const backup = createBackup(fullBackupEntities());
  delete (backup.entities as Partial<BackupEntities>).topics;
  const missing = parseBackup(serializeBackup(backup));
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.ok(missing.issues.some((issue) => issue.path === 'entities.topics'));
  }

  const tinyLimit = parseBackup(validText(), { maxBytes: 10 });
  assert.equal(tinyLimit.ok, false);
  if (!tinyLimit.ok) assert.ok(tinyLimit.issues.some((issue) => issue.message.includes('too large')));

  const recordLimit = parseBackup(validText(), { maxRecords: 2 });
  assert.equal(recordLimit.ok, false);
  if (!recordLimit.ok) {
    assert.ok(recordLimit.issues.some((issue) => issue.path === 'entities'));
  }
});

test('reports invalid records with field paths and rejects duplicates', () => {
  const backup = createBackup(fullBackupEntities());
  backup.entities.exams[0] = { ...makeExam(), name: '' };
  const invalid = parseBackup(serializeBackup(backup));
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.ok(invalid.issues.some((issue) => issue.path === 'entities.exams[0].name'));
  }

  const duplicates = createBackup(fullBackupEntities());
  duplicates.entities.topics.push(makeTopic());
  const duplicateResult = parseBackup(serializeBackup(duplicates));
  assert.equal(duplicateResult.ok, false);
  if (!duplicateResult.ok) {
    assert.ok(
      duplicateResult.issues.some((issue) => issue.message.includes('duplicate id'))
    );
  }
});

test('truncates reported issues but keeps an accurate total', () => {
  const backup = createBackup(emptyBackupEntities());
  backup.entities.exams = Array.from({ length: 6 }, (_, index) => ({
    ...makeExam({ id: `exam-${index}` }),
    name: ''
  }));
  const result = parseBackup(serializeBackup(backup), { maxIssues: 2 });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.issues.length, 2);
    assert.ok(result.totalIssues > result.issues.length);
  }
});

test('serialises with a trailing newline and no HTML execution surface', () => {
  const entities = emptyBackupEntities();
  entities.exams = [makeExam({ name: '<img src=x onerror=alert(1)>' })];
  const text = serializeBackup(createBackup(entities));
  assert.ok(text.endsWith('\n'));
  assert.ok(text.includes('<img src=x onerror=alert(1)>'));

  const parsed = parseBackup(text);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.backup.entities.exams[0]?.name, '<img src=x onerror=alert(1)>');
  }
});
