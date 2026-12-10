import { THEME_MODES, type ThemeMode } from '../types/constants';

export const THEME_STORAGE_KEY = 'syllabusflow.theme';
const THEME_COLORS = { light: '#f6f1e7', dark: '#171513' } as const;

let currentMode: ThemeMode = 'dark';
let systemQuery: MediaQueryList | null = null;
let initialized = false;

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && (THEME_MODES as readonly string[]).includes(value);
}

export function readStoredTheme(): ThemeMode {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(value) ? value : 'dark';
  } catch {
    return 'dark';
  }
}

function resolve(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode;
}

function apply(mode: ThemeMode, persist: boolean): void {
  const resolved = resolve(mode);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.themeMode = mode;
  root.style.colorScheme = resolved;

  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = THEME_COLORS[resolved];

  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // A preference that cannot be persisted still applies for this session.
    }
  }
}

/** Applies the saved theme and keeps "system" in sync with OS changes. */
export function initTheme(): ThemeMode {
  currentMode = readStoredTheme();
  if (!initialized) {
    initialized = true;
    systemQuery = window.matchMedia('(prefers-color-scheme: dark)');
    systemQuery.addEventListener('change', () => {
      if (currentMode === 'system') apply('system', false);
    });
  }
  apply(currentMode, false);
  return currentMode;
}

export function getThemeMode(): ThemeMode {
  return currentMode;
}

export function setThemeMode(mode: ThemeMode): void {
  currentMode = mode;
  apply(mode, true);
}

export function getResolvedTheme(): 'light' | 'dark' {
  return resolve(currentMode);
}
