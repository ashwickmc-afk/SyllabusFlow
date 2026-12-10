# Data model

SyllabusFlow stores everything in IndexedDB database `syllabusflow`, schema version **1**. There are **11 entity stores** plus one internal `meta` store. The TypeScript source of truth is `src/types/models.ts`, `src/types/constants.ts` and `src/data/schema.ts`.

## Conventions

### Identifiers

- Every entity has a string `id`.
- IDs are opaque, entity-scoped, non-empty, at most 200 characters, and must not have leading or trailing whitespace.
- New repository records use `crypto.randomUUID()` when available, with secure random-byte and `Math.random` fallbacks. Tests and imports may use explicit IDs.
- Settings is a singleton with the fixed ID `user` (`SETTINGS_ID`).

### Timestamps and dates

The app deliberately uses two different string formats:

| Type | Format | Used for | Rules |
| --- | --- | --- | --- |
| UTC instant | `YYYY-MM-DDTHH:mm:ss.sssZ` | `createdAt`, `updatedAt`, review/session instants | Must be exactly what `Date#toISOString()` produces; lexicographic order is chronological |
| Local calendar date | `YYYY-MM-DD` | `dueDate`, `examDate` | A real local calendar date; never shifted through UTC |

`createdAt` and `updatedAt` are required on every record. Repositories set them on create and preserve `createdAt` while refreshing `updatedAt` on update. Backup imports preserve the timestamps recorded in the file after validation.

### Optional fields

Optional fields are omitted, not stored as `undefined`. Validators normalize records by copying only known fields, so an imported extra property cannot be persisted.

## Base record

Every entity extends:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | See identifier rules |
| `createdAt` | UTC instant | yes | Canonical ISO string |
| `updatedAt` | UTC instant | yes | Canonical ISO string |

## Entities

### Exam (`exams`)

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `name` | string | yes | 1–120 characters, not whitespace-only |
| `description` | string | no | At most 2,000 characters |
| `examDate` | local date | no | `YYYY-MM-DD` |
| `isArchived` | boolean | no | Archived exams are excluded from the dashboard countdown |

Indexes: `updatedAt`, `examDate`.

### Subject (`subjects`)

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `examId` | string | yes | Must reference an existing exam; at most 200 characters |
| `name` | string | yes | 1–120 characters |
| `description` | string | no | At most 2,000 characters |
| `color` | string | no | Exactly six-digit hex, e.g. `#1d5b47` |
| `targetMinutesPerWeek` | integer | no | 0–10,080 |

Indexes: `examId`, `updatedAt`, `name`.

### Chapter (`chapters`)

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `subjectId` | string | yes | Must reference an existing subject |
| `name` | string | yes | 1–160 characters |
| `description` | string | no | At most 2,000 characters |
| `position` | integer | yes | 0–100,000; zero-based order within the subject |

Indexes: `subjectId`, `updatedAt`.

### Topic (`topics`)

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `chapterId` | string | yes | Must reference an existing chapter |
| `subjectId` | string | yes | Must match the referenced chapter's `subjectId` |
| `name` | string | yes | 1–200 characters |
| `status` | enum | yes | `not_started`, `learning`, `needs_revision`, `completed` |
| `reviewStage` | integer | yes | 0–10,000; starts at 0 |
| `nextRevisionAt` | UTC instant | no | Absent until revision is scheduled |
| `lastReviewedAt` | UTC instant | no | Optional |
| `difficulty` | integer | no | 1 (low) to 5 (high) |
| `notes` | string | no | At most 10,000 characters |

Indexes: `chapterId`, `subjectId`, `status`, `nextRevisionAt`, `updatedAt`.

### Study task (`studyTasks`)

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `title` | string | yes | 1–200 characters |
| `description` | string | no | At most 2,000 characters |
| `type` | enum | yes | `study`, `revision`, `practice`, `other` |
| `status` | enum | yes | `pending`, `in_progress`, `completed` |
| `dueDate` | local date | yes | `YYYY-MM-DD` |
| `subjectId` | string | no | Must reference a subject when present |
| `topicId` | string | no | Must reference a topic when present; if a subject is also present, the topic must belong to it |
| `estimatedMinutes` | integer | no | 1–1,440 |
| `completedAt` | UTC instant | conditional | Required when status is `completed`; must be omitted otherwise |

