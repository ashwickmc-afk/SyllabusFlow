import {
  APP_VERSION,
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  DB_VERSION,
  MAX_BACKUP_BYTES,
  MAX_IMPORT_RECORDS,
  MAX_REPORTED_ISSUES
} from '../types/constants';
import type { BaseRecord } from '../types/models';
import { isValidIsoTimestamp } from '../domain/dates';
import {
  isPlainObject,
  validateChapter,
  validateExam,
  validateFlashcard,
  validatePracticeAttempt,
  validatePracticeQuestion,
  validateReviewEvent,
  validateStudySession,
  validateStudyTask,
  validateSubject,
  validateTopic,
  validateUserSettings,
  type FieldErrors,
  type Validator
} from '../domain/validation';
import { ENTITY_STORES, type EntityStoreName, type EntityTypeMap } from './schema';
import { validateReferenceFields, mapReferenceResolver } from './references';
import type { Storage } from './storage';

export interface BackupEntities {
  exams: EntityTypeMap['exams'][];
  subjects: EntityTypeMap['subjects'][];
  chapters: EntityTypeMap['chapters'][];
  topics: EntityTypeMap['topics'][];
  studyTasks: EntityTypeMap['studyTasks'][];
  studySessions: EntityTypeMap['studySessions'][];
  flashcards: EntityTypeMap['flashcards'][];
  practiceQuestions: EntityTypeMap['practiceQuestions'][];
  practiceAttempts: EntityTypeMap['practiceAttempts'][];
  reviewEvents: EntityTypeMap['reviewEvents'][];
  settings: EntityTypeMap['settings'][];
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  schemaVersion: number;
  exportedAt: string;
  appVersion: string;
  entities: BackupEntities;
}

export interface ImportIssue {
  path: string;
  message: string;
}

export interface BackupInspectionSuccess {
  ok: true;
  backup: BackupFile;
  counts: Record<EntityStoreName, number>;
  totalRecords: number;
}

export interface BackupInspectionFailure {
  ok: false;
  issues: ImportIssue[];
  totalIssues: number;
}

export type BackupInspection = BackupInspectionSuccess | BackupInspectionFailure;

export interface BackupParseOptions {
  maxBytes?: number;
  maxRecords?: number;
  maxIssues?: number;
}

const VALIDATORS: { [S in EntityStoreName]: Validator<EntityTypeMap[S]> } = {
  exams: validateExam,
  subjects: validateSubject,
  chapters: validateChapter,
  topics: validateTopic,
  studyTasks: validateStudyTask,
  studySessions: validateStudySession,
  flashcards: validateFlashcard,
  practiceQuestions: validatePracticeQuestion,
  practiceAttempts: validatePracticeAttempt,
  reviewEvents: validateReviewEvent,
  settings: validateUserSettings
};

const TOP_LEVEL_KEYS = new Set([
  'format',
  'formatVersion',
  'schemaVersion',
  'exportedAt',
  'appVersion',
  'entities'
]);

export function emptyEntityCounts(): Record<EntityStoreName, number> {
  const counts = {} as Record<EntityStoreName, number>;
  for (const storeName of ENTITY_STORES) counts[storeName] = 0;
  return counts;
}

export function createBackup(entities: BackupEntities): BackupFile {
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion: APP_VERSION,
    entities
  };
}

/** Exports all entity stores from one consistent read transaction. */
export async function exportBackup(storage: Storage): Promise<BackupFile> {
  const entities = await storage.transaction(ENTITY_STORES, 'readonly', async (tx) => {
    const result = {} as BackupEntities;
    for (const storeName of ENTITY_STORES) {
      const records = (await tx.store(storeName).getAll()) as never[];
      result[storeName] = records;
    }
    return result;
  });

  return createBackup(entities);
}

export function serializeBackup(backup: BackupFile): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

export function createBackupFilename(now = new Date()): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  return `syllabusflow-backup-${stamp}.json`;
}

function collectValidatorIssues(
  issues: ImportIssue[],
  total: { count: number },
  maxIssues: number,
  path: string,
  errors: FieldErrors
): void {
  for (const [field, messages] of Object.entries(errors)) {
    for (const message of messages) {
      total.count += 1;
      if (issues.length < maxIssues) {
        issues.push({
          path: field === '_root' ? path : `${path}.${field}`,
          message
        });
      }
    }
  }
}

/**
 * Parses untrusted backup text and validates its structure and every record.
 * No DOM APIs are used, so imported HTML/scripts are inert data.
 */
