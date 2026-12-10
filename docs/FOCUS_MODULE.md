# Focus Sessions module

The Focus Sessions screen (`/#/focus`) is a local, pause-aware study timer. It
lives in this browser only: there are no accounts, no sync and no network calls.
This document describes the timer state machine, how an in-flight timer is
persisted, the rules used when a session is saved, the accessibility contract,
and what is intentionally out of scope for this phase.

## Files

| File | Purpose |
| --- | --- |
| `src/services/focus.ts` | Pure timer maths, snapshot (de)serialisation, and repository-backed save / history / weekly-summary / delete functions. |
| `src/screens/focus.ts` | The screen itself: timer card, presets, setup fields, live status region, history list and weekly metric. |
| `src/styles/focus.css` | Layout and visual treatment, including responsive and reduced-motion behaviour. |
| `tests/focus-service.test.ts` | Unit tests for the service layer (`node:test`). |
| `e2e/focus.spec.ts` | Playwright coverage of the real screen with a fake clock. |

The route is registered in `src/routes.ts` and its stylesheet is imported from
`src/styles/index.css`; the page returns `title: 'Focus sessions'`, which the
router uses for `document.title`.

## Timer model

The timer is **not** a counter that ticks down. It is a small wall-clock state
machine so that it keeps running correctly when the screen is unmounted (SPA
navigation) or the page is reloaded.

`FocusTimerState` (epoch milliseconds everywhere):

```ts
interface FocusTimerState {
  kind: 'focus' | 'break';
  durationMs: number;          // planned length
  status: 'idle' | 'running' | 'paused' | 'completed';
  begunAt: number | null;      // first ever start; null while idle
  segmentStartedAt: number | null; // start of the current running segment
  accumulatedMs: number;       // active time from previous segments
}
```

Elapsed active time is always derived, never stored as a countdown:

```ts
elapsed = min(durationMs, accumulatedMs
  + (status === 'running' ? now - segmentStartedAt : 0));
remaining = max(0, durationMs - elapsed);
```

This makes paused time, background tabs and full reloads fall out naturally:
only `now - segmentStartedAt` matters for a running timer.

### Transitions

```
idle ──start──▶ running ──pause──▶ paused
  ▲               │   ▲               │
  │               │   └────resume─────┘
  │               ▼                   │
  └──reset── completed ◀──pause when time already up──┘
```

* `startTimer` records `begunAt = segmentStartedAt = now`, `accumulatedMs = 0`.
* `pauseTimer` folds `now - segmentStartedAt` into `accumulatedMs` and clears
  the segment. If the planned time is already spent, it completes instead.
* `resumeTimer` starts a fresh segment at `now`.
* `completeTimer` sets `accumulatedMs = durationMs` and status `completed`.
* `resetTimer` returns to `idle` and clears every instant.

The screen keeps one module-level controller above the DOM. A screen render
subscribes to a 500ms pulse only while a timer is running; the pulse is stopped
on pause, completion, reset and when the screen detaches. A generation token and
an `isConnected` guard ensure a stale interval can never write into a detached
DOM tree.

## Persistence and erase-all

An in-flight snapshot (`{ version: 1, timer, draft }`, where `draft` holds the
session type and optional subject/topic/notes) is written to the internal
IndexedDB `meta` store under the key `syllabusflow.focus.timer.v1`.

The `meta` store is part of the same `Storage` database as the rest of the
product, so **Settings → Erase all data removes the focus snapshot atomically**
along with every other record. There is deliberately no `localStorage` copy that
could survive an erase, and no subject/topic identifiers are left behind after a
wipe.

Writes are serialised through a promise queue so rapid start/pause/resume
transitions cannot interleave. Loading validates the snapshot defensively; an
unknown version, malformed JSON or an inconsistent timer shape is discarded and
the screen starts idle. A running or paused timer whose planned time elapsed
while away is folded forward to `completed` and auto-saved on the next render.

Break timers are tracked the same way while on the screen but are **never
saved**: a finished break is marked handled and its snapshot cleared.

## Save rules

A focus session is only written through `saveFocusSession(repositories, input)`,
which returns `{ ok: true, value }` or `{ ok: false, message, errors }` and never
throws for expected failures.

* **Type** must be one of `study`, `revision`, `practice`.
* **Timestamps** must be canonical UTC ISO strings and `endedAt >= startedAt`.
* **Duration** is the rounded *active* elapsed minutes (pauses excluded),
  clamped to `1–1440` inclusive. A sub-minute session records as 1 minute.
* **References**: an unknown `subjectId`/`topicId` is rejected with a message
  naming the missing record. A topic that belongs to a different subject is
  rejected. A topic without a subject infers the topic's subject so the saved
  record stays self-consistent.
* **Notes** are trimmed and capped at 5,000 characters.

When the user stops a running timer the clock is frozen first, so the saved
range matches what was on screen. Sessions under 30 seconds prompt a clear
save-or-discard confirmation instead of silently recording a full minute.

If the repository write fails, the timer remains `completed` and the history is
left untouched; an inline status plus a toast explain the problem and a **Retry
save** button appears. History never updates on a failed save.

Natural completion uses the instant the clock hit zero as `endedAt`; a manual
stop uses the frozen stop instant. Pauses are excluded from the recorded
duration in both cases.

A natural completion and the user pressing **Stop & save** at the same moment
cannot double-save: completion flips the status synchronously and a
`finalizing` guard swallows the second attempt.

## History and weekly metric

The history card shows the **last 12** completed focus sessions, newest first by
`endedAt` then `startedAt`. Each row shows a local date/time, the rounded
duration, a type badge with a text label (never colour alone), the joined
subject/topic names (or an explicit "No subject or topic linked") and any notes.
Deleting a row asks for confirmation and removes only that session.

The weekly metric sums `durationMinutes` for sessions whose original start falls
within the last seven days. An honest empty state is shown before any session
exists.

## Accessibility

* Exactly one `<h1>` via `createPage` ("Focus sessions"); supporting cards use
  `<h2>` and the empty state uses `<h3>`.
* The progress ring is a `role="progressbar"` with live `aria-valuenow` and a
  human-readable `aria-valuetext` ("23 minutes 0 seconds remaining").
* A single polite `role="status"` region announces only meaningful changes —
  start, pause, resume, completion, save success and errors — not every tick.
* All interactive controls use focus-visible styling and sit on at least 44px
  touch targets; selected presets are marked with `aria-pressed` and a visible
  border/background, not colour alone.
* Presets and setup fields lock while a timer is running or paused.
* Reduced-motion and responsive rules keep the ring, controls and history usable
  down to a 360px viewport without horizontal overflow.

## Test coverage

`tests/focus-service.test.ts` covers the pure state machine, snapshot round
trips and rejection of malformed snapshots, save validation (timestamps, type,
durations, references), history ordering/joins, the seven-day sum and deletion.

`e2e/focus.spec.ts` drives the real screen with `page.clock`: start, pause,
resume, survival across SPA navigation, natural completion and save, the weekly
total, a single saved row (no double save), manual stop, 44px targets and no
horizontal overflow at 360px. `e2e/app.spec.ts` additionally asserts the
document title and overflow for the route at 360px and 1440px.

## Deferred items

* No notifications, sound or `document.title` countdown while the tab is
  backgrounded; the timer relies on wall-clock maths when you return.
* No break history or focus statistics beyond the seven-day total.
* No editing of a saved session beyond delete; no cross-device sync.
* Pomodoro-style auto-cycling (focus → break → focus) is not automated; the
  completion state only offers a one-tap **Start break**.
