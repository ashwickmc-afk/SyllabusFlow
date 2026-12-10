# Backup format and restore rules

SyllabusFlow backups are plain JSON files. They are created in the browser, downloaded locally, and never uploaded. The full backup is the only supported restore path; CSV is a convenience export and cannot be imported.

- Format marker: `syllabusflow-backup`
- Format version: `1`
- Database schema version: `1`
- File extension: `.json`
- Filename: `syllabusflow-backup-<ISO timestamp with : and . replaced by ->.json`
- Maximum file size: **20 MiB** (`20 * 1024 * 1024` bytes, measured as UTF-8)
- Maximum total records: **50,000**
- Maximum issues shown in the UI: **100** (the total number is still reported)
- Serialization: `JSON.stringify(backup, null, 2)` followed by a trailing newline
- Encryption: none. Store exports somewhere you trust.

## Top-level shape

```json
{
  "format": "syllabusflow-backup",
  "formatVersion": 1,
  "schemaVersion": 1,
  "exportedAt": "2026-01-02T10:30:00.000Z",
  "appVersion": "0.1.0",
  "entities": {
    "exams": [],
    "subjects": [],
    "chapters": [],
    "topics": [],
    "studyTasks": [],
    "studySessions": [],
    "flashcards": [],
    "practiceQuestions": [],
    "practiceAttempts": [],
    "reviewEvents": [],
    "settings": []
  }
}
```

All six top-level fields are required and no other top-level keys are accepted:

| Field | Rules |
| --- | --- |
| `format` | Exactly `syllabusflow-backup` |
| `formatVersion` | Exactly `1` |
| `schemaVersion` | Integer from 1 up to the running app's `DB_VERSION` (currently 1). A newer file is rejected with a clear “created by a newer version” message |
| `exportedAt` | Canonical UTC ISO timestamp, e.g. `2026-01-02T10:30:00.000Z` |
| `appVersion` | Non-empty string of at most 50 characters. Informational only; older/newer app versions are not rejected on this field alone |
| `entities` | Object containing exactly one array for each of the 11 entity stores |

`entities` must include **all 11 arrays**, using `[]` when a store is empty. Unknown entity keys such as `entities.notes` are rejected. The arrays are:

`exams`, `subjects`, `chapters`, `topics`, `studyTasks`, `studySessions`, `flashcards`, `practiceQuestions`, `practiceAttempts`, `reviewEvents`, `settings`.

The internal `meta` store is not part of a backup.

## Record rules

Every array element is validated with the same hand-written validator used by repositories:

- The record must be an object with a valid base record (`id`, `createdAt`, `updatedAt`).
- All required fields, enums, ranges, lengths, conditional rules and date formats are checked.
- IDs must be unique **within their store array**. The same ID in two different stores is allowed because IDs are entity-scoped.
- `settings` may contain at most one record, and its ID must be exactly `user`.
- Unknown record fields are stripped during normalization rather than persisted.
- Validation errors are reported with a path such as `entities.topics[3].nextRevisionAt`.
- After record validation, cross-entity references are checked against the records that will exist after the import.

The exact field constraints and reference rules are in [DATA_MODEL.md](DATA_MODEL.md).

## Export behaviour

`exportBackup(storage)` reads all 11 entity stores inside **one readonly IndexedDB transaction**, so the file is a consistent snapshot. No metadata, theme preference or device information is added beyond the fields above. `exportedAt` is generated at export time; record timestamps are the stored ones.

