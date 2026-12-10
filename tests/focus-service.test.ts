import 'fake-indexeddb/auto';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp,
  clearFocusSnapshot,
  completeTimer,
  computeElapsedMs,
  computeRemainingMs,
  createTimer,
  deleteFocusSession,
  describeRemaining,
  FOCUS_TIMER_STORAGE_KEY,
  formatClock,
  getWeeklyFocusMinutes,
  isTimerFinished,
  listRecentFocusSessions,
  loadFocusSnapshot,
  parseFocusSnapshot,
  pauseTimer,
  resetTimer,
  restoreFocusSnapshot,
  resumeTimer,
  saveFocusSession,
  saveFocusSnapshot,
  serializeFocusSnapshot,
  sessionMinutesFromMs,
  startTimer,
  type FocusStorage,
  type FocusTimerState
} from '../src/services/focus';
import type { Repositories } from '../src/data/repositories';
import { openTestDatabase } from './helpers';

const MINUTE = 60_000;
const START = '2026-01-10T09:00:00.000Z';

class MemoryStorage implements FocusStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

async function seedSubject(
  repositories: Repositories,
  label = 'Biology'
): Promise<{ subjectId: string; topicId: string }> {
  const exam = await repositories.exams.create({ name: `${label} exam` });
  const subject = await repositories.subjects.create({ examId: exam.id, name: label });
  const chapter = await repositories.chapters.create({
    subjectId: subject.id,
    name: `${label} chapter`,
    position: 0
  });
  const topic = await repositories.topics.create({
    chapterId: chapter.id,
    subjectId: subject.id,
    name: `${label} topic`,
    status: 'learning',
    reviewStage: 0
  });
  return { subjectId: subject.id, topicId: topic.id };
}

/* Pure timer maths ------------------------------------------------------- */

test('formatClock renders a stable mm:ss clock without rolling into hours', () => {
  assert.equal(formatClock(25 * MINUTE), '25:00');
  assert.equal(formatClock(90_000), '01:30');
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(-5_000), '00:00');
  assert.equal(formatClock(180 * MINUTE), '180:00');
});

test('clamp, rounding and session minute bounds are defensive', () => {
  assert.equal(clamp(5, 1, 10), 5);
  assert.equal(clamp(-5, 1, 10), 1);
  assert.equal(clamp(50, 1, 10), 10);

  assert.equal(sessionMinutesFromMs(0), 1);
  assert.equal(sessionMinutesFromMs(29_000), 1);
  assert.equal(sessionMinutesFromMs(30_000), 1);
  assert.equal(sessionMinutesFromMs(89_000), 1);
  assert.equal(sessionMinutesFromMs(90_000), 2);
  assert.equal(sessionMinutesFromMs(25 * MINUTE), 25);
  assert.equal(sessionMinutesFromMs(1_441 * MINUTE), 1_440);
  assert.equal(sessionMinutesFromMs(Number.NaN), 1);
});

test('elapsed and remaining follow wall-clock timestamps while running', () => {
  const timer = startTimer(createTimer('focus', 25), 1_000);
  assert.equal(timer.status, 'running');
  assert.equal(timer.begunAt, 1_000);
  assert.equal(timer.segmentStartedAt, 1_000);

  assert.equal(computeElapsedMs(timer, 1_000 + 5 * MINUTE), 5 * MINUTE);
  assert.equal(computeRemainingMs(timer, 1_000 + 5 * MINUTE), 20 * MINUTE);
  assert.equal(isTimerFinished(timer, 1_000 + 5 * MINUTE), false);

  assert.equal(computeRemainingMs(timer, 1_000 + 25 * MINUTE), 0);
  assert.equal(computeElapsedMs(timer, 1_000 + 40 * MINUTE), 25 * MINUTE);
  assert.equal(isTimerFinished(timer, 1_000 + 40 * MINUTE), true);
});

test('paused time is excluded from elapsed time', () => {
  const started = startTimer(createTimer('focus', 25), 0);
  const paused = pauseTimer(started, 5 * MINUTE);
  assert.equal(paused.status, 'paused');
  assert.equal(paused.accumulatedMs, 5 * MINUTE);
  assert.equal(paused.segmentStartedAt, null);

  // The wall clock moves far forward while paused; active time must not move.
  assert.equal(computeElapsedMs(paused, 20 * MINUTE), 5 * MINUTE);
  assert.equal(computeRemainingMs(paused, 20 * MINUTE), 20 * MINUTE);

  const resumed = resumeTimer(paused, 20 * MINUTE);
  assert.equal(resumed.status, 'running');
  assert.equal(resumed.segmentStartedAt, 20 * MINUTE);
  assert.equal(computeElapsedMs(resumed, 22 * MINUTE), 7 * MINUTE);
  assert.equal(computeRemainingMs(resumed, 22 * MINUTE), 18 * MINUTE);
});