export function parseBackup(text: string, options: BackupParseOptions = {}): BackupInspection {
  const maxBytes = options.maxBytes ?? MAX_BACKUP_BYTES;
  const maxRecords = options.maxRecords ?? MAX_IMPORT_RECORDS;
  const maxIssues = options.maxIssues ?? MAX_REPORTED_ISSUES;
  const issues: ImportIssue[] = [];
  const totalIssues = { count: 0 };
  const addIssue = (path: string, message: string): void => {
    totalIssues.count += 1;
    if (issues.length < maxIssues) issues.push({ path, message });
  };
  const fail = (): BackupInspectionFailure => ({
    ok: false,
    issues,
    totalIssues: totalIssues.count
  });

  if (typeof text !== 'string' || text.trim().length === 0) {
    addIssue('', 'The backup file is empty.');
    return fail();
  }

  const byteLength = new TextEncoder().encode(text).byteLength;
  if (byteLength > maxBytes) {
    addIssue('', `The file is too large (${formatBytes(byteLength)}; limit ${formatBytes(maxBytes)}).`);
    return fail();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown parse error';
    addIssue('', `The file is not valid JSON: ${reason}`);
    return fail();
  }

  if (!isPlainObject(parsed)) {
    addIssue('', 'The backup root must be a JSON object.');
    return fail();
  }

  for (const key of Object.keys(parsed)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      addIssue(key, 'is not a recognised backup field.');
    }
  }

  if (parsed.format !== BACKUP_FORMAT) {
    addIssue('format', `must be "${BACKUP_FORMAT}".`);
  }
  if (parsed.formatVersion !== BACKUP_FORMAT_VERSION) {
    addIssue('formatVersion', `must be ${BACKUP_FORMAT_VERSION}.`);
  }
  if (
    typeof parsed.schemaVersion !== 'number' ||
    !Number.isInteger(parsed.schemaVersion) ||
    parsed.schemaVersion < 1 ||
    parsed.schemaVersion > DB_VERSION
  ) {
    addIssue(
      'schemaVersion',
      `must be an integer between 1 and ${DB_VERSION}${
        typeof parsed.schemaVersion === 'number' && parsed.schemaVersion > DB_VERSION
          ? ' (this file was created by a newer version of SyllabusFlow)'
          : ''
      }.`
    );
  }
  if (!isValidIsoTimestamp(parsed.exportedAt)) {
    addIssue('exportedAt', 'must be a UTC ISO timestamp.');
  }
  if (
    typeof parsed.appVersion !== 'string' ||
    parsed.appVersion.trim().length === 0 ||
    parsed.appVersion.length > 50
  ) {
    addIssue('appVersion', 'must be a non-empty version string of at most 50 characters.');
  }

  if (!isPlainObject(parsed.entities)) {
    addIssue('entities', 'must be an object containing one array per entity.');
    return fail();
  }

  const rawEntities = parsed.entities;
  for (const key of Object.keys(rawEntities)) {
    if (!(ENTITY_STORES as readonly string[]).includes(key)) {
      addIssue(`entities.${key}`, 'is not a recognised entity store.');
    }
  }

  let totalRecords = 0;
  for (const storeName of ENTITY_STORES) {
    const value = rawEntities[storeName];
    if (!Array.isArray(value)) {
      addIssue(`entities.${storeName}`, 'must be an array (use [] when empty).');
    } else {
      totalRecords += value.length;
    }
  }
  if (totalRecords > maxRecords) {
    addIssue('entities', `contains ${totalRecords} records; the limit is ${maxRecords}.`);
  }

  const counts = emptyEntityCounts();
  const validated = {} as BackupEntities;

  for (const storeName of ENTITY_STORES) {
    const value = rawEntities[storeName];
    if (!Array.isArray(value)) {
      continue;
    }

    const validatedRecords: BaseRecord[] = [];
    const seenIds = new Set<string>();
    value.forEach((rawRecord, index) => {
      const path = `entities.${storeName}[${index}]`;
      if (isPlainObject(rawRecord) && typeof rawRecord.id === 'string') {
        if (seenIds.has(rawRecord.id)) {
          addIssue(`${path}.id`, `duplicate id "${rawRecord.id}" within ${storeName}.`);
        }
        seenIds.add(rawRecord.id);
      }

      const validator = VALIDATORS[storeName] as Validator<BaseRecord>;
      const result = validator(rawRecord);
      if (result.ok) {
        validatedRecords.push(result.value);
      } else {
        collectValidatorIssues(issues, totalIssues, maxIssues, path, result.errors);
      }
    });

    if (storeName === 'settings' && value.length > 1) {
      addIssue('entities.settings', 'must contain at most one settings record.');
    }

    counts[storeName] = value.length;
    validated[storeName] = validatedRecords as never;
  }

  if (totalIssues.count > 0) return fail();

  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      schemaVersion: DB_VERSION,
      exportedAt: parsed.exportedAt as string,
      appVersion: parsed.appVersion as string,
      entities: validated
    },
    counts,
    totalRecords
  };
}

