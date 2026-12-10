# SyllabusFlow

An offline-first personal study manager for exams, syllabi, spacing, planning and practice. The app is a static, local-only web application: no account, no server, no telemetry, and no runtime API calls.

This repository contains the **Phase 1 foundation**: a strict vanilla TypeScript application, a warm editorial design system, a complete local data layer, backup and restore, PWA support, automated tests and documentation. Feature screens for planning, revision sessions, flashcards, practice and analytics are intentionally labelled **Foundation placeholder**; they explain what will be built without showing fake data or dead controls.

## What is implemented

| Area | Status |
| --- | --- |
| Application shell, hash router, responsive navigation, friendly 404 | Implemented |
| Dashboard | Implemented from real IndexedDB data, with an honest empty state |
| Settings | Implemented: theme, JSON backup export/import, CSV export, storage summary, erase-all, privacy |
| Subject detail (`#/subjects/:id`) | Read-only view of real chapters and topics; graceful not-found state |
| Today, Syllabus, Planner, Revision, Flashcards, Practice, Mistakes, Focus, Analytics | Polished foundation placeholders; no sample data or inert editing controls |
| IndexedDB schema, 11 typed repositories, validation, references, cascades | Implemented |
| Date rules, spaced-revision scheduler, dashboard calculations | Implemented and unit tested |
| Backup/restore with validation, merge/replace, typed confirmation, atomic writes | Implemented and unit tested + E2E tested |
| PWA manifest, icons, hand-written service worker, offline app-shell reload | Implemented for production builds |
| Theme persistence (system/light/dark) with no first-paint flash | Implemented |
| Accessibility and responsive behaviour | Keyboard navigation, focus management, dialogs, reduced motion, 44px targets, 360–1440px tests |

## Routes

All navigation is hash-based, so deep links survive a refresh on any static host.

| Route | Screen |
| --- | --- |
| `#/` | Dashboard |
| `#/syllabus` | Syllabus (placeholder) |
| `#/subjects/:id` | Subject detail (read-only, from local data) |
| `#/planner` | Planner (placeholder) |
| `#/today` | Today (placeholder) |
| `#/revision` | Revision (placeholder) |
| `#/flashcards` | Flashcards (placeholder) |
| `#/practice` | Practice (placeholder) |
| `#/mistakes` | Mistake notebook (placeholder) |
| `#/focus` | Focus sessions (placeholder) |
| `#/analytics` | Analytics (placeholder) |
| `#/settings` | Settings |

Unknown routes render a friendly `Page not found` screen with a link back to the dashboard. A subject ID that is not present renders `Subject not found` without throwing.

## Requirements

- Node.js 22 or newer (verified with Node v22.23.2)
- npm 10 or newer (verified with npm 10.9.8)
- A modern browser with IndexedDB and ES2022 support
- Chromium is downloaded separately for Playwright tests

## Quick start

```bash
npm install
npm run dev
```

Vite serves the development build at `http://127.0.0.1:5173/SyllabusFlow/`. The development server deliberately does **not** register a service worker.

```bash
npm run build     # typecheck, then production build into dist/
npm run preview   # serve dist/ at http://127.0.0.1:4173/SyllabusFlow/
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server on port 5173 |
| `npm run build` | Strict typecheck plus production build with hashed assets and service-worker precache injection |
| `npm run preview` | Serve the production build on port 4173 |
| `npm run typecheck` | `tsc --noEmit` across source, tests and tooling config |
| `npm test` | Node's built-in test runner via `tsx`; unit and IndexedDB storage tests |
| `npm run e2e` | Playwright tests against a Vite dev server on port 4174 |
| `npm run test:offline` | Production offline smoke test: build must exist; starts preview on port 4175 |

### First-time browser test setup

```bash
npx playwright install chromium
```

The browser download is large and needs network access the first time. If the environment already has Playwright browsers cached, this step is skipped.

## Deployment

SyllabusFlow is a static site and is published to **GitHub Pages**. The workflow
in `.github/workflows/deploy.yml` runs on every push to `main`:

1. `npm ci`
2. `npm run typecheck`
3. `npm test`
4. `npm run build`
5. publish `dist/` to the `gh-pages` branch with `peaceiris/actions-gh-pages`

Because the project is deployed as a GitHub Pages **project** site, the app is
served from a repository subpath:

```text
https://<your-github-username>.github.io/SyllabusFlow/
```

This is why `vite.config.ts` sets `base: '/SyllabusFlow/'`; every emitted asset,
the web manifest and the service worker resolve under that subpath. Hash-based
routing keeps the document path fixed (`/#/focus`), so refreshes and deep links
resolve against the same base.

### One-time repository setup

1. Open **Settings → Pages → Build and deployment**.
2. Set **Source** to **Deploy from a branch**, choose the `gh-pages` branch and
   the `/ (root)` folder.
