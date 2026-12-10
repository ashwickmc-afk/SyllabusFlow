import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const TEST_ROOT = 'tests';

/** Node's test runner does not reliably expand TypeScript globs on Windows. */
function collectTestFiles(dir) {
  const entries = [];
  for (const name of readdirSync(dir).sort()) {
    const fullPath = join(dir, name);
    if (statSync(fullPath).isDirectory()) {
      entries.push(...collectTestFiles(fullPath));
    } else if (name.endsWith('.test.ts')) {
      entries.push(fullPath);
    }
  }
  return entries;
}

const files = collectTestFiles(TEST_ROOT);
if (files.length === 0) {
  console.error('No test files found under tests/.');
  process.exit(1);
}

console.log(`Running ${files.length} test files with node:test via tsx\n`);
const result = spawnSync(process.execPath, ['--import', 'tsx', '--test', ...files], {
  stdio: 'inherit',
  shell: false
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
