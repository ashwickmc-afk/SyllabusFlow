# Contributing to SyllabusFlow

Thanks for considering a contribution. SyllabusFlow is an offline-first study app; contributions should preserve its focus on simplicity, accessibility and user-owned local data.

## Before you start

- Read [README.md](README.md) to understand the current feature status.
- Read [ARCHITECTURE.md](ARCHITECTURE.md) before changing application structure.
- For larger changes, open an issue or discussion first so the scope can be agreed.
- Check existing issues and pull requests to avoid duplicate work.

## Development setup

Requirements: Node.js 22+ and npm 10+.

~~~bash
git clone https://github.com/ashwickmc-afk/SyllabusFlow.git
cd SyllabusFlow
npm ci
npm run dev
~~~

## Checks

Run the checks relevant to your change:

~~~bash
npm run typecheck
npm test
npm run build
~~~

For browser tests:

~~~bash
npx playwright install chromium
npm run e2e
~~~

For the production offline smoke test, build first and then run:

~~~bash
npm run build
npm run test:offline
~~~

## Engineering guidelines

- Preserve the offline-first, local-only design unless a proposal explicitly changes it.
- Do not add accounts, telemetry, analytics, remote fonts or runtime API calls without discussing the privacy and architecture implications first.
- Keep data validation at service and storage boundaries.
- Protect existing IndexedDB records and backup compatibility.
- Make user-facing controls functional; do not add decorative controls that imply unfinished behaviour.
- Preserve keyboard navigation, accessible labels, reduced-motion support and mobile touch targets.
- Prefer existing dependencies and patterns. Explain why a new dependency is needed and verify its licence.
- Keep planned features clearly labelled until their complete workflows are implemented.
- Add or update tests when changing behaviour.

## Pull requests

A useful pull request includes:

1. A concise problem statement and summary of the change.
2. The implementation approach and any relevant trade-offs.
3. Tests and commands actually run, with results.
4. Screenshots or a short recording for visual changes.
5. Notes about data-model, backup-format or privacy implications.

Keep changes focused. Do not bundle unrelated refactors into a feature or bug-fix pull request.

## License

By submitting a contribution, you agree that your contribution is made available under the project's GNU General Public License v3.0-only, subject to the license terms. You retain copyright in your own contributions.
