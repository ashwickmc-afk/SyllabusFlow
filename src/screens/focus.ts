import { getRepositories, getStorage } from '../data';
import { formatIsoTimestamp } from '../domain/dates';
import type { ScreenResult } from '../routes';
import {
  confirmAction,
  createBadge,
  createButton,
  createCard,
  createEmptyState,
  createField,
  createProgressRing,
  createSelect,
  showToast
} from '../ui/components';
import { h } from '../ui/dom';
import { createIcon, type IconName } from '../ui/icons';
import { createPage } from '../ui/page';
import {
  completeTimer,
  computeElapsedMs,
  computeRemainingMs,
  createTimer,
  deleteFocusSession,
  describeRemaining,
  FOCUS_TIMER_STORAGE_KEY,
  formatClock,
  getWeeklyFocusMinutes,
  listRecentFocusSessions,
  MAX_FOCUS_MINUTES,
  MIN_FOCUS_MINUTES,
  pauseTimer,
  resetTimer,
  restoreFocusSnapshot,
  resumeTimer,
  saveFocusSession,
  serializeFocusSnapshot,
  sessionMinutesFromMs,
  SHORT_SESSION_MS,
  startTimer,
  type FocusHistoryItem,
  type FocusSessionDraft,
  type FocusTimerKind,
  type FocusTimerState
} from '../services/focus';
import type { SessionType } from '../types/constants';
import type { StudySession } from '../types/models';

/* Session metadata -------------------------------------------------------- */

const SESSION_LABELS: Record<SessionType, string> = {
  study: 'Study',
  revision: 'Revision',
  practice: 'Practice'
};

const SESSION_TONES: Record<SessionType, 'accent' | 'violet' | 'sage'> = {
  study: 'accent',
  revision: 'violet',
  practice: 'sage'
};

interface Preset {
  id: string;
  label: string;
  kind: FocusTimerKind;
  minutes: number;
}

const PRESETS: readonly Preset[] = [
  { id: 'focus-25', label: 'Focus', kind: 'focus', minutes: 25 },
  { id: 'deep-50', label: 'Deep focus', kind: 'focus', minutes: 50 },
  { id: 'short-break', label: 'Short break', kind: 'break', minutes: 5 },
  { id: 'long-break', label: 'Long break', kind: 'break', minutes: 10 }
];

const DEFAULT_PRESET_ID = 'focus-25';
const RECENT_LIMIT = 12;
const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/* Module-level controller -------------------------------------------------
 * Keeping the timer above the screen means SPA navigation cannot reset it.
 * Only wall-clock instants are stored; a detached screen stops its interval,
 * and the next render recomputes elapsed time from Date.now().
 * ------------------------------------------------------------------------ */

interface FocusController {
  timer: FocusTimerState;
  draft: FocusSessionDraft;
  saved: boolean;
  finalizing: boolean;
  pendingDurationMs: number | null;
  pendingEndedAt: number | null;
  tickId: number | null;
}

let controller: FocusController | null = null;
const focusSubscribers = new Set<() => void>();
let pulseGeneration = 0;
let hydrationPromise: Promise<void> | null = null;
let persistenceQueue: Promise<void> = Promise.resolve();

function createController(timer: FocusTimerState, draft: FocusSessionDraft): FocusController {
  return {
    timer,
    draft,
    saved: false,
    finalizing: false,
    pendingDurationMs: null,
    pendingEndedAt: null,
    tickId: null
  };
}

/**
 * The in-flight timer lives in the internal IndexedDB `meta` store rather than
 * localStorage. That keeps the snapshot inside the same database as the rest of
 * the product, so Settings → Erase all data removes it atomically.
 */