The Settings export button produces the JSON file and a toast with the record count. A separate CSV button exports a subject/chapter/topic sheet; see [CSV export](#csv-export) below.

## Import pipeline

1. Settings checks the file size before reading it and rejects anything over 20 MiB.
2. The text is parsed and fully validated by `parseBackup`. The preview shows the record count, export time, app version, schema version and per-store counts.
3. The user chooses **Merge** (default) or **Replace all data**.
4. A confirmation dialog appears. Merge asks for confirmation; replace additionally requires typing `REPLACE`.
5. On confirmation, `importBackup` re-parses and re-validates the file rather than trusting the earlier preview, then performs the import in one readwrite transaction.

If parsing, record validation or reference validation fails, **no data is written**. The UI reports the issues and states that existing data was unchanged. An unexpected write failure aborts the transaction; existing data remains intact.

### Merge

- Existing records are kept. An incoming record whose ID already exists in that store is **skipped**, never overwritten.
- Skipped duplicates are counted per store and included in the result message.
- Incoming duplicate IDs within the same file are rejected earlier during parsing.
- References are validated against the union of existing records and incoming records. If an incoming ID is skipped because it already exists, references resolve to the existing record.
- If a settings record with ID `user` already exists, incoming settings are skipped, so merge does not change the current theme or intervals.
- The import result reports `totalImported` and `totalSkipped`.

### Replace

- All 11 entity stores are cleared only **after** all record and reference validation has passed.
- Incoming references are validated against the incoming backup only; there is no fallback to existing data.
- The normalized incoming records are then written in the same transaction. Imported timestamps are preserved.
- If the backup has an empty `settings` array, the settings store is empty after replacement. The device-local theme in localStorage is not changed by an import.
- The internal `meta` store is not part of the import and is not cleared by replace.
- The UI requires the exact phrase `REPLACE`.

## Atomicity guarantees

- `replace`: validation → clear → write, all inside one transaction. An abort rolls back the clears and writes.
- `merge`: reads, reference checks and writes are all inside one transaction.
- No repository create/update path is used for imports, so imported records retain their original `createdAt`/`updatedAt` values after validation.
- A failed import cannot leave a partially applied backup.

## Error reporting

Typical rejection messages include:

- The file is empty.
- The file is too large (with actual and maximum size).
- The file is not valid JSON.
- The backup root must be a JSON object.
- Unknown top-level or entity keys.
- Wrong format marker or format version.
- A future schema version.
- Missing entity arrays or a non-array store value.
- Per-field validation failures and duplicate IDs.
- Missing referenced records such as an exam, subject, chapter, topic, question or review target.

At most 100 issues are shown in the UI, followed by “and N more issue(s)”. The import result carries an accurate total, including reference issues.

## CSV export

The secondary CSV export contains:

```text
Subject,Chapter,Topic,Status,Next revision,Last reviewed
```

- Rows are sorted by subject name, chapter position, then topic name.
- Only topics with an existing chapter and subject are included; orphan records are skipped.
- Dates are local calendar dates (`YYYY-MM-DD`).
- Fields containing commas, quotes or newlines are quoted and quotes are doubled.
- Fields beginning with `=`, `+`, `-`, `@`, tab or carriage return are prefixed with an apostrophe to prevent spreadsheet formula injection.
- Line endings are CRLF with a final trailing CRLF.
- CSV is **not** a full backup: it excludes tasks, sessions, flashcards, questions, attempts, review events and settings, and it cannot be imported.

## Example with a settings record

```json
{
  "format": "syllabusflow-backup",
  "formatVersion": 1,
  "schemaVersion": 1,
  "exportedAt": "2026-01-02T10:30:00.000Z",
  "appVersion": "0.1.0",
  "entities": {
    "exams": [],
    "subjects": [],
    "chapters": [],
    "topics": [],
    "studyTasks": [],
    "studySessions": [],
    "flashcards": [],
    "practiceQuestions": [],
    "practiceAttempts": [],
    "reviewEvents": [],
    "settings": [
      {
        "id": "user",
        "createdAt": "2026-01-01T09:00:00.000Z",
        "updatedAt": "2026-01-02T10:30:00.000Z",
        "theme": "dark",
        "revisionIntervalsDays": [1, 3, 7, 14],
        "dailyGoalMinutes": 60
      }
    ]
  }
}
```

This is a valid one-record backup. An empty `settings` array is also valid.
