# Security Policy

## Scope

SyllabusFlow is an offline-first application. Its current design stores study records in the browser's IndexedDB database and does not require a user account or cloud service.

Security issues may still arise in application code, dependencies, the service worker, build and deployment workflows, or backup import/export handling.

## Reporting a vulnerability

Please do not report exploitable vulnerabilities in a public issue.

Use the repository's **Security** tab and choose **Report a vulnerability** if private vulnerability reporting is enabled. If that option is unavailable, contact the repository owner through their GitHub profile and request a private channel.

Include:

- A concise description of the issue.
- The affected version, commit or file.
- Reproduction steps that do not expose anyone else's data.
- The potential impact.
- A suggested fix, if known.

Do not include passwords, API tokens, private backups or personal study data in a report.

## Supported development line

Security fixes are currently made against the main branch. There is no formal release/support policy yet.

## Disclosure

Please allow the maintainer a reasonable opportunity to investigate and prepare a fix before publicly disclosing a vulnerability.