export type ImportMode = 'merge' | 'replace';

export interface ImportOptions extends BackupParseOptions {
  mode: ImportMode;
}

export interface ImportStats {
  mode: ImportMode;
  imported: Record<EntityStoreName, number>;
  skipped: Record<EntityStoreName, number>;
  totalImported: number;
  totalSkipped: number;
}

export type ImportResult =
  | { ok: true; stats: ImportStats }
  | { ok: false; issues: ImportIssue[]; totalIssues: number };

class ImportValidationError extends Error {
  readonly issues: ImportIssue[];
  readonly totalIssues: number;

  constructor(issues: ImportIssue[], totalIssues: number) {
    super('Backup contains invalid references.');
    this.name = 'ImportValidationError';
    this.issues = issues;
    this.totalIssues = totalIssues;
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Imports a backup atomically.
 * - All structure/reference validation happens before any write.
 * - merge never overwrites existing ids; duplicates are counted as skipped.
 * - replace clears all stores and writes the backup only after validation.
 * - All writes happen in one transaction; any failure leaves data untouched.
 */
export async function importBackup(
  storage: Storage,
  text: string,
  options: ImportOptions
): Promise<ImportResult> {
  const inspection = parseBackup(text, options);
  if (!inspection.ok) return inspection;

  const backup = inspection.backup;
  // Records that will exist after the import, used for reference validation.
  const recordsByStore = {} as { [S in EntityStoreName]: Map<string, unknown> };
  // Only pre-existing ids, used to count skipped duplicates during a merge.
  const existingIdsByStore = {} as { [S in EntityStoreName]: Set<string> };

  try {
    const stats = await storage.transaction(ENTITY_STORES, 'readwrite', async (tx) => {
      const imported = emptyEntityCounts();
      const skipped = emptyEntityCounts();

      for (const storeName of ENTITY_STORES) {
        const incoming = backup.entities[storeName];
        const existing =
          options.mode === 'merge' ? ((await tx.store(storeName).getAll()) as BaseRecord[]) : [];
        existingIdsByStore[storeName] = new Set(existing.map((record) => record.id));

        const target = new Map<string, unknown>();
        for (const record of existing) target.set(record.id, record);
        for (const record of incoming) {
          // In merge mode an incoming record with an existing id is skipped,
          // so references must keep resolving to the stored record.
          if (!target.has(record.id)) target.set(record.id, record);
        }
        recordsByStore[storeName] = target;
      }

      const referenceIssues: ImportIssue[] = [];
      let totalReferenceIssues = 0;
      for (const storeName of ENTITY_STORES) {
        const incoming = backup.entities[storeName];
        for (const [index, record] of incoming.entries()) {
          const errors = await validateReferenceFields(
            storeName,
            record as unknown as Record<string, unknown>,
            mapReferenceResolver(recordsByStore)
          );
          for (const [field, messages] of Object.entries(errors)) {
            for (const message of messages) {
              totalReferenceIssues += 1;
              if (referenceIssues.length < (options.maxIssues ?? MAX_REPORTED_ISSUES)) {
                referenceIssues.push({
                  path: `entities.${storeName}[${index}].${field}`,
                  message
                });
              }
            }
          }
        }
      }

      if (totalReferenceIssues > 0) {
        throw new ImportValidationError(referenceIssues, totalReferenceIssues);
      }

      if (options.mode === 'replace') {
        for (const storeName of ENTITY_STORES) {
          await tx.store(storeName).clear();
        }
      }

      for (const storeName of ENTITY_STORES) {
        const existingIds = existingIdsByStore[storeName];
        for (const record of backup.entities[storeName]) {
          if (options.mode === 'merge' && existingIds.has(record.id)) {
            skipped[storeName] += 1;
            continue;
          }
          await tx.store(storeName).add(record as never);
          imported[storeName] += 1;
        }
      }

      const totalImported = ENTITY_STORES.reduce(
        (total, storeName) => total + imported[storeName],
        0
      );
      const totalSkipped = ENTITY_STORES.reduce(
        (total, storeName) => total + skipped[storeName],
        0
      );

      return { mode: options.mode, imported, skipped, totalImported, totalSkipped };
    });

    return { ok: true, stats };
  } catch (error) {
    if (error instanceof ImportValidationError) {
      return {
        ok: false,
        issues: error.issues,
        totalIssues: error.totalIssues
      };
    }
    throw error;
  }
}