Indexes: `dueDate`, `status`, `subjectId`, `topicId`, `updatedAt`.

### Study session (`studySessions`)

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `type` | enum | yes | `study`, `revision`, `practice` |
| `startedAt` | UTC instant | yes | Canonical ISO string |
| `endedAt` | UTC instant | yes | Must be the same as or later than `startedAt` |
| `durationMinutes` | integer | yes | 0–1,440 |
| `subjectId` | string | no | Must reference a subject when present |
| `topicId` | string | no | Must reference a topic when present; if a subject is also present, the topic must belong to it |
| `notes` | string | no | At most 5,000 characters |

Indexes: `startedAt`, `subjectId`, `topicId`, `updatedAt`.

### Flashcard (`flashcards`)

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `chapterId` | string | yes | Must reference an existing chapter |
| `subjectId` | string | yes | Must match the referenced chapter's `subjectId` |
| `front` | string | yes | 1–1,000 characters |
| `back` | string | yes | 1–4,000 characters |
| `reviewStage` | integer | yes | 0–10,000 |
| `nextRevisionAt` | UTC instant | yes | Cards always have a due instant |
| `lastReviewedAt` | UTC instant | no | Optional |
| `isSuspended` | boolean | no | Suspended cards are not due |

Indexes: `chapterId`, `subjectId`, `nextRevisionAt`, `updatedAt`.

### Practice question (`practiceQuestions`)

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `chapterId` | string | yes | Must reference an existing chapter |
| `subjectId` | string | yes | Must match the referenced chapter's `subjectId` |
| `type` | enum | yes | `multiple_choice`, `true_false`, `short_answer`, `long_answer` |
| `prompt` | string | yes | 1–5,000 characters |
| `options` | string[] | conditional | Required for `multiple_choice`: 2–8 non-empty choices, each at most 2,000 characters, no duplicates; must be omitted for other types |
| `correctAnswer` | string | yes | At most 2,000 characters. For `multiple_choice` it must exactly equal an option. For `true_false` it must be exactly `"true"` or `"false"` |
| `explanation` | string | no | At most 5,000 characters |

Indexes: `chapterId`, `subjectId`, `type`, `updatedAt`.

### Practice attempt (`practiceAttempts`)

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `questionId` | string | yes | Must reference an existing practice question |
| `answer` | string | yes | 1–10,000 characters |
| `isCorrect` | boolean | yes | Required boolean |
| `attemptedAt` | UTC instant | yes | Canonical ISO string |

Indexes: `questionId`, `attemptedAt`, `updatedAt`.

### Review event (`reviewEvents`)

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `entityType` | enum | yes | `topic` or `flashcard` |
| `entityId` | string | yes | Must reference a topic or flashcard according to `entityType` |
| `rating` | enum | yes | `difficult`, `okay`, `easy` |
| `reviewedAt` | UTC instant | yes | Canonical ISO string |
| `previousStage` | integer | yes | 0–10,000 |
| `nextStage` | integer | yes | 0–10,000 |
| `intervalDays` | integer | yes | 1–3,650 |
| `previousNextRevisionAt` | UTC instant | no | Optional snapshot of the old due instant |
| `nextRevisionAt` | UTC instant | yes | Must not be earlier than `reviewedAt` |

Indexes: `entity` (composite `[entityType, entityId]`), `reviewedAt`, `updatedAt`.

### User settings (`settings`)

A singleton record. `repository.settings.create(...)` always uses `id = "user"`; a validator rejects any other ID.

| Field | Type | Required | Constraints |
| --- | --- | --- | --- |
| `theme` | enum | yes | `system`, `light`, `dark` |
| `revisionIntervalsDays` | integer[] | yes | 1–12 entries, each 1–365, strictly increasing |
| `dailyGoalMinutes` | integer | yes | 5–1,440 |
| `displayName` | string | no | At most 80 characters |
| `onboardingDismissed` | boolean | no | Optional |

Indexes: `updatedAt`.

The device-local source used at startup is localStorage key `syllabusflow.theme`; the settings record mirrors it for backups. Erasing all data removes both the IndexedDB records and the localStorage theme, then restores dark.

### Meta (`meta`)

Internal key/value store, key path `key`, index `updatedAt`. It is cleared by erase-all and included in `STORE_NAMES`, but it is not part of the backup entity arrays.

