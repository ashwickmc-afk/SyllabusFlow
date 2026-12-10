import { getRepositories, getStorage } from '../data';
import {
  createBackupFilename,
  exportBackup,
  importBackup,
  parseBackup,
  serializeBackup,
  type BackupInspectionSuccess,
  type ImportMode
} from '../data/backup';
import { createAcademicCsv } from '../data/csv';
import { ENTITY_STORES, STORE_LABELS } from '../data/schema';
import {
  APP_NAME,
  APP_VERSION,
  DB_VERSION,
  DEFAULT_DAILY_GOAL_MINUTES,
  DEFAULT_REVISION_INTERVALS,
  MAX_BACKUP_BYTES,
  SETTINGS_ID,
  THEME_MODES,
  type ThemeMode
} from '../types/constants';
import type { ScreenResult } from '../routes';
import {
  confirmAction,
  createBadge,
  createButton,
  createCard,
  createField,
  createSelect,
  showToast
} from '../ui/components';
import { h } from '../ui/dom';
import { createIcon } from '../ui/icons';
import { formatIsoTimestamp } from '../domain/dates';
import { createPage } from '../ui/page';
import { getThemeMode, isThemeMode, setThemeMode, THEME_STORAGE_KEY } from '../ui/theme';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return 'Unavailable';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function downloadText(text: string, filename: string, mimeType: string): void {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = h('a', { attrs: { href: url, download: filename } });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = h('a', { attrs: { href: url, download: filename } });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function totalBackupRecords(counts: Record<string, number>): number {
  return ENTITY_STORES.reduce((total, storeName) => total + (counts[storeName] ?? 0), 0);
}

function issueList(issues: Array<{ path: string; message: string }>, totalIssues: number): HTMLElement {
  const wrapper = h('div', { class: 'callout callout--danger' });
  const text = h('div');
  text.append(h('strong', { text: 'This file was rejected. No data was changed.' }));
  const list = h('ol', { class: 'issue-list' });
  for (const issue of issues) {
    list.append(
      h('li', {
        text: issue.path ? `${issue.path}: ${issue.message}` : issue.message
      })
    );
  }
  text.append(list);
  if (totalIssues > issues.length) {
    text.append(
      h('p', {
        class: 'text-xs',
        text: `…and ${totalIssues - issues.length} more issue(s). Fix the file and try again.`
      })
    );
  }
  wrapper.append(createIcon('alert-triangle'), text);
  return wrapper;
}

export async function renderSettings(): Promise<ScreenResult> {
  const storage = await getStorage();
  const repositories = await getRepositories();

  /* Appearance --------------------------------------------------------- */
  const themeSelect = createSelect({
    id: 'theme-select',
    value: getThemeMode(),
    options: [
      { value: 'system', label: 'System preference' },
      { value: 'light', label: 'Light' },
      { value: 'dark', label: 'Dark' }
    ],
    onChange: () => {
      const value = themeSelect.value;
      if (!isThemeMode(value)) return;
      setThemeMode(value);
      void persistThemeSetting(value, themeSelect);
    }
  });

  async function persistThemeSetting(mode: ThemeMode, select: HTMLSelectElement): Promise<void> {
    try {
      const existing = await repositories.settings.get(SETTINGS_ID);
      if (existing) {
        if (existing.theme !== mode) await repositories.settings.update(SETTINGS_ID, { theme: mode });
      } else {
        await repositories.settings.create({
          theme: mode,
          revisionIntervalsDays: [...DEFAULT_REVISION_INTERVALS],
          dailyGoalMinutes: DEFAULT_DAILY_GOAL_MINUTES
        });
      }
    } catch (error) {
      console.warn('Could not persist theme preference to IndexedDB.', error);
      select.value = getThemeMode();
      showToast(
        'The theme was applied on this device, but could not be saved to your backup settings.',
        'warning'
      );
    }
  }

  const appearanceCard = createCard({
    title: 'Appearance',
    description:
      'Warm dark is the default identity. System follows your operating system; the choice is applied before first paint and saved with your settings.',
    headingLevel: 2,
    content: [
      createField({
        label: 'Theme',
        control: themeSelect,
        hint: 'The device preference is stored in localStorage for no-flash startup and mirrored into your settings for backups.',
        id: 'theme-select'
      })
    ],
    className: 'settings-section'
  });

  /* Backup & restore --------------------------------------------------- */
  const exportButton = createButton({
    label: 'Export JSON backup',
    variant: 'secondary',
    icon: 'download',
    onClick: () => void handleExportJson()
  });
  const exportCsvButton = createButton({
    label: 'Export syllabus CSV',
    variant: 'ghost',
    icon: 'download',
    onClick: () => void handleExportCsv()
  });

  async function handleExportJson(): Promise<void> {
    exportButton.disabled = true;
    try {
      const backup = await exportBackup(storage);
      const count = totalBackupRecords(
        Object.fromEntries(
          ENTITY_STORES.map((storeName) => [storeName, backup.entities[storeName].length])
        )
      );
      downloadText(serializeBackup(backup), createBackupFilename(), 'application/json');
      showToast(`Backup exported with ${count} record${count === 1 ? '' : 's'}.`, 'success');
    } catch (error) {
      console.error('Backup export failed.', error);
      showToast('The backup could not be exported. Your existing data is unchanged.', 'error');
    } finally {
      exportButton.disabled = false;
    }
  }

  async function handleExportCsv(): Promise<void> {
    exportCsvButton.disabled = true;
    try {
      const [subjects, chapters, topics] = await Promise.all([
        repositories.subjects.getAll(),
        repositories.chapters.getAll(),
        repositories.topics.getAll()
      ]);
      const csv = createAcademicCsv(subjects, chapters, topics);
      const stamp = new Date().toISOString().slice(0, 10);
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `syllabusflow-syllabus-${stamp}.csv`);
      showToast('Syllabus CSV exported.', 'success');
    } catch (error) {
      console.error('CSV export failed.', error);
      showToast('The CSV could not be exported.', 'error');
    } finally {
      exportCsvButton.disabled = false;
    }
  }

  const fileInput = h('input', {
    attrs: { type: 'file', accept: '.json,application/json' }
  });
  const filePicker = h(
    'label',
    { class: 'file-picker' },
    h(
      'span',
      { class: 'button button--secondary' },
      createIcon('upload'),
      document.createTextNode('Choose backup file')
    ),
    fileInput
  );
  const importPanel = h('div', { class: 'import-panel' });

  let pendingImport: { text: string; inspection: BackupInspectionSuccess } | null = null;

  fileInput.addEventListener('change', () => void handleFileSelection());

  async function handleFileSelection(): Promise<void> {
    const file = fileInput.files?.[0];
    if (!file) return;
    pendingImport = null;
    importPanel.replaceChildren();

    if (file.size > MAX_BACKUP_BYTES) {
      importPanel.append(
        issueList(
          [
            {
              path: file.name,
              message: `is ${formatBytes(file.size)}; the maximum backup size is ${formatBytes(
                MAX_BACKUP_BYTES
              )}.`
            }
          ],
          1
        )
      );
      fileInput.value = '';
      return;
    }

    try {
      const text = await file.text();
      const inspection = parseBackup(text);
      fileInput.value = '';
      if (!inspection.ok) {
        importPanel.append(issueList(inspection.issues, inspection.totalIssues));
        return;
      }
      pendingImport = { text, inspection };
      renderImportPreview(file.name, inspection);
    } catch (error) {
      console.error('Could not read the selected backup.', error);
      fileInput.value = '';
      importPanel.append(
        issueList([{ path: '', message: 'The selected file could not be read.' }], 1)
      );
    }
  }

  function renderImportPreview(fileName: string, inspection: BackupInspectionSuccess): void {
    const { backup, counts } = inspection;
    const summary = h('div', { class: 'import-summary' });
    summary.append(
      h('p', {}, h('strong', { text: fileName }), document.createTextNode(' is ready to import.')),
      h('p', {
        text: `${inspection.totalRecords} record${inspection.totalRecords === 1 ? '' : 's'} · exported ${
          formatIsoTimestamp(backup.exportedAt)
        } · app ${backup.appVersion} · schema ${backup.schemaVersion}`
      }),
      h('p', {
        text:
          ENTITY_STORES.filter((storeName) => counts[storeName] > 0)
            .map((storeName) => `${STORE_LABELS[storeName]}: ${counts[storeName]}`)
            .join(' · ') || 'The backup contains no records.'
      })
    );

    let mode: ImportMode = 'merge';
    const modeFieldset = h('fieldset', { class: 'field' });
    modeFieldset.append(h('legend', { class: 'field__label', text: 'Import mode' }));
    const choices = h('div', { class: 'choice-group' });

    const modeChoices: Array<{ value: ImportMode; label: string; hint: string }> = [
      {
        value: 'merge',
        label: 'Merge (recommended)',
        hint: 'Adds records that do not exist. Existing IDs are skipped and reported — never overwritten.'
      },
      {
        value: 'replace',
        label: 'Replace all data',
        hint: 'Erases every local record first, then writes this backup. Requires typed confirmation.'
      }
    ];

    for (const choice of modeChoices) {
      const input = h('input', {
        attrs: {
          type: 'radio',
          name: 'import-mode',
          value: choice.value,
          checked: choice.value === 'merge'
        }
      });
      input.addEventListener('change', () => {
        if (input.checked) mode = choice.value;
      });
      const label = h(
        'label',
        { class: 'choice' },
        input,
        h(
          'span',
          { class: 'choice__text' },
          h('span', { class: 'choice__label', text: choice.label }),
          h('span', { class: 'choice__hint', text: choice.hint })
        )
      );
      choices.append(label);
    }
    modeFieldset.append(choices);

    const importButton = createButton({
      label: 'Review and import',
      variant: 'primary',
      icon: 'upload',
      onClick: () => void confirmImport(mode, importButton)
    });

    importPanel.replaceChildren(
      summary,
      modeFieldset,
      h('div', { class: 'settings-actions' }, importButton)
    );
  }

  async function confirmImport(mode: ImportMode, button: HTMLButtonElement): Promise<void> {
    if (!pendingImport) return;
    const total = pendingImport.inspection.totalRecords;

    const confirmed = await confirmAction({
      title: mode === 'replace' ? 'Replace all local data?' : 'Merge this backup?',
      message:
        mode === 'replace'
          ? `This will permanently remove all current records, then import ${total} record(s) from the selected backup.`
          : `This will add records that do not already exist. Existing records with the same IDs are skipped, never overwritten.`,
      details: [
        h('div', {
          class: 'callout callout--info',
          text:
            mode === 'replace'
              ? 'Replacement is atomic: if validation or writing fails, your existing data remains untouched.'
              : 'Nothing is silently overwritten. Duplicate IDs are counted and reported.'
        })
      ],
      confirmLabel: mode === 'replace' ? 'Replace all data' : 'Merge backup',
      cancelLabel: 'Cancel',
      tone: mode === 'replace' ? 'danger' : 'primary',
      requirePhrase: mode === 'replace' ? 'REPLACE' : undefined
    });

    if (!confirmed || !pendingImport) return;

    button.disabled = true;
    try {
      const result = await importBackup(storage, pendingImport.text, { mode });
      if (!result.ok) {
        importPanel.append(issueList(result.issues, result.totalIssues));
        showToast('Import rejected. Your existing data is unchanged.', 'error');
        return;
      }
      const { stats } = result;
      showToast(
        `Imported ${stats.totalImported} record${stats.totalImported === 1 ? '' : 's'}${
          stats.totalSkipped > 0 ? `; skipped ${stats.totalSkipped} duplicate(s)` : ''
        }.`,
        'success'
      );
      importPanel.replaceChildren(
        h(
          'div',
          { class: 'callout callout--sage' },
          createIcon('check'),
          h('span', {
            text: `${mode === 'replace' ? 'Replaced' : 'Merged'} ${stats.totalImported} record(s)${
              stats.totalSkipped > 0 ? ` and skipped ${stats.totalSkipped} duplicate(s)` : ''
            }.`
          })
        )
      );
      pendingImport = null;
      await refreshStorageSummary();
    } catch (error) {
      console.error('Import failed unexpectedly.', error);
      importPanel.append(
        issueList(
          [{ path: '', message: 'The import failed before any changes were committed.' }],
          1
        )
      );
      showToast('Import failed. Existing data was not changed.', 'error');
    } finally {
      button.disabled = false;
    }
  }

  const backupCard = createCard({
    title: 'Backup & restore',
    description:
      'Backups are plain JSON files containing all study records. They are never uploaded. Import validates every record and applies changes atomically.',
    headingLevel: 2,
    className: 'settings-section',
    content: [
      h(
        'div',
        { class: 'settings-row' },
        h(
          'div',
          { class: 'settings-row__text' },
          h('p', { class: 'settings-row__label', text: 'Export locally' }),
          h('p', {
            class: 'settings-row__hint',
            text: 'JSON is the complete backup. CSV is a convenience export of subjects, chapters and topics only.'
          })
        ),
        h('div', { class: 'settings-actions' }, exportButton, exportCsvButton)
      ),
      h('hr', { class: 'divider' }),
      h(
        'div',
        { class: 'settings-row' },
        h(
          'div',
          { class: 'settings-row__text' },
          h('p', { class: 'settings-row__label', text: 'Restore from a backup' }),
          h('p', {
            class: 'settings-row__hint',
            text: `JSON only, up to ${formatBytes(MAX_BACKUP_BYTES)}. Validation errors are shown before anything is written.`
          })
        ),
        filePicker
      ),
      importPanel
    ]
  });

  /* Storage summary ---------------------------------------------------- */
  const storageList = h('ul', { class: 'storage-list' });
  const storageTotal = h('div', { class: 'storage-total' });

  async function refreshStorageSummary(): Promise<void> {
    try {
      const counts = await storage.getCounts();
      storageList.replaceChildren();
      for (const storeName of ENTITY_STORES) {
        storageList.append(
          h(
            'li',
            { class: 'storage-list__item' },
            h('span', { text: STORE_LABELS[storeName] }),
            h('span', { class: 'storage-list__value', text: String(counts[storeName]) })
          )
        );
      }
      const total = ENTITY_STORES.reduce((sum, storeName) => sum + counts[storeName], 0);
      const estimate =
        typeof navigator.storage?.estimate === 'function'
          ? await navigator.storage.estimate().catch(() => null)
          : null;
      const usage = estimate?.usage;
      storageTotal.replaceChildren(
        h('span', { text: `${total} record${total === 1 ? '' : 's'} in IndexedDB` }),
        h('span', {
          text:
            usage !== undefined
              ? `Browser storage used: ${formatBytes(usage)}`
              : 'Browser storage estimate unavailable'
        })
      );
    } catch (error) {
      console.error('Could not read storage summary.', error);
      storageTotal.replaceChildren(h('span', { text: 'Storage summary unavailable.' }));
    }
  }

  await refreshStorageSummary();

  const storageCard = createCard({
    title: 'Storage',
    description:
      'All data is stored in this browser profile using IndexedDB. Clearing site data or using a different browser/profile means this data will not be there.',
    headingLevel: 2,
    className: 'settings-section',
    content: [
      storageList,
      storageTotal,
      h('p', {
        class: 'text-xs muted',
        text: `Database: ${APP_NAME} · IndexedDB · schema version ${DB_VERSION}.`
      })
    ]
  });

  /* Danger zone -------------------------------------------------------- */
  const eraseButton = createButton({
    label: 'Erase all data',
    variant: 'danger-ghost',
    icon: 'trash',
    onClick: () => void handleErase()
  });

  async function handleErase(): Promise<void> {
    const counts = await storage.getCounts();
    const total = ENTITY_STORES.reduce((sum, storeName) => sum + counts[storeName], 0);
    const confirmed = await confirmAction({
      title: 'Erase all SyllabusFlow data?',
      message:
        'This permanently deletes every exam, subject, chapter, topic, task, session, card, question, attempt, review event and setting stored by this app in this browser.',
      details: [
        h('div', {
          class: 'callout callout--danger',
          text: `${total} record${total === 1 ? '' : 's'} will be deleted. Export a backup first if you may need this data.`
        })
      ],
      confirmLabel: 'Erase everything',
      cancelLabel: 'Cancel',
      tone: 'danger',
      requirePhrase: 'ERASE'
    });
    if (!confirmed) return;

    eraseButton.disabled = true;
    try {
      await storage.eraseAllData();
      try {
        localStorage.removeItem(THEME_STORAGE_KEY);
      } catch {
        // Ignore storage restrictions; IndexedDB data is still erased.
      }
      setThemeMode('dark');
      themeSelect.value = 'dark';
      pendingImport = null;
      importPanel.replaceChildren();
      fileInput.value = '';
      await refreshStorageSummary();
      showToast('All local data was erased.', 'success');
    } catch (error) {
      console.error('Erase failed.', error);
      showToast('Erase failed. Some data may remain; reload and try again.', 'error');
    } finally {
      eraseButton.disabled = false;
    }
  }

  const dangerCard = createCard({
    title: 'Danger zone',
    description:
      'Erasing is local and immediate. There is no cloud copy and no undo. A typed confirmation is required.',
    headingLevel: 2,
    className: 'settings-section danger-zone',
    content: [
      h(
        'div',
        { class: 'settings-row' },
        h(
          'div',
          { class: 'settings-row__text' },
          h('p', { class: 'settings-row__label', text: 'Erase every record' }),
          h('p', {
            class: 'settings-row__hint',
            text: 'Includes settings, revision history and the internal meta store.'
          })
        ),
        eraseButton
      )
    ]
  });

  /* Privacy & about ---------------------------------------------------- */
  const privacyItems = [
    'No account, cloud sync, analytics, telemetry, remote fonts or third-party scripts.',
    'Study data stays in IndexedDB inside this browser profile. The app makes no runtime API calls.',
    'Backups are unencrypted JSON. Store exported files somewhere you trust.',
    'Clearing browser site data can remove the database. Export backups regularly.',
    'Installed PWA caching is limited to the app shell and assets so the app can reload offline.'
  ];
  const privacyList = h('ul', { class: 'privacy-list' });
  for (const item of privacyItems) {
    privacyList.append(h('li', {}, createIcon('shield'), h('span', { text: item })));
  }

  const aboutFacts = h(
    'dl',
    { class: 'facts about-facts' },
    h('dt', { text: 'App' }),
    h('dd', { text: `${APP_NAME} v${APP_VERSION}` }),
    h('dt', { text: 'Database' }),
    h('dd', { text: `IndexedDB “syllabusflow”, schema v${DB_VERSION}` }),
    h('dt', { text: 'Backup format' }),
    h('dd', { text: 'syllabusflow-backup v1 (JSON)' }),
    h('dt', { text: 'Theme modes' }),
    h('dd', { text: THEME_MODES.join(', ') })
  );

  const privacyCard = createCard({
    title: 'Privacy & about',
    description: 'SyllabusFlow is single-user and local-first by design.',
    headingLevel: 2,
    className: 'settings-section',
    content: [privacyList, aboutFacts]
  });

  return {
    element: createPage({
      eyebrow: 'Local control',
      title: 'Settings',
      subtitle: 'Appearance, backups, storage and privacy — all managed on this device.',
      actions: [createBadge('Local only', 'sage')],
      children: [appearanceCard, backupCard, storageCard, dangerCard, privacyCard],
      className: 'settings-page'
    })
  };
}
