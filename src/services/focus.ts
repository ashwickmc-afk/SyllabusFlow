import type { Repositories } from '../data/repositories';
import { isValidIsoTimestamp } from '../domain/dates';
import { ValidationError, type FieldErrors } from '../domain/validation';
import { SESSION_TYPES, type SessionType } from '../types/constants';
import type { IsoTimestamp, StudySession } from '../types/models';

/**
 * Focus session services.
 *
 * The timer is intentionally modelled as a wall-clock state machine rather
 * than a counter. Every transition stores the instant it happened, so elapsed
 * time keeps moving correctly while a screen is unmounted (SPA navigation) or
 * the page is reloaded. All state transitions and snapshot helpers are pure and
 * live here so they can be unit tested without a DOM or IndexedDB.
 *
 * Saving a session is the only write path. It mirrors the result shape used by
 * the academic services so screens can render field errors without throwing.
 */

export type FocusFailure = {
  ok: false;
  message: string;
  errors: FieldErrors;
};

export type FocusResult<T> = { ok: true; value: T } | FocusFailure;

export type FocusTimerKind = 'focus' | 'break';
export type FocusTimerStatus = 'idle' | 'running' | 'paused' | 'completed';

/** Whole timer state. All instants are epoch milliseconds. */
export interface FocusTimerState {
  kind: FocusTimerKind;
  /** Planned length of this timer, in milliseconds. */
  durationMs: number;
  status: FocusTimerStatus;
  /** When this timer was first started. Null while idle. */
  begunAt: number | null;
  /** When the current running segment started. Null unless running. */
  segmentStartedAt: number | null;
  /** Active time accumulated by previous running segments. */
  accumulatedMs: number;
}

export interface FocusSessionDraft {
  type: SessionType;
  subjectId?: string;
  topicId?: string;
  notes?: string;
}

export interface FocusSnapshot {
  version: 1;
  timer: FocusTimerState;
  draft: FocusSessionDraft;
}

export interface RestoredFocusSnapshot {
  snapshot: FocusSnapshot;
  /** True when the timer ran out (or was already complete) while away. */
  finished: boolean;
}

/** Minimal Storage surface. The browser's localStorage and a test fake both fit. */
export interface FocusStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const FOCUS_TIMER_STORAGE_KEY = 'syllabusflow.focus.timer.v1';
export const MIN_FOCUS_MINUTES = 1;
export const MAX_FOCUS_MINUTES = 180;
export const MIN_SESSION_MINUTES = 1;
export const MAX_SESSION_MINUTES = 1_440;
/** Sessions shorter than this get an explicit save-or-discard confirmation. */
export const SHORT_SESSION_MS = 30_000;

const MILLISECONDS_PER_MINUTE = 60_000;

function failure(errors: FieldErrors, message = 'Please correct the highlighted fields.'): FocusFailure {
  return { ok: false, errors, message };
}

