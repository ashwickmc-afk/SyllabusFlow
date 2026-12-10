# Syllabus module

The syllabus module owns the academic hierarchy — exams, subjects, chapters and
topics — plus the overview and cascade-delete rules around it. All data is
local; the module never performs network requests and never touches IndexedDB
directly.

## Routes and screens

| Route | Screen | Responsibility |
| --- | --- | --- |
| `#/syllabus` | `src/screens/syllabus.ts` | Exam list grouped with subjects, per-subject progress and due counts, create/edit/delete exams and subjects. |
| `#/subjects/:id` | `src/screens/subject-detail.ts` | Subject summary, completion ring, due counts, chapter and topic CRUD. |

Both screens render through `src/ui/dom.ts` (`textContent` only), the shared
components in `src/ui/components.ts`, and the dialogs below. They obtain
repositories from `src/data` and call the services in `src/services/academic.ts`
for every read and mutation.

## Data relationships

```
Exam 1─n Subject 1─n Chapter 1─n Topic
                        │
                        ├─n Flashcard
                        └─n PracticeQuestion 1─n PracticeAttempt
Topic/Flashcard 1─n ReviewEvent
Subject/Topic 1─n StudyTask, StudySession
```

A topic stores both `chapterId` and its chapter's `subjectId`. The repositories
validate these references inside the writing transaction, so a broken or
mismatched reference is rejected by the service layer with field-keyed errors.

## Service API (`src/services/academic.ts`)

- `listExams`, `listSubjects`, `listChapters`, `listTopics` — sorted reads.
- `createExam` / `updateExam`
- `createSubject` / `updateSubject`
- `createChapter` / `updateChapter`
- `createTopic` / `updateTopic`
- `getSyllabusOverview(repositories, today)` — non-archived exams grouped by
  subject, with chapter/topic counts, completion percentages and due-review
  counts.
- `getDeleteImpact(repositories, kind, id)` — read-only cascade snapshot.
- `deleteEntity(repositories, kind, id)` — atomic cascade delete.

Every mutation returns `AcademicResult<T>`: `{ ok: true, value }` or
`{ ok: false, errors, message }`. Services normalise input before writing and
never throw for expected validation failures.

### Validation rules

- Names are trimmed before saving.
- Required names are rejected when blank; maximum lengths are 120 (exam,
  subject), 160 (chapter) and 200 (topic).
- Names are unique case-insensitively within the direct parent only: exams
  globally, subjects per exam, chapters per subject, topics per chapter. The same
  name is allowed in a different parent.
- Moving a subject to another exam re-checks uniqueness in the destination exam.
- Chapters receive `max(position) + 1`, so ordering is stable and new chapters
  append after deletions rather than renumbering existing rows.
- Optional text is removed when cleared. Optional numbers and dates are
  validated by the repositories (hex colour, 0–10,080 weekly minutes, local
  date, topic status enum, difficulty 1–5).

## Deletion

`src/ui/delete-confirm.ts` powers every destructive action:

1. `getDeleteImpact` counts the entity and its full cascade (subjects, chapters,
   topics, tasks, sessions, flashcards, questions, attempts, review events).
2. A labelled modal shows the cascade summary and requires the exact phrase
   `DELETE`; the confirm button stays disabled until it matches.
3. `deleteEntity` performs the removal through one repository transaction, so
   either the whole cascade is deleted or nothing is.
4. Cancelling returns `cancelled` and keeps the DOM (and restored focus)
   untouched. A record that vanished elsewhere returns `missing` and prompts a
   refresh. Failures return `error` and surface a toast.

## Overview semantics

Due-review counts deliberately match the dashboard: a topic or flashcard is due
when `nextRevisionAt` is on or before today, and suspended flashcards are
excluded (`countDueReviews` in `src/domain/summary.ts`). Subject due counts are
`due topics + due flashcards`. Completion uses `safePercent`, which returns 0
for zero topics and clamps to 0–100.

## Accessibility and privacy

- Each screen renders exactly one `h1`; exam sections are `h2`, subject cards and
  chapters are `h3`. Chapter articles are labelled by their heading.
- Dialogs use native `<dialog>` with `aria-labelledby`, restore focus on close,
  and announce field errors with `role="alert"` plus `aria-invalid`.
- All controls have accessible names; status is always conveyed by text as well
  as badge colour. Action buttons keep a 44px minimum touch target on phones.
- No `innerHTML`, network calls or direct IndexedDB access in screens/services.

## GitHub Pages distribution

The module is base-path agnostic and needs no deployment-specific code:

- All in-app navigation is hash-based (`#/syllabus`, `#/subjects/:id`,
  `#/settings`), so routes never depend on the repository or Pages sub-path.
- Screens build links with `createButtonLink`/anchors using those hash URLs;
  there are no absolute asset paths, `http(s)://` URLs, `fetch` calls or CSS
  `url()` references in this module.
- Vite's absolute `base: '/syllabusflow/'` (`vite.config.ts:55`) is applied
  consistently across dev/preview/build; the syllabus screens only consume the
  shared components and repositories.
- The Playwright spec drives the local dev server at `/syllabusflow/`, not the
  root; deployment verification should load the built site at its Pages URL
  and confirm the `#/syllabus` and `#/subjects/:id` flows plus a reload.

## Tests

- `tests/academic-service.test.ts` — CRUD, trimming, duplicate scope, missing
  parents/records, invalid enums and values, chapter ordering, overview with
  flashcards and zero topics, and delete impact/cascade for exam, subject,
  chapter and topic.
- `e2e/syllabus.spec.ts` — full CRUD, duplicate validation, cancel semantics,
  focus restoration and 360px overflow/touch-target checks.

Run:

```
npm run typecheck
npm test
npx playwright test e2e/syllabus.spec.ts
```