3. Push the repository to GitHub.
4. Push to `main` (or run the workflow from the **Actions** tab). The first
   successful run creates `gh-pages` and publishes the site.

No manual build or file upload is required after that.

### Install as a PWA

GitHub Pages serves the site over HTTPS, which is required for installation and
service workers. Once the site is open:

- **Desktop (Chrome, Edge, Brave):** click the install icon in the address bar,
  or use the browser menu → **Install page as app** / **Install SyllabusFlow**.
- **Android (Chrome):** open the **⋮** menu → **Install app** (or **Add to Home
  screen**).
- **iOS / iPadOS (Safari):** tap **Share** → **Add to Home Screen**. iOS installs
  Safari web apps; Chrome's automatic install prompt is not used there.

An installed copy runs in its own standalone window, keeps your data in the
browser's IndexedDB profile, and continues to open without a network connection.

### Offline behaviour

A hand-written service worker (`public/sw.js`) precaches the app shell, hashed
assets, manifest and icons at build time. Navigations are network-first with the
cached shell as the offline fallback, and static assets are cache-first, so a
reload with no connection still renders the app. All study data stays in
IndexedDB inside the current browser profile; nothing is uploaded.

Verify the production offline behaviour locally after a build:

```bash
npm run build
npm run test:offline
```

`test:offline` starts `vite preview` on port 4175, waits for the service worker,
then reloads with the network disabled and asserts the app shell still renders.

### Updating the deployed site

Push to `main`. GitHub Actions rebuilds, reruns the checks and republishes
automatically — there is no separate version bump or manual deploy step. A
normal online reload picks up the new build; the updated shell is then cached
for offline use.

> If you fork this under a different repository name, or deploy to a
> user/organization site at `https://<user>.github.io/`, update `base` in
> `vite.config.ts` to `/your-repo/` or `/` respectively.

## Data and privacy

- The only database is IndexedDB `syllabusflow`, schema version 1, with 11 entity stores plus an internal `meta` store.
- The database stays inside the current browser profile. Using another browser, profile, or clearing site data means the records are not there.
- Backups are plain JSON files created in the browser and downloaded locally. They are **not encrypted**; store them somewhere you trust.
- The app does not use accounts, remote fonts, third-party scripts, analytics, or runtime network calls.
- Theme choice is stored in localStorage under `syllabusflow.theme` for no-flash startup and mirrored into the `settings` record for backups.
- Erasing all data requires typing `ERASE`; replacing all data from a backup requires typing `REPLACE`. Both operations are local and immediate.

## Project structure

```text
src/
  main.ts                  application bootstrap and render loop
  router.ts                hash parsing and route matching
  routes.ts                12-route table and placeholder screens
  pwa.ts                   production-only service worker registration
  types/                   constants/enums and entity models
  domain/                  dates, IDs, scheduler, summary maths
    validation/            hand-written validators and field errors
  data/                    IndexedDB schema, storage, repositories, cascades, backup, CSV
  ui/                      DOM helpers, icons, components, shell, theme, page scaffold
  screens/                 Dashboard, Settings, Subject detail, 404
  styles/                  tokens, base, components, layout, screen styles
tests/                     Node unit and storage tests
e2e/                       Playwright browser tests and backup fixtures
scripts/                   test discovery and production offline smoke test
public/                    manifest, icons, hand-written service worker
docs/                      architecture, data model, design system, backup format, testing
```

## Verification snapshot

Last verified on 2026-12-09 on Windows with Node v22.23.2:

- `npm run typecheck`: passed with no errors.
- `npm test`: **75 tests passed**, 0 failed, across 10 test files.
- `npx playwright test`: **21 tests passed**, 0 failed, Chromium.
- `npm run build`: passed; 35 modules transformed.
- `npm run test:offline`: `Offline reload: PASS`, offline document HTTP 200, rendered H1 `Dashboard`.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — layers, boot sequence, data flow and extension rules
- [docs/DATA_MODEL.md](docs/DATA_MODEL.md) — entities, indexes, constraints, references and cascades
- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) — palette, typography, components, motion and accessibility
- [docs/BACKUP_FORMAT.md](docs/BACKUP_FORMAT.md) — exact JSON format and import/export semantics
- [docs/TESTING.md](docs/TESTING.md) — test commands, coverage, fixtures and offline verification

## Known limitations

- This is a foundation, not the finished study workflow. Creating and editing exams, subjects, chapters, topics, tasks, cards, questions and sessions is planned for later phases. The intended way to get a populated database today is to import a valid backup.
- The JSON backup format is versioned but there are no migrations yet beyond schema version 1.
- There is no cloud sync, multi-user support or encryption at rest.
- Browser automation covers Chromium only; no visual-regression or cross-browser matrix is included.
- Service-worker updates are picked up network-first on navigation; there is no custom "update available" prompt.


