# Architecture

SyllabusFlow is a static, offline-first application built with Vite and strict vanilla TypeScript. There is no UI framework, state library, CSS framework, date library or validation library. The architecture is deliberately small enough to audit: data enters through typed validators, all persistence flows through one transactional storage facade, and the UI renders DOM nodes rather than untrusted HTML.

## Design principles

1. **Local-first and boring on purpose.** Data lives in IndexedDB. There is no server, no sync and no runtime network call.
2. **One direction of dependency.** Types and domain rules do not depend on the data layer or the UI. Screens do not reach into IndexedDB directly.
3. **Validate at every boundary.** Repository writes, backup imports and settings updates use the same hand-written validators. Imported JSON is treated as hostile.
4. **Atomic multi-store writes.** Reference checks, cascades, backup import and erase-all run inside a single IndexedDB transaction that either completes or rolls back.
5. **Honest UI.** Foundation screens show no sample statistics, fake records or inert editing controls.
6. **No HTML injection.** User and imported strings are rendered with `textContent`/`createTextNode`; dynamic `innerHTML` is not used.

## Layers and dependency rules

```text
src/types          constants, enums, entity model interfaces
    ↑
src/domain         pure dates, IDs, scheduler, summary calculations
    ↑
src/data           IndexedDB schema, storage, repositories, cascades, backup, CSV
    ↑
src/ui             DOM helpers, icons, components, shell, theme, page scaffold
    ↑
src/screens        Dashboard, Settings, Subject detail, 404
    ↑
src/main.ts        bootstrap, router loop, render lifecycle
```

- `types` has no project dependencies.
- `domain` may import `types`; it never imports `data` or `ui`, and it does not touch IndexedDB.
- `data` may import `types` and `domain`.
- `ui` may import `types`, `domain` and `data` component types, but screens own data access.
- `screens` may import all lower layers. The only screen that calls `Storage` directly is Settings, for whole-database export, erase-all and storage counts. Everything else uses repositories.
- `main.ts` is the composition root: it wires the shell, router, screens and theme.

`src/ui/dom.ts` is the only DOM-construction helper. It sets text through text nodes and attributes, not HTML strings.

## Boot sequence

1. `index.html` runs a tiny inline script **before first paint**. It reads `syllabusflow.theme` from localStorage, resolves `system` through `matchMedia`, and sets `data-theme`, `data-theme-mode` and `color-scheme` on `<html>`. Dark is the default identity.
2. `src/main.ts` imports the stylesheet, opens the app root, initialises the theme, creates the app shell and mounts the live-region announcer.
3. `startRouter` normalises an empty hash to `#/`, listens for `hashchange` and immediately renders the current route.
4. `renderCurrentRoute` resolves the hash against the 12-route table, updates active nav state, and renders a loading state.
5. The matched screen may be async (Dashboard, Settings and Subject detail read IndexedDB). A monotonically increasing render sequence prevents a slow earlier render from overwriting a newer route.
6. After the screen settles, `document.title` becomes `<screen title> · SyllabusFlow`, the polite announcer reports the page load, and the page `<h1>` receives focus after client-side navigation (not on the very first paint). On error, the app renders a recoverable error screen with a retry action.

`src/pwa.ts` registers the service worker **only** when `import.meta.env.PROD` is true, so dev reloads and Playwright tests are never controlled by a stale cache.

## Routing and rendering

- `src/router.ts` parses a hash into a path and `URLSearchParams`. It normalises trailing slashes, requires leading slashes, decodes route parameters safely and returns no match on malformed escapes.
- Routes are declared in `src/routes.ts`. Static and `:param` segments are matched by segment count. The same table drives navigation groups and the active-nav indicator.
- A route's render function returns `{ element, title? }`. The optional title lets a screen report a more specific heading (for example, `Subject not found` or a real subject name).
- Unknown paths render `src/screens/not-found.ts`.
- Hash routing means static hosts do not need a rewrite rule and deep links survive refresh.
- The sidebar is used at 60rem and wider; below that the app shell switches to a mobile top bar and a native `<dialog>` navigation drawer. Both navigation copies update from the same route table.

## Persistence architecture

### Schema

`src/data/schema.ts` declares the 11 entity stores plus the internal `meta` store, their key paths and indexes. `DB_VERSION` is `1`, and `MIGRATIONS` contains the initial migration. Opening the database is centralised in `src/data/db.ts`; a mismatch between the migration high-water mark and `DB_VERSION` fails fast at startup.

### Storage facade

`src/data/storage.ts` is a thin typed facade over IndexedDB:

- `Storage.open()` opens the database.
- `Storage.transaction()` runs work in one transaction and resolves only after `complete`. A thrown error aborts the transaction, so callers never observe partially applied writes.
- Store handles wrap IDB requests in promises for get/getAll/getAllKeys/index queries/count/add/put/delete/clear.
- `getCounts()`, `totalRecordCount()` and `eraseAllData()` support Settings. Erase clears all 11 entities **and** the meta store in one transaction.

`src/data/index.ts` lazily opens a singleton `Storage` and repositories for screens. If opening fails, the cached promise is cleared so a retry can try again.

### Repositories

`src/data/repositories.ts` provides a generic `Repository<T>` with `get`, `getAll`, `listBy`, `count`, `create`, `put`, `update` and `remove`:

1. `create` fills `createdAt`, `updatedAt` and an ID (or a fixed singleton ID), validates the full record, then performs an atomic reference check and write.
2. `update` reads the existing record inside the transaction, merges the patch, preserves `id`/`createdAt`, refreshes `updatedAt`, re-validates, checks references, then writes.
3. `remove` runs cascade deletion in a transaction.
4. Constraint errors become a clear duplicate-ID error; missing records become `RecordNotFoundError`.