test('state transitions keep a single coherent timer shape', () => {
  const idle = createTimer('focus', 25, 0);
  assert.equal(idle.status, 'idle');
  assert.equal(idle.begunAt, null);

  const running = startTimer(idle, 100);
  const paused = pauseTimer(running, 100 + MINUTE);
  const resumed = resumeTimer(paused, 100 + 2 * MINUTE);
  const completed = completeTimer(resumed);

  assert.equal(running.status, 'running');
  assert.equal(paused.status, 'paused');
  assert.equal(resumed.status, 'running');
  assert.equal(completed.status, 'completed');
  assert.equal(completed.accumulatedMs, completed.durationMs);
  assert.equal(completed.segmentStartedAt, null);

  const reset = resetTimer(completed);
  assert.equal(reset.status, 'idle');
  assert.equal(reset.begunAt, null);
  assert.equal(reset.accumulatedMs, 0);
});

test('pausing a timer whose time has run out completes it', () => {
  const running = startTimer(createTimer('focus', 1), 0);
  const result = pauseTimer(running, 2 * MINUTE);
  assert.equal(result.status, 'completed');
  assert.equal(computeRemainingMs(result, 2 * MINUTE), 0);
});

/* Snapshots -------------------------------------------------------------- */

test('snapshot serialise/parse/restore round-trips timer and draft', () => {
  const storage = new MemoryStorage();
  const timer = pauseTimer(startTimer(createTimer('focus', 50), 1_000), 1_000 + 10 * MINUTE);
  const draft = {
    type: 'revision' as const,
    subjectId: 'subject-1',
    topicId: 'topic-1',
    notes: 'Cell respiration'
  };

  saveFocusSnapshot(storage, timer, draft);
  const raw = storage.getItem(FOCUS_TIMER_STORAGE_KEY);
  assert.ok(raw);

  const restored = loadFocusSnapshot(storage, 1_000 + 10 * MINUTE);
  assert.ok(restored);
  assert.equal(restored.finished, false);
  assert.deepEqual(restored.snapshot.timer, timer);
  assert.deepEqual(restored.snapshot.draft, draft);

  const parsed = parseFocusSnapshot(raw);
  assert.ok(parsed);
  assert.equal(parsed.version, 1);

  clearFocusSnapshot(storage);
  assert.equal(storage.getItem(FOCUS_TIMER_STORAGE_KEY), null);
  assert.equal(loadFocusSnapshot(storage, 0), null);
});

test('snapshot parsing rejects malformed and inconsistent data', () => {
  assert.equal(parseFocusSnapshot(null), null);
  assert.equal(parseFocusSnapshot('not-json'), null);
  assert.equal(parseFocusSnapshot('{}'), null);

  const timer = createTimer('focus', 25, 0);
  const draft = { type: 'study' as const };
  const valid = JSON.parse(serializeFocusSnapshot(timer, draft)) as Record<string, unknown>;

  assert.equal(parseFocusSnapshot(JSON.stringify({ ...valid, version: 2 })), null);
  assert.equal(
    parseFocusSnapshot(
      JSON.stringify({
        ...valid,
        timer: { ...(valid.timer as object), status: 'broken' }
      })
    ),
    null
  );
  assert.equal(
    parseFocusSnapshot(
      JSON.stringify({
        ...valid,
        timer: { ...(valid.timer as object), durationMs: 500 }
      })
    ),
    null
  );
  assert.equal(
    parseFocusSnapshot(
      JSON.stringify({
        ...valid,
        timer: {
          ...(valid.timer as object),
          status: 'running',
          begunAt: 1,
          segmentStartedAt: null
        }
      })
    ),
    null
  );
  assert.equal(
    parseFocusSnapshot(
      JSON.stringify({
        ...valid,
        draft: { type: 'lecture' }
      })
    ),
    null
  );
});

test('restore folds a timer that finished while away into completed', () => {
  const storage = new MemoryStorage();
  const timer = startTimer(createTimer('focus', 25), 0);
  saveFocusSnapshot(storage, timer, { type: 'study' });

  const restored = loadFocusSnapshot(storage, 25 * MINUTE + 5_000);
  assert.ok(restored);
  assert.equal(restored.finished, true);
  assert.equal(restored.snapshot.timer.status, 'completed');
  assert.equal(computeRemainingMs(restored.snapshot.timer, 25 * MINUTE + 5_000), 0);

  // A paused timer with enough accumulated time is treated the same way.
  const paused = pauseTimer(startTimer(createTimer('focus', 1), 0), 2 * MINUTE);
  const pausedRestored = restoreFocusSnapshot(
    serializeFocusSnapshot(paused, { type: 'study' }),
    10 * MINUTE
  );
  assert.ok(pausedRestored);
  assert.equal(pausedRestored.finished, true);
  assert.equal(pausedRestored.snapshot.timer.status, 'completed');
});