async function readPersistedSnapshot(): Promise<string | null> {
  try {
    const storage = await getStorage();
    const value = await storage.transaction(['meta'], 'readonly', async (tx) => {
      const record = await tx.store('meta').get(FOCUS_TIMER_STORAGE_KEY);
      return record?.value ?? null;
    });
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

async function writePersistedSnapshot(value: string | null): Promise<void> {
  const storage = await getStorage();
  if (value === null) {
    await storage.transaction(['meta'], 'readwrite', async (tx) => {
      await tx.store('meta').delete(FOCUS_TIMER_STORAGE_KEY);
    });
    return;
  }
  await storage.transaction(['meta'], 'readwrite', async (tx) => {
    await tx.store('meta').put({
      key: FOCUS_TIMER_STORAGE_KEY,
      value,
      updatedAt: new Date().toISOString()
    });
  });
}

function queuePersistence(value: string | null): void {
  persistenceQueue = persistenceQueue
    .catch(() => undefined)
    .then(() => writePersistedSnapshot(value))
    .catch(() => undefined);
}

function hydrateController(): Promise<void> {
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      const raw = await readPersistedSnapshot();
      if (controller) return;
      const restored = restoreFocusSnapshot(raw, Date.now());
      controller = createController(
        restored ? restored.snapshot.timer : createTimer('focus', 25),
        restored ? restored.snapshot.draft : { type: 'study' }
      );
    })();
  }
  return hydrationPromise;
}

function getController(): FocusController {
  if (!controller) {
    controller = createController(createTimer('focus', 25), { type: 'study' });
  }
  return controller;
}

function persistController(): void {
  const current = getController();
  if (current.saved || current.timer.status === 'idle') {
    queuePersistence(null);
    return;
  }
  queuePersistence(serializeFocusSnapshot(current.timer, current.draft));
}

function stopPulse(): void {
  const current = getController();
  if (current.tickId !== null) {
    window.clearInterval(current.tickId);
    current.tickId = null;
  }
}

function syncPulse(): void {
  const current = getController();
  if (current.timer.status !== 'running' || focusSubscribers.size === 0) {
    stopPulse();
    return;
  }
  if (current.tickId !== null) return;

  current.tickId = window.setInterval(() => {
    if (focusSubscribers.size === 0) {
      stopPulse();
      return;
    }
    for (const subscriber of Array.from(focusSubscribers)) subscriber();
  }, 500);
}

function subscribePulse(subscriber: () => void): () => void {
  focusSubscribers.add(subscriber);
  syncPulse();
  return () => {
    focusSubscribers.delete(subscriber);
    if (focusSubscribers.size === 0) stopPulse();
  };
}

/**
 * Invalidates subscribers from an older mounted screen and stops its interval.
 * The new render subscribes with a fresh generation token, so a stale callback
 * can never write into a detached DOM tree.
 */
function beginScreenPulse(): number {
  pulseGeneration += 1;
  focusSubscribers.clear();
  stopPulse();
  return pulseGeneration;
}

function isBusy(timer: FocusTimerState): boolean {
  return timer.status === 'running' || timer.status === 'paused';
}

function isLocked(timer: FocusTimerState, saved: boolean): boolean {
  if (isBusy(timer)) return true;
  return timer.status === 'completed' && timer.kind === 'focus' && !saved;
}

/* Screen ----------------------------------------------------------------- */

