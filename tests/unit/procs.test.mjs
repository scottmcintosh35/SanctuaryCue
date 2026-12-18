// Child processes: one ending for every way a program stops, and nothing left running at the end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const procs = require('../../desktop/procs.js');
const ending = (file, args, opts = {}) => new Promise(res => { let n = 0; const calls = []; const c = procs.spawn(file, args, { windowsHide: true, ...opts }, (...a) => { n++; calls.push(a); setTimeout(() => res({ c, n, calls }), 300); }); });

test('a program that does not exist ends once, with the error', async () => {
  const r = await ending(path.join(os.tmpdir(), 'no-such-program-' + Date.now() + '.exe'), []);
  assert.equal(r.n, 1); assert.equal(r.calls[0][0].code, 'ENOENT'); assert.equal(r.calls[0][1], null);
  assert.equal(procs.count(), 0);
});

test('a file that is not a program ends once, with the error', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-procs-')), f = path.join(dir, 'not-a-program.exe'); fs.writeFileSync(f, 'just text');
  try { const r = await ending(f, []); assert.equal(r.n, 1); assert.ok(r.calls[0][0], 'an error'); assert.equal(procs.count(), 0); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a program that runs and stops ends once, with its exit code', async () => {
  const r = await ending(process.execPath, ['-e', 'process.exit(3)']);
  assert.equal(r.n, 1); assert.equal(r.calls[0][0], null); assert.equal(r.calls[0][1], 3);
});

test('killAll stops every program still running', async () => {
  const ends = [];
  for (let i = 0; i < 3; i++) procs.spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { windowsHide: true }, (...a) => ends.push(a));
  const ran = procs.execFile(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { windowsHide: true }, err => ends.push([err]));
  assert.ok(ran); assert.equal(procs.count(), 4);
  await new Promise(r => setTimeout(r, 300));
  assert.equal(procs.killAll(), 4); assert.equal(procs.count(), 0);
  await new Promise(r => setTimeout(r, 800));
  assert.equal(ends.length, 4, 'each ended once');
});
