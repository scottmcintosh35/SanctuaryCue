// Runs the unit tests: node scripts/test-unit.mjs [name ...]
// Finds tests/unit/*.test.mjs and passes each file to `node --test` by its path. Passing the folder
// (`node --test tests/unit/`) is read differently by some Node versions (in Node 22 a directory argument
// is treated as a file to run, and fails). With names, only the files whose name contains one of them run.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'tests', 'unit');
const want = process.argv.slice(2).map(s => s.toLowerCase());
const files = fs.readdirSync(dir).filter(f => f.endsWith('.test.mjs')).filter(f => !want.length || want.some(w => f.toLowerCase().includes(w))).sort().map(f => path.join(dir, f));
if (!files.length) { console.error('No unit test files' + (want.length ? ' matching ' + want.join(', ') : '') + ' in tests/unit'); process.exit(1); }
const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit', cwd: root });
process.exit(r.status === null ? 1 : r.status);
