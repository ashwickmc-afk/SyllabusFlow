# Testing

SyllabusFlow uses two complementary suites:

1. **Node unit and storage tests** via Node's built-in test runner, TypeScript through `tsx`, and `fake-indexeddb` for the data layer.
2. **Playwright browser tests** against the Vite dev server, plus a production offline smoke test.

There is no test framework abstraction and no mocking library. Tests exercise the real validators, real repositories, real backup parser and real DOM wherever practical.

## Prerequisites

- Node.js 22 or newer
- npm 10 or newer
- Chromium installed for Playwright: `npx playwright install chromium`
- A production build before running the offline smoke test

## Commands

```bash
npm install
npm run typecheck        # strict TypeScript across src, tests, e2e and configs
npm test                 # 10 files, 75 tests via node:test + tsx
npx playwright install chromium
npm run e2e              # 21 browser tests against a Vite dev server on port 4174/syllabusflow/
npm run build            # typecheck + production build
npm run test:offline     # requires the build; starts preview on port 4175/syllabusflow/ itself
```

Playwright can also be run with `npx playwright test`; `npm run e2e` is a convenience alias. Use `npx playwright test e2e/backup.spec.ts` to run one file.

## Ports and servers

| Command | Port | Notes |
| --- | --- | --- |
| `npm run dev` | 5173 | Development only; no service worker |
| `npm run preview` | 4173 | Serves `dist/` |
| `npm run e2e` | 4174 | Playwright config starts the dev server automatically; `reuseExistingServer` outside CI |
| `npm run test:offline` | 4175 | Script starts a Vite preview process directly with Node, then kills it |

The offline script launches `node_modules/vite/bin/vite.js` with `process.execPath` instead of spawning `npm.cmd`. This avoids the Windows `.cmd` shell issue and means killing the child terminates the real preview server. It waits for an active service worker, reloads once online so the page is controlled, then disables the network and reloads again.

## Unit and storage tests (`tests/`)

The runner is `scripts/run-tests.mjs`: it recursively finds `tests/**/*.test.ts`, sorts the files and invokes `node --import tsx --test <files>`. Discovery is explicit because Node's glob handling for TypeScript paths is inconsistent on Windows.

| File | Tests | Covers |
| --- | --- | --- |
| `tests/dates.test.ts` | 6 | Local date validation, canonical UTC timestamps, DST-safe day addition, calendar-day differences, due-date checks, local wall-clock preservation |
| `tests/revision.test.ts` | 6 | Okay/easy/difficult stage and interval rules, interval floor, ladder clamping, custom ladders, invalid input rejection |
| `tests/summary.test.ts` | 6 | Safe percentages, due review checks with suspension, topic/card due counts, task summaries, status counts, dashboard aggregation |
| `tests/validators.test.ts` | 8 | Field errors and normalization for all 11 entities, conditional task timestamps, chronological rules, per-question-type answer rules, settings singleton and interval ordering |
| `tests/backup.test.ts` | 7 | Valid backup parsing, markers, future schemas, unknown keys, missing/oversized arrays, duplicate IDs, issue truncation with accurate totals, inert HTML strings |
| `tests/storage.test.ts` | 6 | Schema version and store set, repository CRUD and reference failures, cascade deletion, merge round-trip, replace atomicity, erase-all |
| `tests/csv.test.ts` | 2 | CSV quoting, formula-injection defence, sorting and orphan skipping |
| `tests/router.test.ts` | 3 | Hash parsing, query strings, static and parameterised routes, malformed escapes and unknown routes |

`tests/helpers.ts` provides complete entity factories, validity-respecting fixtures and isolated test databases. Each storage test opens a uniquely named database and deletes it afterwards. `fake-indexeddb/auto` is imported before the storage tests so `Storage` runs unmodified.

The current unit suite is **75 tests across 10 files**.

## Browser tests (`e2e/`)

Playwright is configured with one Chromium project, one worker and no retries. The dev server is started on `http://127.0.0.1:4174`. Traces are retained only on failure.

| File | Tests | Covers |
| --- | --- | --- |
| `e2e/app.spec.ts` | 3 | All 12 routes at 360px and 1440px, exact H1 and document title, no horizontal overflow, no console/page errors, no non-local requests; friendly 404 |
| `e2e/deep-link.spec.ts` | 2 | Hash deep links survive reloads; dirty hash variants normalise; missing subject and unknown routes handle reloads |
| `e2e/theme.spec.ts` | 3 | Dark default, light selection persisted across reload/navigation, system preference and OS changes, theme mirrored into IndexedDB settings |
| `e2e/backup.spec.ts` | 4 | Valid merge populates the DB/dashboard, invalid JSON rejected without data loss, replace requires typed `REPLACE`, export downloads a marked JSON file |
| `e2e/a11y.spec.ts` | 4 | Skip link, heading focus and visible focus ring, mobile drawer and 44px link targets, destructive dialog focus/phrase/Escape/restore, reduced motion |

The current browser suite is **21 tests across 7 files**.

Fixtures in `e2e/fixtures.ts` are shaped exactly like real exports and are imported through the production Settings file input. There is no direct database seeding in E2E: the import path is the same one a user takes. The theme test reads the settings record from IndexedDB only to verify the mirroring behaviour.

### Coverage notes

- Route tests use `page.goto` for each route, so hash deep links and full reloads are exercised.
- The “no external requests” assertion treats the Playwright origin (`127.0.0.1:4174`) as the only permitted origin. Local Vite assets are allowed.
- The console-error assertion fails on any `console.error` or uncaught page error. This includes missing assets and application exceptions.
- Touch-target assertions allow a half-pixel tolerance (`43.5px`) because of device-pixel rounding while the CSS token is 44px.
- Reduced motion is asserted by reading computed transition/animation durations on a populated UI.

## Last verified results

Verified on **2026-12-10** on Windows with Node v22.23.2 and npm 10.9.8:

```text
npm run typecheck
> tsc --noEmit
(no output, exit 0)

npm test
Running 10 test files with node:test via tsx
# tests 75
# pass 75
# fail 0
# cancelled 0
# skipped 0
# todo 0

npx playwright test
Running 21 tests using 1 worker
21 passed

npm run build
✓ 35 modules transformed.
dist/index.html                 2.25 kB │ gzip:  1.03 kB
dist/assets/style-XlkR-ec2.css  39.78 kB │ gzip:  7.59 kB
dist/assets/index-5KmDFNv8.js   76.80 kB │ gzip: 24.55 kB

npm run test:offline
Offline reload: PASS
HTTP status while offline: 200
Heading rendered offline: Dashboard
```

Hashed asset names change on every build; sizes above are the recorded build at verification time.

## Manual and environment checks

- The app is tested at 360px and 1440px widths; intermediate breakpoints are CSS media queries documented in [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).
- Offline verification uses Chromium's offline context, not a separate local server outage simulation.
- Browser storage is per Playwright context. Every E2E test starts with an empty database and default dark theme.
- `npm run test:offline` needs `npm run build` immediately before it if the service-worker precache list or hashes changed.

## Known gaps

- Browser automation covers Chromium only; Firefox and WebKit are not installed or asserted.
- There is no screenshot or visual-regression suite. Layout assertions are structural and overflow-based.
- There is no automated colour-contrast test. Key token pairs are documented with computed ratios in the design system.
- Native file-picker interaction is simulated with `setInputFiles`; the real OS dialog is not automated.
- Quota-exceeded, storage-blocked and service-worker update-prompt paths are handled defensively in code but are not exhaustively simulated in tests.
- Service-worker cache invalidation is tested by the production offline smoke test, not by a versioned-update scenario.
