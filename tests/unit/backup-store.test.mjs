// Backup folder: interrupted writes, checksums, manifests, one operation at a time, low disk, old formats.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const store = require('../../desktop/backup-store.js');

const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-bk-')); for (const s of ['media', 'bibles']) fs.mkdirSync(path.join(d, s)); return d; };
const lib = n => JSON.stringify({ songs: Array.from({ length: n }, (_, i) => ({ id: 's' + i })), services: [] });

test('a library is written with its checksum; a reader sees ok', async () => {
  const r = tmp(); await store.writeLibrary(r, 'library-2026-12-01.json', lib(3));
  assert.equal(await store.checkFile(path.join(r, 'library-2026-12-01.json')), 'ok');
  assert.ok(!fs.existsSync(path.join(r, 'library-2026-12-01.json.sha256.next')));
  assert.deepEqual(fs.readdirSync(r).filter(f => f.endsWith('.part')), []);
});

test('a stop between the library and its checksum: the next read repairs it instead of calling it damaged', async () => {
  const r = tmp(), f = path.join(r, 'library-2026-12-01.json');
  await store.writeLibrary(r, 'library-2026-12-01.json', lib(3));
  // the next backup got as far as writing the new checksum (.next) and the new library, then stopped
  const text = lib(4); fs.writeFileSync(f + '.sha256.next', store.sha256(Buffer.from(text)) + '  x\n'); fs.writeFileSync(f, text);
  assert.equal(await store.checkFile(f), 'ok');
  assert.ok(!fs.existsSync(f + '.sha256.next'), 'the checksum moved into place');
  assert.equal(fs.readFileSync(f + '.sha256', 'utf8').split(' ')[0], store.sha256(Buffer.from(text)));
  // stopped before the library was renamed: the old library still matches the old checksum
  const r2 = tmp(), f2 = path.join(r2, 'library-2026-12-01.json');
  await store.writeLibrary(r2, 'library-2026-12-01.json', lib(3));
  fs.writeFileSync(f2 + '.sha256.next', store.sha256(Buffer.from(lib(9))) + '  x\n');
  assert.equal(await store.checkFile(f2), 'ok');
});

test('missing and wrong checksums: none for an old backup, damaged when the file changed', async () => {
  const r = tmp(), f = path.join(r, 'library-2020-01-01.json'); fs.writeFileSync(f, lib(2));
  assert.equal(await store.checkFile(f), 'none');
  fs.writeFileSync(f + '.sha256', 'ab'.repeat(32) + '  library-2020-01-01.json\n');
  assert.equal(await store.checkFile(f), 'damaged');
});

test('an interrupted write leaves the good file and a .part, which the next backup removes', async () => {
  const r = tmp(), f = path.join(r, 'media', 'a');
  await store.writeVerified(f, Buffer.from('good'));
  const part = f + '.123-x-1.part'; fs.writeFileSync(part, 'half');
  assert.equal(fs.readFileSync(f, 'utf8'), 'good');
  assert.equal(await store.cleanParts(r, 0), 1);
  assert.ok(!fs.existsSync(part));
  // a write that fails part-way removes its own .part and keeps the old file
  const orig = fs.promises.rename; fs.promises.rename = async () => { const e = new Error('x'); e.code = 'EIO'; throw e; };
  try { await assert.rejects(store.writeVerified(f, Buffer.from('new')), /could not be read or written/); } finally { fs.promises.rename = orig; }
  assert.equal(fs.readFileSync(f, 'utf8'), 'good');
  assert.deepEqual(fs.readdirSync(path.join(r, 'media')), ['a']);
});

test('operations run one at a time, in order', async () => {
  const seen = []; let running = 0, most = 0;
  const op = (n, ms) => store.serial(async () => { running++; most = Math.max(most, running); await new Promise(r => setTimeout(r, ms)); seen.push(n); running--; return n; });
  const failing = store.serial(async () => { throw new Error('boom'); });
  const all = await Promise.all([op(1, 30), op(2, 5), op(3, 15)]);
  await assert.rejects(failing, /boom/);
  assert.deepEqual(all, [1, 2, 3]); assert.deepEqual(seen, [1, 2, 3]); assert.equal(most, 1);
  // two whole backups at once: both libraries complete, nothing interleaved
  const r = tmp();
  await Promise.all([1, 2, 3, 4].map(i => store.serial(() => store.writeLibrary(r, 'library-2026-12-01.json', lib(i)))));
  assert.equal(await store.checkFile(path.join(r, 'library-2026-12-01.json')), 'ok');
});

test('low disk: refused before writing, with a plain message; driver errors are put in plain words', async () => {
  await assert.rejects(store.ensureSpace(os.tmpdir(), 1e6, async () => 10e6), e => e.code === 'ENOSPC' && /drive is full/.test(e.message));
  await store.ensureSpace(os.tmpdir(), 1e6, async () => 1e12);
  await store.ensureSpace(os.tmpdir(), 1e6, async () => { throw new Error('not supported'); });   // can't tell: goes ahead
  for (const [code, re] of [['ENOSPC', /full/], ['EACCES', /permission/], ['EROFS', /read-only/], ['ENOENT', /USB stick/]]) {
    const e = new Error('raw'); e.code = code; assert.match(store.plainError(e).message, re);
  }
  const other = new Error('other'); assert.equal(store.plainError(other), other);
});