/* Saving ---------------------------------------------------------------- */

test('saveFocusSession derives duration, trims notes and infers the subject from a topic', async () => {
  const db = await openTestDatabase();
  try {
    const graph = await seedSubject(db.repositories);

    const result = await saveFocusSession(db.repositories, {
      type: 'study',
      startedAt: START,
      endedAt: '2026-01-10T09:25:00.000Z',
      durationMs: 25 * MINUTE,
      topicId: graph.topicId,
      notes: '  Deep work on respiration  '
    });

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.value.durationMinutes, 25);
    assert.equal(result.value.subjectId, graph.subjectId);
    assert.equal(result.value.topicId, graph.topicId);
    assert.equal(result.value.notes, 'Deep work on respiration');
    assert.equal(result.value.startedAt, START);
    assert.equal(result.value.endedAt, '2026-01-10T09:25:00.000Z');
    assert.equal(await db.repositories.studySessions.count(), 1);
  } finally {
    await db.close();
  }
});

test('saveFocusSession rejects bad timestamps and backwards ranges', async () => {
  const db = await openTestDatabase();
  try {
    const badStart = await saveFocusSession(db.repositories, {
      type: 'study',
      startedAt: 'not-a-timestamp',
      endedAt: START
    });
    assert.equal(badStart.ok, false);
    if (!badStart.ok) assert.ok(badStart.errors.startedAt);

    const backwards = await saveFocusSession(db.repositories, {
      type: 'study',
      startedAt: '2026-01-10T10:00:00.000Z',
      endedAt: START
    });
    assert.equal(backwards.ok, false);
    if (!backwards.ok) assert.ok(backwards.errors.endedAt);

    const wrongType = await saveFocusSession(db.repositories, {
      // Deliberately outside the SessionType union to exercise runtime validation.
      type: 'lecture' as never,
      startedAt: START,
      endedAt: '2026-01-10T09:30:00.000Z'
    });
    assert.equal(wrongType.ok, false);
    if (!wrongType.ok) assert.ok(wrongType.errors.type);

    assert.equal(await db.repositories.studySessions.count(), 0);
  } finally {
    await db.close();
  }
});

test('saveFocusSession clamps short and oversized durations to the stored bounds', async () => {
  const db = await openTestDatabase();
  try {
    const short = await saveFocusSession(db.repositories, {
      type: 'study',
      startedAt: START,
      endedAt: '2026-01-10T09:00:10.000Z',
      durationMs: 10_000
    });
    assert.equal(short.ok, true);
    if (short.ok) assert.equal(short.value.durationMinutes, 1);

    const oversized = await saveFocusSession(db.repositories, {
      type: 'revision',
      startedAt: START,
      endedAt: '2026-01-10T09:00:01.000Z',
      durationMs: 1_441 * MINUTE
    });
    assert.equal(oversized.ok, true);
    if (oversized.ok) assert.equal(oversized.value.durationMinutes, 1_440);
  } finally {
    await db.close();
  }
});

test('saveFocusSession reports missing and mismatched subject/topic references', async () => {
  const db = await openTestDatabase();
  try {
    const graph = await seedSubject(db.repositories, 'Biology');
    const other = await seedSubject(db.repositories, 'Physics');

    const missingSubject = await saveFocusSession(db.repositories, {
      type: 'study',
      startedAt: START,
      endedAt: '2026-01-10T09:10:00.000Z',
      subjectId: 'missing-subject'
    });
    assert.equal(missingSubject.ok, false);
    if (!missingSubject.ok) assert.ok(missingSubject.errors.subjectId);
    if (!missingSubject.ok) assert.match(missingSubject.message, /subject/i);

    const missingTopic = await saveFocusSession(db.repositories, {
      type: 'study',
      startedAt: START,
      endedAt: '2026-01-10T09:10:00.000Z',
      topicId: 'missing-topic'
    });
    assert.equal(missingTopic.ok, false);
    if (!missingTopic.ok) assert.ok(missingTopic.errors.topicId);

    const mismatched = await saveFocusSession(db.repositories, {
      type: 'study',
      startedAt: START,
      endedAt: '2026-01-10T09:10:00.000Z',
      subjectId: other.subjectId,
      topicId: graph.topicId
    });
    assert.equal(mismatched.ok, false);
    if (!mismatched.ok) {
      assert.ok(mismatched.errors.topicId);
      assert.match(mismatched.message, /different subject/i);
    }

    assert.equal(await db.repositories.studySessions.count(), 0);
  } finally {
    await db.close();
  }
});