All entity writes deliberately open a transaction spanning every entity store. This makes reference checks and cascades possible without race-prone multi-transaction sequences; IndexedDB guarantees the whole operation is atomic.

### References and cascades

`src/data/references.ts` contains cross-entity checks: an exam reference must exist, a chapter's subject must exist, a topic must belong to its chapter's subject, a card/question must belong to its chapter's subject, a task/session's topic must exist and agree with any subject, an attempt's question must exist, and a review event's topic or flashcard must exist.

`src/data/cascades.ts` deletes descendants recursively inside the same transaction; see [DATA_MODEL.md](docs/DATA_MODEL.md). Deleting a missing ID returns `false` without error.

### Validation

Validators live under `src/domain/validation/`. Each accepts `unknown`, checks object shape, validates every field, reports `{ ok: false, errors: Record<field, string[]> }` with structured keys, and otherwise returns a **normalized** value containing only known fields. Optional fields are omitted rather than set to `undefined`. The normalization is important: imports cannot smuggle unknown properties into the database.

Validation covers the base record (`id`, canonical UTC timestamps), enums, string lengths, integer ranges, local date format, conditional rules (completed tasks need `completedAt`; question options depend on question type), and the settings singleton.

### Dates, scheduler and summary maths

- `src/domain/dates.ts` separates local calendar dates (`YYYY-MM-DD`) from UTC instants (`...Z`). Dates are built from local components and compared lexicographically; day differences use UTC arithmetic to avoid DST shifts; scheduler timestamps add local calendar days while preserving wall-clock time.
- `src/domain/revision.ts` implements the 1/3/7/14-day default ladder. Rating changes the next stage and interval: difficult stays at the stage with ×0.6, okay advances one stage with ×1, easy advances two stages with ×1.5. The interval never drops below one day; stages beyond the ladder clamp to its last value.
- `src/domain/summary.ts` contains pure aggregation for due reviews, task counts, topic status counts and completion percentages. It is UI-independent and tested without IndexedDB.

### Backup and restore

`src/data/backup.ts` owns the complete export/import pipeline. Exports are built from one readonly transaction. Imports are parsed, size/record-limited, structurally checked, validated record-by-record, and reference-checked before any write. Merge skips existing IDs; replace clears stores only after validation and writes in the same transaction. Imported timestamps are preserved. `ImportValidationError` carries both the truncated issue list shown in the UI and an accurate total count.

`src/data/csv.ts` is a separate, secondary export for spreadsheets. It escapes fields and prefixes spreadsheet formula characters (`=`, `+`, `-`, `@`, tab, carriage return) so exported names cannot execute as formulas. It is not a backup and is not importable.

## UI layer

- `src/ui/components.ts`: buttons, links, cards, badges, fields, inputs/selects, progress bar/ring, empty states, toasts and native `<dialog>` confirmations.
- `src/ui/shell.ts`: skip link, sidebar, mobile top bar, modal drawer, main landmark, footer and route announcer. The skip link prevents its `#main` default so hash routing is not disturbed.
- `src/ui/theme.ts`: persisted theme mode, system preference listener, and `data-theme`/`data-theme-mode` updates.
- `src/ui/page.ts`: standard page header with one focusable `<h1 data-page-title>` and an optional loading state.
- `src/ui/icons.ts`: inline SVG icon set; there are no icon fonts or remote assets.

Dialogs are native `<dialog>` elements shown with `showModal()`, which provides focus containment, Escape handling and focus restoration. Destructive actions require an exact typed phrase before the confirm button enables.

## PWA and static hosting

- `vite.config.ts` uses `base: './'`, so the built app can live in a subdirectory.
- The build plugin reads the hashed JS/CSS assets after bundling and injects them into `public/sw.js`, replacing `__SW_PRECACHE__` and `__SW_CACHE_VERSION__`.
- `public/sw.js` precaches the app shell, manifest, icons and hashed assets, uses network-first navigation with a cached `index.html` fallback, cache-first for scripts/styles/images/fonts, and only handles same-origin GET requests.
- `public/manifest.webmanifest` is standalone, uses the warm dark identity and includes 192/512 any-purpose and maskable SVG icons.
- The app is a single HTML entry with hash routes, so offline navigation can always fall back to the cached shell.

## Error handling and security posture

- Screen render failures become a friendly error page with retry; console output is limited to diagnostics.
- Import failures never mutate data and never display imported strings as HTML.
- No secrets, tokens or environment files are required or read at runtime.
- No remote analytics, fonts, scripts, images or API calls are made by the app.
- CSV output protects against spreadsheet formula injection.
- The service worker ignores cross-origin requests entirely.
- Browser storage can be cleared by the user or the platform; backups are the only recovery path.

## Extending the foundation

Adding a new entity in a later phase requires all of the following, in order:

1. Add the interface to `src/types/models.ts` and any enums to `src/types/constants.ts`.
2. Append a **new** migration to `MIGRATIONS` (never edit a shipped migration), bump `DB_VERSION`, create stores/indexes in the migration, and add them to the store lists.
3. Add a hand-written validator returning structured field errors.
4. Add reference rules and cascade rules.
5. Register a typed repository and include the store in backup export/import.
6. Add unit tests for validation, references, cascades and backup round-trips, plus browser coverage for any new screen.
7. Update the data model and backup documentation.

The dependency direction and the "no raw IndexedDB in the UI" rule should remain intact.