## Index summary

| Store | Indexes |
| --- | --- |
| `exams` | `updatedAt`, `examDate` |
| `subjects` | `examId`, `updatedAt`, `name` |
| `chapters` | `subjectId`, `updatedAt` |
| `topics` | `chapterId`, `subjectId`, `status`, `nextRevisionAt`, `updatedAt` |
| `studyTasks` | `dueDate`, `status`, `subjectId`, `topicId`, `updatedAt` |
| `studySessions` | `startedAt`, `subjectId`, `topicId`, `updatedAt` |
| `flashcards` | `chapterId`, `subjectId`, `nextRevisionAt`, `updatedAt` |
| `practiceQuestions` | `chapterId`, `subjectId`, `type`, `updatedAt` |
| `practiceAttempts` | `questionId`, `attemptedAt`, `updatedAt` |
| `reviewEvents` | `entity` (`[entityType, entityId]`), `reviewedAt`, `updatedAt` |
| `settings` | `updatedAt` |
| `meta` | `updatedAt` |

## Relationships

```text
Exam 1 ── * Subject 1 ── * Chapter 1 ── * Topic
                              │              │
                              ├── * Flashcard ──── * ReviewEvent
                              │       │
                              │       └────────── * ReviewEvent
                              │
                              └── * PracticeQuestion ── * PracticeAttempt

Subject 1 ── * StudyTask        (optional direct link)
Subject 1 ── * StudySession     (optional direct link)
Topic   1 ── * StudyTask        (optional direct link)
Topic   1 ── * StudySession     (optional direct link)
Topic   1 ── * ReviewEvent
Flashcard 1 ── * ReviewEvent
```

`StudyTask` and `StudySession` may be linked to a subject, a topic, both, or neither. When both are present, the topic must belong to that subject. There is no direct reference from a practice question to a topic; it belongs to a chapter.

## Reference rules

All references are checked **inside the writing transaction**, not just in the UI:

- `subjects.examId` → existing exam.
- `chapters.subjectId` → existing subject.
- `topics.chapterId` → existing chapter, and `topics.subjectId` equals that chapter's `subjectId`.
- `flashcards.chapterId` / `practiceQuestions.chapterId` → existing chapter, and `subjectId` equals that chapter's `subjectId`.
- `studyTasks.topicId` / `studySessions.topicId` → existing topic when present.
- `studyTasks.subjectId` / `studySessions.subjectId` → existing subject when present; if a topic is also present, `topic.subjectId` must equal the supplied subject ID.
- `practiceAttempts.questionId` → existing practice question.
- `reviewEvents.entityId` → existing topic (`entityType: "topic"`) or flashcard (`entityType: "flashcard"`).
- `exams` and `settings` have no outbound references.

A missing reference produces a structured field error such as `examId: references an exam that does not exist` and the write is rejected. A broken reference never reaches the database.

## Cascade deletion

`Repository.remove(id)` checks that the record exists, deletes descendants recursively, then deletes the record itself — all in one transaction. Missing IDs return `false`.

| Delete | Also deleted |
| --- | --- |
| Exam | Subjects → their chapters, topics, cards, questions, attempts, review events, tasks and sessions |
| Subject | Chapters (and all chapter descendants), tasks with `subjectId`, sessions with `subjectId` |
| Chapter | Topics, flashcards, practice questions; topic deletion then removes its tasks, sessions and review events; question deletion removes attempts; card deletion removes review events |
| Topic | Study tasks with `topicId`, study sessions with `topicId`, review events for that topic |
| Flashcard | Review events for that flashcard |
| Practice question | Practice attempts for that question |
| Study task, study session, practice attempt, review event, settings | No children |

Deleting a chapter does not directly delete subject-level tasks or sessions that only reference the subject; those are removed when the subject is deleted. Tasks/sessions linked to a deleted topic are removed through the topic cascade.

## Atomicity and migration

- Repository create/update/delete, backup import and erase-all each use one transaction. Any thrown error aborts it, leaving previous data intact.
- The schema migration list is append-only. A future version must add a migration and bump `DB_VERSION`; shipped migrations must never be edited retroactively.
- The app refuses to start if the highest migration does not equal `DB_VERSION`.
- The database is intentionally not versioned per user account: it is a single local profile. `db.ts` is the only module that calls `indexedDB.open`.