function fromError(error: unknown, fallback: string): FocusFailure {
  if (error instanceof ValidationError) {
    return { ok: false, errors: error.errors, message: error.message };
  }
  return {
    ok: false,
    errors: {},
    message: error instanceof Error ? error.message : fallback
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Rounds active milliseconds to whole minutes and clamps to the stored bounds. */
export function sessionMinutesFromMs(elapsedMs: number): number {
  const safe = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  return clamp(Math.round(safe / MILLISECONDS_PER_MINUTE), MIN_SESSION_MINUTES, MAX_SESSION_MINUTES);
}

/** Plain mm:ss. Minutes are not rolled into hours (custom focus can reach 180). */
export function formatClock(ms: number): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalSeconds = Math.ceil(safe / 1_000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function describeRemaining(ms: number): string {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  if (safe <= 0) return 'Time is up';
  const totalSeconds = Math.ceil(safe / 1_000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const minuteText = `${minutes} minute${minutes === 1 ? '' : 's'}`;
  const secondText = `${seconds} second${seconds === 1 ? '' : 's'}`;
  return `${minuteText} ${secondText} remaining`;
}

export function createTimer(
  kind: FocusTimerKind,
  durationMinutes: number,
  _now: number = Date.now()
): FocusTimerState {
  const minutes = clamp(
    Number.isFinite(durationMinutes) ? Math.round(durationMinutes) : MIN_FOCUS_MINUTES,
    MIN_FOCUS_MINUTES,
    MAX_FOCUS_MINUTES
  );
  return {
    kind,
    durationMs: minutes * MILLISECONDS_PER_MINUTE,
    status: 'idle',
    begunAt: null,
    segmentStartedAt: null,
    accumulatedMs: 0
  };
}

/** Active time so far, excluding pauses and capped at the planned duration. */
export function computeElapsedMs(timer: FocusTimerState, now: number): number {
  const base = Number.isFinite(timer.accumulatedMs) ? Math.max(0, timer.accumulatedMs) : 0;
  const running =
    timer.status === 'running' && timer.segmentStartedAt !== null
      ? Math.max(0, now - timer.segmentStartedAt)
      : 0;
  return Math.min(timer.durationMs, base + running);
}

export function computeRemainingMs(timer: FocusTimerState, now: number): number {
  return Math.max(0, timer.durationMs - computeElapsedMs(timer, now));
}

export function isTimerFinished(timer: FocusTimerState, now: number): boolean {
  return (
    timer.status === 'completed' ||
    (timer.status !== 'idle' && computeRemainingMs(timer, now) <= 0)
  );
}

export function startTimer(timer: FocusTimerState, now: number): FocusTimerState {
  if (timer.status === 'running') return timer;
  if (timer.status === 'paused') return resumeTimer(timer, now);
  return {
    ...timer,
    status: 'running',
    begunAt: now,
    segmentStartedAt: now,
    accumulatedMs: 0
  };
}

export function pauseTimer(timer: FocusTimerState, now: number): FocusTimerState {
  if (timer.status !== 'running') return timer;
  const elapsed = computeElapsedMs(timer, now);
  if (elapsed >= timer.durationMs) return completeTimer(timer);
  return {
    ...timer,
    status: 'paused',
    segmentStartedAt: null,
    accumulatedMs: elapsed
  };
}

export function resumeTimer(timer: FocusTimerState, now: number): FocusTimerState {
  if (timer.status !== 'paused') return timer;
  if (computeRemainingMs(timer, now) <= 0) return completeTimer(timer);
  return {
    ...timer,
    status: 'running',
    segmentStartedAt: now
  };
}

export function completeTimer(timer: FocusTimerState): FocusTimerState {
  return {
    ...timer,
    status: 'completed',
    segmentStartedAt: null,
    accumulatedMs: timer.durationMs
  };
}

export function resetTimer(timer: FocusTimerState): FocusTimerState {
  return {
    ...timer,
    status: 'idle',
    begunAt: null,
    segmentStartedAt: null,
    accumulatedMs: 0
  };
}

/* Snapshots -------------------------------------------------------------- */

export function serializeFocusSnapshot(timer: FocusTimerState, draft: FocusSessionDraft): string {
  const snapshot: FocusSnapshot = { version: 1, timer, draft };
  return JSON.stringify(snapshot);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isTimerKind(value: unknown): value is FocusTimerKind {
  return value === 'focus' || value === 'break';
}

function isTimerStatus(value: unknown): value is FocusTimerStatus {
  return value === 'idle' || value === 'running' || value === 'paused' || value === 'completed';
}

function parseTimer(value: unknown): FocusTimerState | null {
  if (!isPlainRecord(value)) return null;
  const { kind, status, durationMs, begunAt, segmentStartedAt, accumulatedMs } = value;

  if (!isTimerKind(kind) || !isTimerStatus(status)) return null;
  if (!isFiniteNumber(durationMs)) return null;
  if (durationMs < MILLISECONDS_PER_MINUTE || durationMs > MAX_FOCUS_MINUTES * MILLISECONDS_PER_MINUTE) {
    return null;
  }
  if (!isFiniteNumber(accumulatedMs) || accumulatedMs < 0) return null;
  if (begunAt !== null && !isFiniteNumber(begunAt)) return null;
  if (segmentStartedAt !== null && !isFiniteNumber(segmentStartedAt)) return null;

  if (status === 'idle' && begunAt !== null) return null;
  if (status === 'running' && (begunAt === null || segmentStartedAt === null)) return null;
  if (status === 'paused' && (begunAt === null || segmentStartedAt !== null)) return null;
  if (status === 'completed' && begunAt === null) return null;

  return {
    kind,
    status,
    durationMs,
    begunAt,
    segmentStartedAt,
    accumulatedMs: Math.min(accumulatedMs, durationMs)
  };
}

function parseOptionalString(value: unknown): string | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseDraft(value: unknown): FocusSessionDraft | null {
  if (!isPlainRecord(value)) return null;
  const type = value.type;
  if (typeof type !== 'string' || !SESSION_TYPES.includes(type as SessionType)) return null;

  const subjectId = parseOptionalString(value.subjectId);
  const topicId = parseOptionalString(value.topicId);
  const notes = parseOptionalString(value.notes);
  if (subjectId === null || topicId === null || notes === null) return null;

  return {
    type: type as SessionType,
    ...(subjectId ? { subjectId } : {}),
    ...(topicId ? { topicId } : {}),
    ...(notes ? { notes } : {})
  };
}

export function parseFocusSnapshot(raw: string | null): FocusSnapshot | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainRecord(parsed) || parsed.version !== 1) return null;

  const timer = parseTimer(parsed.timer);
  const draft = parseDraft(parsed.draft);
  if (!timer || !draft) return null;
  return { version: 1, timer, draft };
}

/**
 * Parses a snapshot and folds the wall clock forward. A running or paused
 * timer whose planned time has elapsed is returned as completed so the caller
 * can save or prompt instead of silently losing the session.
 */
export function restoreFocusSnapshot(raw: string | null, now: number): RestoredFocusSnapshot | null {
  const snapshot = parseFocusSnapshot(raw);
  if (!snapshot) return null;

  let timer = snapshot.timer;
  if (
    (timer.status === 'running' || timer.status === 'paused') &&
    computeRemainingMs(timer, now) <= 0
  ) {
    timer = completeTimer(timer);
  }
  return {
    snapshot: { ...snapshot, timer },
    finished: timer.status === 'completed'
  };
}

export function saveFocusSnapshot(
  storage: FocusStorage,
  timer: FocusTimerState,
  draft: FocusSessionDraft
): void {
  try {
    storage.setItem(FOCUS_TIMER_STORAGE_KEY, serializeFocusSnapshot(timer, draft));
  } catch {
    // Storage can be unavailable (private mode, quota). Persistence is best effort.
  }
}

export function loadFocusSnapshot(
  storage: FocusStorage,
  now: number
): RestoredFocusSnapshot | null {
  let raw: string | null = null;
  try {
    raw = storage.getItem(FOCUS_TIMER_STORAGE_KEY);
  } catch {
    return null;
  }
  return restoreFocusSnapshot(raw, now);
}

export function clearFocusSnapshot(storage: FocusStorage): void {
  try {
    storage.removeItem(FOCUS_TIMER_STORAGE_KEY);
  } catch {
    // Ignore storage failures for the same reason as above.
  }
}

/* Saving, history and summaries ------------------------------------------ */

export interface FocusSessionInput {
  type: SessionType;
  /** Original start instant, as a canonical UTC ISO string. */
  startedAt: IsoTimestamp;
  /** Stop instant, as a canonical UTC ISO string. */
  endedAt: IsoTimestamp;
  /**
   * Active timer milliseconds (pauses excluded). Falls back to the wall-clock
   * difference between the two timestamps when omitted.
   */
  durationMs?: number;
  subjectId?: string;
  topicId?: string;
  notes?: string;
}

function cleanOptional(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Validates and saves one focus session. References are checked before the
 * repository write so the UI can name the exact missing record; the repository
 * repeats the same checks transactionally.
 */
export async function saveFocusSession(
  repositories: Repositories,
  input: FocusSessionInput
): Promise<FocusResult<StudySession>> {
  const errors: FieldErrors = {};

  if (!SESSION_TYPES.includes(input.type)) {
    errors.type = ['Choose a valid session type.'];
  }

  const startedValid = isValidIsoTimestamp(input.startedAt);
  const endedValid = isValidIsoTimestamp(input.endedAt);
  if (!startedValid) {
    errors.startedAt = ['The session start time is missing or invalid.'];
  }
  if (!endedValid) {
    errors.endedAt = ['The session end time is missing or invalid.'];
  }
  if (startedValid && endedValid && input.endedAt < input.startedAt) {
    errors.endedAt = ['The session cannot end before it starts.'];
  }

  if (
    input.durationMs !== undefined &&
    (!isFiniteNumber(input.durationMs) || input.durationMs < 0)
  ) {
    errors.durationMinutes = ['The elapsed time could not be read.'];
  }

  const notes = cleanOptional(input.notes);
  if (notes && notes.length > 5_000) {
    errors.notes = ['Keep notes to 5,000 characters or fewer.'];
  }

  let subjectId = cleanOptional(input.subjectId);
  const topicId = cleanOptional(input.topicId);

  if (topicId) {
    const topic = await repositories.topics.get(topicId);
    if (!topic) {
      errors.topicId = ['That topic no longer exists. Choose another topic.'];
    } else if (subjectId) {
      const subject = await repositories.subjects.get(subjectId);
      if (!subject) {
        errors.subjectId = ['That subject no longer exists. Choose another subject.'];
      } else if (topic.subjectId !== subjectId) {
        errors.topicId = ['That topic belongs to a different subject.'];
      }
    } else {
      // A topic implies its subject; keep the saved record self-consistent.
      subjectId = topic.subjectId;
    }
  } else if (subjectId) {
    const subject = await repositories.subjects.get(subjectId);
    if (!subject) {
      errors.subjectId = ['That subject no longer exists. Choose another subject.'];
    }
  }

  if (Object.keys(errors).length > 0) {
    return failure(
      errors,
      errors.topicId?.[0] ??
        errors.subjectId?.[0] ??
        errors.notes?.[0] ??
        'Please correct the highlighted fields.'
    );
  }

  const elapsedMs =
    input.durationMs !== undefined
      ? input.durationMs
      : Date.parse(input.endedAt) - Date.parse(input.startedAt);
  const durationMinutes = sessionMinutesFromMs(elapsedMs);

  try {
    const value = await repositories.studySessions.create({
      type: input.type,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      durationMinutes,
      ...(subjectId ? { subjectId } : {}),
      ...(topicId ? { topicId } : {}),
      ...(notes ? { notes } : {})
    });
    return { ok: true, value };
  } catch (error) {
    return fromError(error, 'The focus session could not be saved.');
  }
}

export interface FocusHistoryItem {
  session: StudySession;
  subjectName?: string;
  topicName?: string;
}

/** Most recent sessions first, joined to their subject and topic names. */
export async function listRecentFocusSessions(
  repositories: Repositories,
  limit = 12
): Promise<FocusHistoryItem[]> {
  if (limit <= 0) return [];
  const [sessions, subjects, topics] = await Promise.all([
    repositories.studySessions.getAll(),
    repositories.subjects.getAll(),
    repositories.topics.getAll()
  ]);
  const subjectNames = new Map(subjects.map((subject) => [subject.id, subject.name]));
  const topicNames = new Map(topics.map((topic) => [topic.id, topic.name]));

  return sessions
    .slice()
    .sort(
      (a, b) =>
        b.endedAt.localeCompare(a.endedAt) ||
        b.startedAt.localeCompare(a.startedAt)
    )
    .slice(0, Math.floor(limit))
    .map((session) => ({
      session,
      ...(session.subjectId ? { subjectName: subjectNames.get(session.subjectId) } : {}),
      ...(session.topicId ? { topicName: topicNames.get(session.topicId) } : {})
    }));
}

/** Sum of recorded focus minutes whose original start falls in the last 7 days. */
export async function getWeeklyFocusMinutes(
  repositories: Repositories,
  nowMs: number = Date.now()
): Promise<number> {
  const sessions = await repositories.studySessions.getAll();
  const cutoff = nowMs - 7 * 24 * 60 * 60 * 1_000;
  return sessions.reduce((total, session) => {
    const started = Date.parse(session.startedAt);
    if (!Number.isFinite(started) || started < cutoff || started > nowMs) return total;
    return total + session.durationMinutes;
  }, 0);
}

export async function deleteFocusSession(
  repositories: Repositories,
  id: string
): Promise<FocusResult<boolean>> {
  try {
    const removed = await repositories.studySessions.remove(id);
    return { ok: true, value: removed };
  } catch (error) {
    return fromError(error, 'The focus session could not be deleted.');
  }
}
