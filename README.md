<div align="center">
  <img src="public/icons/icon-512.svg" alt="SyllabusFlow app icon" width="104" height="104">
  <h1>SyllabusFlow</h1>
  <p><strong>Study smarter. Stay organized. Keep progressing.</strong></p>
  <p>An offline-first study companion for organizing exams and syllabuses, managing subjects, and building focused study habits.</p>
  <p>
    <a href="https://ashwickmc-afk.github.io/SyllabusFlow/"><strong>Open SyllabusFlow ↗</strong></a>
    &nbsp;·&nbsp;
    <a href="#quick-start">Run locally</a>
    &nbsp;·&nbsp;
    <a href="ARCHITECTURE.md">Architecture</a>
    &nbsp;·&nbsp;
    <a href="CONTRIBUTING.md">Contribute</a>
  </p>
  <p>
    <a href="https://github.com/ashwickmc-afk/SyllabusFlow/actions/workflows/deploy.yml"><img alt="GitHub Pages deployment" src="https://img.shields.io/github/actions/workflow/status/ashwickmc-afk/SyllabusFlow/deploy.yml?branch=main&label=Pages%20deploy&logo=githubactions"></a>
    <a href="LICENSE"><img alt="GPL-3.0-only license" src="https://img.shields.io/badge/license-GPL--3.0--only-blue.svg"></a>
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
    <img alt="Progressive Web App" src="https://img.shields.io/badge/PWA-installable-5A45FF?logo=pwa&logoColor=white">
    <img alt="Offline first" src="https://img.shields.io/badge/offline-first-local%20data-25855A">
  </p>
</div>

---

## About

SyllabusFlow is a personal study manager designed to keep study planning simple and personal. It runs in the browser, can be installed as a Progressive Web App (PWA), and stores study data locally in the browser's IndexedDB database.

- **No account required.** There is no sign-up or login flow.
- **Offline-first.** The production app shell is cached so it can reopen without a network connection.
- **Local data.** Study records remain in the current browser profile; they are not synced to a server.
- **Portable backups.** Export or import a JSON backup, and export supported records as CSV.
- **Responsive interface.** Designed for phone and desktop layouts, with light, dark and system themes.

> [!IMPORTANT]
> SyllabusFlow is actively being built. The implemented features are listed below; screens marked **Planned** are honest placeholders, not finished workflows.

## Features

| Feature | What it provides | Status |
| --- | --- | --- |
| Dashboard | A real-data overview with a useful empty state | Implemented |
| Syllabus manager | Manage exam groups and syllabus structure | Implemented |
| Subject details | View chapters and topics for a subject | Implemented |
| Focus sessions | Focus timer, pause/resume, breaks and local session history | Implemented |
| Settings | Theme, JSON backup/restore, CSV export, storage summary and erase-all controls | Implemented |
| Local data layer | IndexedDB repositories, validation, references and cascading deletes | Implemented |
| PWA and offline shell | Installable app manifest, icons and service-worker caching | Implemented |
| Today and Planner | Daily agenda and task planning | Planned |
| Revision and Flashcards | Spaced review queue and active recall | Planned |
| Practice and Mistakes | Question practice and mistake notebook | Planned |
| Analytics | Study progress and activity summaries | Planned |

### Routes

All navigation uses hash-based routes, so refreshing a route does not require a server-side rewrite.

| Route | Screen | Status |
| --- | --- | --- |
| <code>#/</code> | Dashboard | Implemented |
| <code>#/syllabus</code> | Syllabus manager | Implemented |
| <code>#/subjects/:id</code> | Subject details | Implemented |
| <code>#/focus</code> | Focus sessions | Implemented |
| <code>#/settings</code> | Settings | Implemented |
| <code>#/today</code> | Today | Planned |
| <code>#/planner</code> | Planner | Planned |
| <code>#/revision</code> | Revision | Planned |
| <code>#/flashcards</code> | Flashcards | Planned |
| <code>#/practice</code> | Practice | Planned |
| <code>#/mistakes</code> | Mistake notebook | Planned |
| <code>#/analytics</code> | Analytics | Planned |

Unknown routes show a friendly not-found screen. A missing subject ID is handled without crashing the application.

## Quick start

### Requirements

- Node.js 22 or newer
- npm 10 or newer
- A modern browser with IndexedDB and ES2022 support

### Run locally

~~~bash
git clone https://github.com/ashwickmc-afk/SyllabusFlow.git
cd SyllabusFlow
npm ci
npm run dev
~~~

Vite serves the development app at <code>http://127.0.0.1:5173/SyllabusFlow/</code>.

### Build and preview

~~~bash
npm run build
npm run preview
~~~