/* History ---------------------------------------------------------------- */

test('listRecentFocusSessions orders newest first, joins names and respects the limit', async () => {
  const db = await openTestDatabase();
  try {
    const graph = await seedSubject(db.repositories);

    await db.repositories.studySessions.create({
      type: 'study',
      startedAt: '2026-01-01T09:00:00.000Z',
      endedAt: '2026-01-01T09:25:00.000Z',
      durationMinutes: 25,
      subjectId: graph.subjectId,
      topicId: graph.topicId
    });
    await db.repositories.studySessions.create({
      type: 'revision',
      startedAt: '2026-01-02T09:00:00.000Z',
      endedAt: '2026-01-02T09:10:00.000Z',
      durationMinutes: 10
    });
    await db.repositories.studySessions.create({
      type: 'study',
      startedAt: '2026-01-03T09:00:00.000Z',
      endedAt: '2026-01-03T09:50:00.000Z',
      durationMinutes: 50
    });

    const all = await listRecentFocusSessions(db.repositories, 12);
    assert.equal(all.length, 3);
    assert.deepEqual(
      all.map((item) => item.session.durationMinutes),
      [50, 10, 25]
    );
    const withSubject = all[2];
    assert.ok(withSubject);
    assert.equal(withSubject.subjectName, 'Biology');
    assert.equal(withSubject.topicName, 'Biology topic');

    const limited = await listRecentFocusSessions(db.repositories, 2);
    assert.equal(limited.length, 2);
    assert.deepEqual(
      limited.map((item) => item.session.durationMinutes),
      [50, 10]
    );

    assert.deepEqual(await listRecentFocusSessions(db.repositories, 0), []);
  } finally {
    await db.close();
  }
});

test('getWeeklyFocusMinutes sums only sessions started in the last seven days', async () => {
  const db = await openTestDatabase();
  try {
    const now = Date.parse('2026-01-15T12:00:00.000Z');
    const sessions: Array<{ startedAt: string; durationMinutes: number }> = [
      { startedAt: '2026-01-14T12:00:00.000Z', durationMinutes: 30 },
      { startedAt: '2026-01-10T12:00:00.000Z', durationMinutes: 20 },
      { startedAt: '2026-01-07T12:00:00.000Z', durationMinutes: 99 },
      { startedAt: '2026-01-16T12:00:00.000Z', durationMinutes: 10 }
    ];
    for (const session of sessions) {
      const ended = new Date(Date.parse(session.startedAt) + session.durationMinutes * MINUTE);
      await db.repositories.studySessions.create({
        type: 'study',
        startedAt: session.startedAt,
        endedAt: ended.toISOString(),
        durationMinutes: session.durationMinutes
      });
    }

    assert.equal(await getWeeklyFocusMinutes(db.repositories, now), 50);
  } finally {
    await db.close();
  }
});

test('deleteFocusSession removes one session without touching the rest', async () => {
  const db = await openTestDatabase();
  try {
    const first = await db.repositories.studySessions.create({
      type: 'study',
      startedAt: START,
      endedAt: '2026-01-10T09:25:00.000Z',
      durationMinutes: 25
    });
    await db.repositories.studySessions.create({
      type: 'revision',
      startedAt: '2026-01-11T09:00:00.000Z',
      endedAt: '2026-01-11T09:10:00.000Z',
      durationMinutes: 10
    });

    const removed = await deleteFocusSession(db.repositories, first.id);
    assert.equal(removed.ok, true);
    if (removed.ok) assert.equal(removed.value, true);
    assert.equal(await db.repositories.studySessions.count(), 1);
  } finally {
    await db.close();
  }
});

test('describeRemaining produces meaningful accessible text', () => {
  assert.equal(describeRemaining(0), 'Time is up');
  assert.equal(describeRemaining(25 * MINUTE), '25 minutes 0 seconds remaining');
  assert.equal(describeRemaining(61_000), '1 minute 1 second remaining');
});

test('a timer object survives a JSON round trip without extra fields', () => {
  const timer: FocusTimerState = startTimer(createTimer('break', 5), 500);
  const clone = JSON.parse(JSON.stringify(timer)) as FocusTimerState;
  assert.deepEqual(clone, timer);
});