test('manifest: published last; a complete backup verifies; missing and damaged files are reported', async () => {
  const r = tmp(), name = 'library-2026-12-01.json', sums = await store.readSums(r);
  await store.writeLibrary(r, name, lib(3));
  assert.equal(await store.readManifest(r, name), null, 'no manifest until the files are in');
  await store.putFile(r, 'media', 'm1', Buffer.from('one'), sums);
  await store.putFile(r, 'media', 'm2', Buffer.from('two!'), sums);
  await store.putFile(r, 'bibles', 'b1.json', Buffer.from('{"v":1}'), sums);
  const p = await store.publishManifest(r, name, { media: ['m1', 'm2', 'gone'], bibles: ['b1.json'] }, sums, '1.35.2');
  assert.deepEqual(p.missing, ['media/gone']);
  let v = await store.verifyBackup(r, name);
  assert.deepEqual([v.manifest, v.complete, v.library, v.missing, v.damaged], [true, true, 'ok', ['media/gone'], []]);
  assert.ok(JSON.parse(fs.readFileSync(path.join(r, 'checksums.json'), 'utf8')).files['media/m1'].sha256);
  // a file changes (same size) and another disappears
  fs.writeFileSync(path.join(r, 'media', 'm1'), 'ONE'); fs.unlinkSync(path.join(r, 'bibles', 'b1.json'));
  v = await store.verifyBackup(r, name);
  assert.deepEqual([v.damaged, v.missing.sort()], [['media/m1'], ['bibles/b1.json', 'media/gone']]);
  // the library rewritten but the backup interrupted before its manifest: not complete
  await store.writeLibrary(r, name, lib(5));
  v = await store.verifyBackup(r, name); assert.deepEqual([v.complete, v.library], [false, 'ok']);
  // the library itself damaged
  fs.writeFileSync(path.join(r, name), lib(6));
  v = await store.verifyBackup(r, name); assert.equal(v.library, 'damaged');
});

test('a file that is already there is not copied again, unless its size no longer matches', async () => {
  const r = tmp(), sums = await store.readSums(r);
  assert.equal((await store.putFile(r, 'media', 'x', Buffer.from('abc'), sums)).written, true);
  assert.equal((await store.putFile(r, 'media', 'x', Buffer.from('abc'), sums)).written, false);
  fs.writeFileSync(path.join(r, 'media', 'x'), 'ab');   // cut short
  assert.deepEqual(await store.goodNames(r, 'media', sums), [], 'not counted as backed up');
  assert.equal((await store.putFile(r, 'media', 'x', Buffer.from('abc'), sums)).written, true);
  assert.equal(fs.readFileSync(path.join(r, 'media', 'x'), 'utf8'), 'abc');
  fs.writeFileSync(path.join(r, 'media', 'y.123-a-1.part'), 'half');
  assert.deepEqual(await store.goodNames(r, 'media', sums), ['x'], 'unfinished files are not counted');
});

test('old formats: a folder from before 1.35 (no checksums, no manifest) still lists and verifies as unchecked', async () => {
  const r = tmp(), name = 'library-2024-05-05.json'; fs.writeFileSync(path.join(r, name), lib(4)); fs.writeFileSync(path.join(r, 'media', 'm'), 'old');
  const v = await store.verifyBackup(r, name);
  assert.deepEqual([v.manifest, v.library, v.missing, v.damaged], [false, 'none', [], []]);
  assert.deepEqual(await store.goodNames(r, 'media', await store.readSums(r)), ['m']);
  fs.writeFileSync(path.join(r, 'checksums.json'), '{not json');
  assert.deepEqual((await store.readSums(r)).files, {}, 'an unreadable checksums.json is started again');
});

test('generations move and go together: library, checksum and manifest', async () => {
  const r = tmp(), sums = await store.readSums(r);
  await store.writeLibrary(r, 'library-2026-12-01.json', lib(20)); await store.publishManifest(r, 'library-2026-12-01.json', {}, sums);
  await store.renameGeneration(r, 'library-2026-12-01.json', 'library-2026-12-01-kept-101010.json');
  assert.deepEqual(fs.readdirSync(r).filter(f => f.startsWith('library')).sort(),
    ['library-2026-12-01-kept-101010.json', 'library-2026-12-01-kept-101010.json.sha256', 'library-2026-12-01-kept-101010.manifest.json']);
  assert.equal((await store.verifyBackup(r, 'library-2026-12-01-kept-101010.json')).complete, true);
  await store.removeGeneration(r, 'library-2026-12-01-kept-101010.json');
  assert.deepEqual(fs.readdirSync(r).filter(f => f.startsWith('library')), []);
});