export async function renderFocus(): Promise<ScreenResult> {
  const repositories = await getRepositories();
  await hydrateController();
  const generation = beginScreenPulse();
  const [subjectRecords, topicRecords] = await Promise.all([
    repositories.subjects.getAll(),
    repositories.topics.getAll()
  ]);
  const subjects = subjectRecords.slice().sort((a, b) => a.name.localeCompare(b.name));
  const topics = topicRecords.slice().sort((a, b) => a.name.localeCompare(b.name));

  const current = getController();
  // A finished break has nothing to save; clear it instead of leaving a stale
  // completed break in storage forever.
  if (current.timer.status === 'completed' && current.timer.kind === 'break') {
    current.saved = true;
    persistController();
  }

  /* Timer card ----------------------------------------------------------- */

  const ring = createProgressRing({
    value: 0,
    max: 100,
    label: 'Focus timer',
    valueText: formatClock(current.timer.durationMs),
    size: 196
  });
  ring.classList.add('focus-ring');
  const ringValue = ring.querySelector<HTMLElement>('.ring__value');
  const ringLabel = ring.querySelector<HTMLElement>('.ring__label');
  const ringBar = ring.querySelector<SVGCircleElement>('.ring__bar');
  ringValue?.classList.add('focus-clock');

  const stateIcon = h('span', { class: 'focus-state__icon', attrs: { 'aria-hidden': 'true' } });
  const stateText = h('span', { class: 'focus-state__text' });
  const stateLine = h(
    'p',
    {
      class: 'focus-state',
      attrs: { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' }
    },
    stateIcon,
    stateText
  );

  function announce(message: string, icon: IconName = 'timer'): void {
    stateIcon.replaceChildren(createIcon(icon));
    stateText.textContent = message;
  }

  const presetButtons: Array<{ preset: Preset; button: HTMLButtonElement }> = [];
  let selectedPresetId: string = DEFAULT_PRESET_ID;

  const presets = h('div', { class: 'focus-presets', attrs: { role: 'group', 'aria-label': 'Timer length' } });
  for (const preset of PRESETS) {
    const button = createButton({
      label: `${preset.label} · ${preset.minutes} min`,
      variant: 'secondary',
      onClick: () => {
        if (isLocked(getController().timer, getController().saved)) return;
        selectedPresetId = preset.id;
        customInput.value = '';
        updatePresetState();
        updateStartEnabled();
      }
    });
    button.classList.add('focus-preset');
    button.setAttribute('aria-pressed', preset.id === selectedPresetId ? 'true' : 'false');
    presetButtons.push({ preset, button });
    presets.append(button);
  }

  const customInput = h('input', {
    class: 'input',
    attrs: {
      type: 'number',
      inputmode: 'numeric',
      min: MIN_FOCUS_MINUTES,
      max: MAX_FOCUS_MINUTES,
      step: 1,
      placeholder: 'e.g. 40'
    }
  });
  customInput.addEventListener('input', () => {
    if (isLocked(getController().timer, getController().saved)) return;
    selectedPresetId = 'custom';
    updatePresetState();
    updateStartEnabled();
  });

  const customField = createField({
    label: 'Custom focus length (minutes)',
    control: customInput,
    hint: `For focus sessions only. Between ${MIN_FOCUS_MINUTES} and ${MAX_FOCUS_MINUTES} minutes.`
  });
  customField.classList.add('focus-custom');

  function resolveSelection(): { kind: FocusTimerKind; minutes: number } | null {
    if (selectedPresetId === 'custom') {
      const value = Number(customInput.value.trim());
      if (!Number.isInteger(value) || value < MIN_FOCUS_MINUTES || value > MAX_FOCUS_MINUTES) {
        return null;
      }
      return { kind: 'focus', minutes: value };
    }
    const preset = PRESETS.find((candidate) => candidate.id === selectedPresetId);
    return preset ? { kind: preset.kind, minutes: preset.minutes } : null;
  }

  function updatePresetState(): void {
    for (const entry of presetButtons) {
      entry.button.setAttribute('aria-pressed', entry.preset.id === selectedPresetId ? 'true' : 'false');
    }
  }

  /* Setup fields --------------------------------------------------------- */

  const typeSelect = createSelect({
    options: [
      { value: 'study', label: SESSION_LABELS.study },
      { value: 'revision', label: SESSION_LABELS.revision }
    ],
    value: 'study'
  });

  const subjectSelect = createSelect({
    options: [
      { value: '', label: 'No subject' },
      ...subjects.map((subject) => ({ value: subject.id, label: subject.name }))
    ],
    value: ''
  });

  const topicSelect = createSelect({ options: [{ value: '', label: 'Choose a subject first' }] });
  topicSelect.disabled = true;

  const notesInput = h('textarea', {
    class: 'textarea',
    attrs: {
      rows: 3,
      maxlength: 5_000,
      placeholder: 'Optional: what you are working on'
    }
  });

  function rebuildTopicOptions(selectedTopicId = topicSelect.value): void {
    const subjectId = subjectSelect.value;
    const available = subjectId ? topics.filter((topic) => topic.subjectId === subjectId) : [];
    const placeholder = !subjectId
      ? 'Choose a subject first'
      : available.length === 0
        ? 'No topics in this subject'
        : 'No topic';
    topicSelect.replaceChildren(
      h('option', { text: placeholder, attrs: { value: '' } }),
      ...available.map((topic) => h('option', { text: topic.name, attrs: { value: topic.id } }))
    );
    topicSelect.disabled = !subjectId || available.length === 0;
    if (selectedTopicId && available.some((topic) => topic.id === selectedTopicId)) {
      topicSelect.value = selectedTopicId;
    }
  }

  subjectSelect.addEventListener('change', () => {
    rebuildTopicOptions('');
    updateStartEnabled();
  });

  const formStack = h(
    'div',
    { class: 'focus-form' },
    createField({ label: 'Session type', control: typeSelect }),
    createField({
      label: 'Subject',
      control: subjectSelect,
      hint: 'Optional. Link the session to a subject and topic.'
    }),
    createField({ label: 'Topic', control: topicSelect }),
    createField({ label: 'Notes', control: notesInput })
  );

  /* Controls ------------------------------------------------------------- */

  const startButton = createButton({
    label: 'Start timer',
    variant: 'primary',
    icon: 'play',
    onClick: () => startFromForm()
  });
  const pauseButton = createButton({
    label: 'Pause',
    variant: 'secondary',
    icon: 'pause',
    onClick: () => pauseFromButton()
  });
  const resumeButton = createButton({
    label: 'Resume',
    variant: 'primary',
    icon: 'play',
    onClick: () => resumeFromButton()
  });
  const stopFocusButton = createButton({
    label: 'Stop & save',
    variant: 'secondary',
    icon: 'stop',
    onClick: () => void stopAndSave()
  });
  const stopBreakButton = createButton({
    label: 'End break',
    variant: 'secondary',
    icon: 'stop',
    onClick: () => endBreak()
  });
  const resetButton = createButton({
    label: 'Reset / cancel',
    variant: 'ghost',
    icon: 'close',
    onClick: () => resetCurrentTimer()
  });
  const breakButton = createButton({
    label: 'Start break',
    variant: 'secondary',
    icon: 'repeat',
    onClick: () => startBreak()
  });
  const retryButton = createButton({
    label: 'Retry save',
    variant: 'primary',
    icon: 'upload',
    onClick: () => void finalizeCompleted('manual')
  });

  const controls = h(
    'div',
    { class: 'focus-controls' },
    startButton,
    pauseButton,
    resumeButton,
    stopFocusButton,
    stopBreakButton,
    resetButton,
    breakButton,
    retryButton
  );

  /* Painting ------------------------------------------------------------- */

  function paintTimer(): void {
    const active = getController();
    const timer = active.timer;
    const now = Date.now();
    const remaining = computeRemainingMs(timer, now);
    const elapsed = computeElapsedMs(timer, now);
    const percent = timer.durationMs > 0 ? clampPercent((elapsed / timer.durationMs) * 100) : 0;

    if (ringValue) ringValue.textContent = formatClock(remaining);
    if (ringLabel) ringLabel.textContent = timer.kind === 'break' ? 'Break timer' : 'Focus timer';
    ring.setAttribute('aria-label', timer.kind === 'break' ? 'Break timer' : 'Focus timer');
    ring.setAttribute('aria-valuenow', String(Math.round(percent)));
    ring.setAttribute('aria-valuetext', describeRemaining(remaining));
    ring.classList.toggle('ring--sage', timer.kind === 'break');
    if (ringBar) {
      ringBar.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - percent / 100));
    }

    const card = ring.closest('.focus-timer');
    if (card instanceof HTMLElement) {
      card.dataset.status = timer.status;
      card.dataset.kind = timer.kind;
    }
  }

  function renderControls(): void {
    const active = getController();
    const timer = active.timer;
    const busy = isBusy(timer);
    const completedFocus = timer.status === 'completed' && timer.kind === 'focus';
    const unsavedCompleted = completedFocus && !active.saved;

    startButton.hidden = busy || unsavedCompleted;
    pauseButton.hidden = timer.status !== 'running';
    resumeButton.hidden = timer.status !== 'paused';
    stopFocusButton.hidden = !(busy && timer.kind === 'focus');
    stopBreakButton.hidden = !(busy && timer.kind === 'break');
    resetButton.hidden = timer.status === 'idle';
    breakButton.hidden = !completedFocus || unsavedCompleted;
    retryButton.hidden = !unsavedCompleted;

    updateStartEnabled();
  }

  function updateStartEnabled(): void {
    const active = getController();
    const locked = isLocked(active.timer, active.saved);
    startButton.disabled = locked || resolveSelection() === null;
    presetButtons.forEach((entry) => {
      entry.button.disabled = locked;
    });
    customInput.disabled = locked;
  }

  function updateFormLock(): void {
    const active = getController();
    const locked = isLocked(active.timer, active.saved);
    typeSelect.disabled = locked;
    subjectSelect.disabled = locked;
    notesInput.disabled = locked;
    if (locked) {
      topicSelect.disabled = true;
    } else {
      const subjectId = subjectSelect.value;
      topicSelect.disabled =
        !subjectId || !topics.some((topic) => topic.subjectId === subjectId);
    }
    updateStartEnabled();
  }

  function applyDraft(draft: FocusSessionDraft): void {
    typeSelect.value = draft.type;
    subjectSelect.value = draft.subjectId ?? '';
    rebuildTopicOptions(draft.topicId ?? '');
    notesInput.value = draft.notes ?? '';
  }

  function readDraft(): FocusSessionDraft {
    const subjectId = subjectSelect.value || undefined;
    const topicId = subjectId ? topicSelect.value || undefined : undefined;
    const notes = notesInput.value.trim();
    return {
      type: typeSelect.value as SessionType,
      ...(subjectId ? { subjectId } : {}),
      ...(topicId ? { topicId } : {}),
      ...(notes ? { notes } : {})
    };
  }

  if (current.timer.status !== 'idle') {
    applyDraft(current.draft);
  }
  rebuildTopicOptions(current.draft.topicId ?? '');

  /* Mutations ------------------------------------------------------------ */

  function startFromForm(): void {
    const active = getController();
    if (isBusy(active.timer)) return;
    const selection = resolveSelection();
    if (!selection) {
      showToast(
        `Enter a custom focus length between ${MIN_FOCUS_MINUTES} and ${MAX_FOCUS_MINUTES} minutes.`,
        'warning'
      );
      customInput.focus();
      return;
    }

    const now = Date.now();
    active.draft = readDraft();
    active.saved = false;
    active.finalizing = false;
    active.pendingDurationMs = null;
    active.pendingEndedAt = null;
    active.timer = startTimer(createTimer(selection.kind, selection.minutes, now), now);
    persistController();
    paintTimer();
    renderControls();
    updateFormLock();
    syncPulse();
    announce(
      selection.kind === 'break'
        ? `Break started: ${selection.minutes} minutes.`
        : `Focus session started: ${selection.minutes} minutes.`,
      selection.kind === 'break' ? 'repeat' : 'play'
    );
    pauseButton.focus();
  }

  function pauseFromButton(): void {
    const active = getController();
    if (active.timer.status !== 'running') return;
    active.timer = pauseTimer(active.timer, Date.now());
    persistController();
    paintTimer();
    renderControls();
    updateFormLock();
    syncPulse();
    announce('Session paused.', 'pause');
    resumeButton.focus();
  }

  function resumeFromButton(): void {
    const active = getController();
    if (active.timer.status !== 'paused') return;
    active.timer = resumeTimer(active.timer, Date.now());
    persistController();
    paintTimer();
    renderControls();
    updateFormLock();
    syncPulse();
    announce('Session resumed.', 'play');
    pauseButton.focus();
  }

  function resetCurrentTimer(): void {
    discardTimer('Timer reset. Nothing was saved.');
    startButton.focus();
  }

  function discardTimer(message: string): void {
    const active = getController();
    active.timer = resetTimer(active.timer);
    active.saved = false;
    active.finalizing = false;
    active.pendingDurationMs = null;
    active.pendingEndedAt = null;
    persistController();
    paintTimer();
    renderControls();
    updateFormLock();
    syncPulse();
    announce(message, 'info');
  }

  function startBreak(): void {
    const active = getController();
    const now = Date.now();
    active.draft = { type: 'study' };
    active.saved = false;
    active.finalizing = false;
    active.pendingDurationMs = null;
    active.pendingEndedAt = null;
    active.timer = startTimer(createTimer('break', 5, now), now);
    // Leave the preset selection on the user's focus length so a following
    // "Start timer" begins a new focus block rather than another break.
    persistController();
    paintTimer();
    renderControls();
    updateFormLock();
    syncPulse();
    announce('Break started: 5 minutes. Break time is not saved.', 'repeat');
    pauseButton.focus();
  }

  function endBreak(): void {
    const active = getController();
    if (active.timer.kind !== 'break') return;
    active.timer = resetTimer(active.timer);
    active.saved = false;
    active.finalizing = false;
    persistController();
    paintTimer();
    renderControls();
    updateFormLock();
    syncPulse();
    announce('Break ended. Break time is not saved.', 'repeat');
    startButton.focus();
  }

  async function stopAndSave(): Promise<void> {
    const active = getController();
    if (active.timer.kind !== 'focus' || !isBusy(active.timer)) return;

    // Freeze the clock while the short-session decision is open so the saved
    // duration matches what the user saw.
    if (active.timer.status === 'running') {
      active.timer = pauseTimer(active.timer, Date.now());
      persistController();
      paintTimer();
      renderControls();
      updateFormLock();
      syncPulse();
    }

    const elapsed = computeElapsedMs(active.timer, Date.now());
    if (elapsed < SHORT_SESSION_MS) {
      const keep = await confirmAction({
        title: 'Save this short session?',
        message:
          'This focus session is under 30 seconds. Save it anyway (it records as 1 minute), or discard it.',
        confirmLabel: 'Save session',
        cancelLabel: 'Discard',
        tone: 'primary'
      });
      if (!keep) {
        discardTimer('Short session discarded. Nothing was saved.');
        startButton.focus();
        return;
      }
    }

    await finalizeCompleted('manual');
    if (retryButton.hidden) {
      startButton.focus();
    } else {
      retryButton.focus();
    }
  }

  async function finalizeCompleted(
    origin: 'natural' | 'manual' | 'restore'
  ): Promise<void> {
    const active = getController();
    if (active.finalizing || active.saved) return;
    const begunAt = active.timer.begunAt;
    if (begunAt === null) return;

    active.finalizing = true;
    const now = Date.now();
    const isManual = origin === 'manual';
    // Natural completion ends at the instant the clock hit zero; manual stop
    // ends at the frozen pause instant so the saved range matches what was
    // shown. Active milliseconds exclude paused segments in both cases.
    const endedAtMs = isManual ? (active.pendingEndedAt ?? now) : now;
    const activeMs = isManual
      ? (active.pendingDurationMs ?? computeElapsedMs(active.timer, now))
      : active.timer.durationMs;
    if (isManual) {
      active.pendingEndedAt = endedAtMs;
      active.pendingDurationMs = activeMs;
    }

    active.timer = completeTimer(active.timer);
    persistController();
    paintTimer();
    renderControls();
    updateFormLock();
    syncPulse();

    if (active.timer.kind === 'break') {
      active.saved = true;
      persistController();
      active.finalizing = false;
      announce('Break finished. Break time is not saved.', 'check');
      return;
    }

    announce('Time is up. Saving your focus session…', 'timer');
    let result: Awaited<ReturnType<typeof saveFocusSession>>;
    try {
      result = await saveFocusSession(repositories, {
        type: active.draft.type,
        startedAt: new Date(begunAt).toISOString(),
        endedAt: new Date(endedAtMs).toISOString(),
        durationMs: activeMs,
        subjectId: active.draft.subjectId,
        topicId: active.draft.topicId,
        notes: active.draft.notes
      });
    } catch (error) {
      result = {
        ok: false,
        errors: {},
        message:
          error instanceof Error
            ? error.message
            : 'The focus session could not be saved.'
      };
    }
    active.finalizing = false;

    if (result.ok) {
      active.saved = true;
      active.pendingDurationMs = null;
      active.pendingEndedAt = null;
      persistController();
      announce(
        origin === 'restore'
          ? 'A focus session finished while you were away and is now saved.'
          : 'Focus session saved.',
        'check'
      );
      showToast(`${sessionMinutesFromMs(activeMs)} min focus session saved.`, 'success');
      paintTimer();
      renderControls();
      updateFormLock();
      await refreshHistory();
    } else {
      active.saved = false;
      announce(`The session could not be saved. ${result.message}`, 'alert-triangle');
      showToast(result.message, 'error');
      paintTimer();
      renderControls();
      updateFormLock();
    }
  }

  const timerCard = createCard({
    title: 'Timer',
    description: 'Choose a length, then start when you are ready. Pauses are excluded from the saved duration.',
    headingLevel: 2,
    className: 'focus-timer',
    content: [ring, presets, customField, controls, stateLine]
  });
  timerCard.dataset.status = current.timer.status;
  timerCard.dataset.kind = current.timer.kind;

  const setupCard = createCard({
    title: 'Session setup',
    description: 'Optional context saved with the next focus session. Breaks are never saved.',
    headingLevel: 2,
    className: 'focus-setup',
    content: [formStack]
  });

  const historyList = h('div', { class: 'focus-history-list' });
  const weeklyValue = h('span', { class: 'focus-weekly__value', text: '—' });
  const weeklyBlock = h(
    'div',
    { class: 'focus-weekly' },
    weeklyValue,
    h('span', {
      class: 'focus-weekly__label',
      text: 'focus minutes in the last 7 days'
    })
  );

  const historyCard = createCard({
    title: 'Recent focus sessions',
    description: 'The last 12 completed focus sessions, newest first.',
    headingLevel: 2,
    className: 'focus-history-card',
    content: [weeklyBlock, historyList]
  });

  function createHistoryItem(item: FocusHistoryItem): HTMLElement {
    const { session } = item;
    const when = formatIsoTimestamp(session.startedAt);
    const context = [item.subjectName, item.topicName].filter((value): value is string => Boolean(value));
    const contextText = context.length > 0 ? context.join(' · ') : 'No subject or topic linked';
    const removeButton = createButton({
      label: 'Delete',
      variant: 'danger-ghost',
      icon: 'trash',
      ariaLabel: `Delete focus session from ${when}`,
      onClick: () => void removeSession(session, when)
    });

    return h(
      'article',
      {
        class: 'focus-history__item',
        attrs: {
          'data-session-id': session.id,
          'data-started-at': session.startedAt,
          'data-ended-at': session.endedAt,
          'data-duration-minutes': session.durationMinutes
        }
      },
      h(
        'div',
        { class: 'focus-history__main' },
        h(
          'div',
          { class: 'focus-history__meta' },
          createBadge(SESSION_LABELS[session.type], SESSION_TONES[session.type]),
          h('span', { text: `${session.durationMinutes} min` }),
          h('span', { text: when })
        ),
        h('p', { class: 'focus-history__context', text: contextText }),
        session.notes
          ? h('p', { class: 'focus-history__notes', text: session.notes })
          : null
      ),
      h('div', { class: 'focus-history__actions' }, removeButton)
    );
  }

  async function refreshHistory(): Promise<void> {
    try {
      const [items, weeklyMinutes] = await Promise.all([
        listRecentFocusSessions(repositories, RECENT_LIMIT),
        getWeeklyFocusMinutes(repositories)
      ]);
      weeklyValue.textContent = String(weeklyMinutes);
      if (items.length === 0) {
        historyList.replaceChildren(
          createEmptyState({
            icon: 'timer',
            title: 'No focus sessions yet',
            description:
              'Finish a focus timer and it will appear here with its length, type and any subject you linked.',
            headingLevel: 3
          })
        );
        return;
      }
      historyList.replaceChildren(...items.map((item) => createHistoryItem(item)));
    } catch (error) {
      console.error('Could not load focus history.', error);
      weeklyValue.textContent = '—';
      historyList.replaceChildren(
        h('p', {
          class: 'callout callout--danger',
          text: 'Focus history could not be read from this browser.'
        })
      );
    }
  }

  async function removeSession(session: StudySession, when: string): Promise<void> {
    const confirmed = await confirmAction({
      title: 'Delete this focus session?',
      message: `The session from ${when} will be removed from this browser. This cannot be undone.`,
      confirmLabel: 'Delete session',
      cancelLabel: 'Keep session',
      tone: 'danger'
    });
    if (!confirmed) return;

    const result = await deleteFocusSession(repositories, session.id);
    if (!result.ok) {
      showToast(result.message, 'error');
      return;
    }
    showToast('Focus session deleted.', 'success');
    await refreshHistory();
  }

  /* Wiring --------------------------------------------------------------- */

  let mounted = false;
  let release: () => void = () => {};
  release = subscribePulse(() => {
    if (generation !== pulseGeneration) {
      release();
      return;
    }
    if (!mounted) {
      if (!timerCard.isConnected) return;
      mounted = true;
    }
    if (!timerCard.isConnected) {
      release();
      return;
    }
    const active = getController();
    if (active.timer.status === 'running' && computeRemainingMs(active.timer, Date.now()) <= 0) {
      void finalizeCompleted('natural');
      return;
    }
    paintTimer();
  });

  paintTimer();
  renderControls();
  updateFormLock();

  const activeNow = getController();
  if (activeNow.timer.status === 'completed' && activeNow.timer.kind === 'focus' && !activeNow.saved) {
    announce('A focus session is complete and waiting to be saved.', 'timer');
    await finalizeCompleted('restore');
  } else if (activeNow.timer.status === 'running') {
    if (computeRemainingMs(activeNow.timer, Date.now()) <= 0) {
      await finalizeCompleted('natural');
    } else {
      announce('Focus session in progress.', 'play');
    }
  } else if (activeNow.timer.status === 'paused') {
    announce('Session paused.', 'pause');
  } else if (activeNow.timer.status === 'completed') {
    announce(
      activeNow.timer.kind === 'break' ? 'Break finished.' : 'Focus session saved.',
      'check'
    );
  } else {
    announce('Ready when you are. Choose a length to begin.', 'timer');
  }

  await refreshHistory();

  const page = createPage({
    eyebrow: 'Deep work',
    title: 'Focus sessions',
    subtitle:
      'A local, pause-aware study timer. Sessions stay in this browser and break time is never recorded.',
    children: [
      h('div', { class: 'focus-layout' }, timerCard, setupCard),
      historyCard
    ],
    className: 'focus-page'
  });

  return { title: 'Focus sessions', element: page };
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}