The production bundle is generated in <code>dist/</code>. Preview runs at <code>http://127.0.0.1:4173/SyllabusFlow/</code>.

## Quality checks

| Command | Purpose |
| --- | --- |
| <code>npm run typecheck</code> | Run TypeScript checks without emitting files |
| <code>npm test</code> | Run the unit and storage test suite |
| <code>npm run e2e</code> | Run Playwright browser tests |
| <code>npm run build</code> | Typecheck and create the production build |
| <code>npm run test:offline</code> | Verify that the production app shell reloads offline |

For first-time Playwright setup, install Chromium:

~~~bash
npx playwright install chromium
~~~

The last local verification recorded in this repository (December 9, 2026) reported 75 passing unit tests, 21 passing Playwright tests, a successful typecheck and a successful production build. The GitHub Pages deployment workflow also completed successfully on December 10, 2026. See the live [Actions history](https://github.com/ashwickmc-afk/SyllabusFlow/actions).

## Install the PWA

Open the [SyllabusFlow web app](https://ashwickmc-afk.github.io/SyllabusFlow/) over HTTPS.

- **Android (Chrome):** open the browser menu and choose **Install app** or **Add to Home screen**.
- **Desktop (Chrome, Edge or Brave):** use the install icon in the address bar or the browser's **Install page as app** option.
- **iPhone/iPad (Safari):** use **Share → Add to Home Screen**.

An installed PWA opens in a standalone window. Its data belongs to that browser profile on that device.

## Deployment

SyllabusFlow is a static site hosted on GitHub Pages. The workflow at <code>.github/workflows/deploy.yml</code> runs when changes are pushed to <code>main</code>:

1. Checks out the repository.
2. Installs the locked npm dependencies with <code>npm ci</code>.
3. Runs TypeScript checks and unit tests.
4. Builds the production app.
5. Publishes <code>dist/</code> to the <code>gh-pages</code> branch.

The Pages project-site path is <code>/SyllabusFlow/</code>, configured in <code>vite.config.ts</code>. If you fork the repository under a different project name, update the Vite base path before deploying.

To configure Pages for a fork, open **Settings → Pages**, choose **Deploy from a branch**, then select <code>gh-pages</code> and the root folder. The first successful deployment creates the publishing branch.

## Data and privacy

- The app stores study records in IndexedDB in the current browser profile.
- There are no user accounts, cloud sync or app analytics in the current implementation.
- Using another browser or device does not automatically transfer data.
- Clearing the browser's site data removes the local database.
- JSON backups are downloaded locally and are **not encrypted**. Store them somewhere you trust.
- Theme preference is stored locally.
- Erase-all and backup-replacement operations require typed confirmation.

SyllabusFlow is designed to keep personal study data on the device. Review the implementation and dependency changes before making broader privacy claims about future versions.

## Project structure

~~~text
src/
  main.ts                  Application bootstrap
  router.ts                Hash parsing and route matching
  routes.ts                Route registry and screen mapping
  pwa.ts                   Production service-worker registration
  types/                   Entity models and constants
  domain/                  Dates, IDs, scheduler and calculations
  data/                    IndexedDB schema, repositories and backup logic
  services/                Application services and business rules
  ui/                      DOM helpers, components, shell and theme
  screens/                 Dashboard, syllabus, subject, focus and settings
  styles/                  Design tokens and screen styles
tests/                     Unit and storage tests
e2e/                       Playwright browser tests
scripts/                   Test runner and offline smoke test
public/                    PWA manifest, icons and service worker
docs/                      Architecture, data model and design documentation
android/                   Preserved Capacitor Android project
~~~

## Documentation

- [Architecture](ARCHITECTURE.md) — application layers, boot sequence and data flow
- [Data model](docs/DATA_MODEL.md) — entities, indexes, references and cascades
- [Design system](docs/DESIGN_SYSTEM.md) — colours, typography, components and accessibility
- [Backup format](docs/BACKUP_FORMAT.md) — JSON import/export format
- [Testing guide](docs/TESTING.md) — test commands, fixtures and verification
- [Contributing](CONTRIBUTING.md) — development and pull-request guidelines
- [Security policy](SECURITY.md) — responsible vulnerability reporting

## Roadmap

The project is being developed in small, testable phases. Current priorities are to complete the study workflows while preserving the local-first architecture.

Planned areas include the daily agenda, study planner, revision queue, flashcards, practice questions, mistake tracking and analytics. They will be marked implemented only when their user workflows work and are tested.

## Contributing

Bug reports, focused improvements and thoughtful feature proposals are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

SyllabusFlow is licensed under the **GNU General Public License v3.0 only**. See [LICENSE](LICENSE) for the complete terms.
