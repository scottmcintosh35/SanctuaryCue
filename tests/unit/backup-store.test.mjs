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
  // 1.35.3: a file with no checksum is no longer trusted for being there: the next backup sends it and putFile compares
  assert.deepEqual(await store.goodNames(r, 'media', await store.readSums(r)), []);
  const s = await store.readSums(r);
  assert.deepEqual([(await store.putFile(r, 'media', 'm', Buffer.from('old'), s)).written, s.files['media/m'].size], [false, 3], 'the same contents: recorded, not copied');
  // 1.36: the file there was exactly as recorded, so different contents from the library are a newer version
  // ("replaced"), not damage ("repaired"; covered by the 1.36 tests below); it is written and recorded either way
  assert.deepEqual((await store.putFile(r, 'media', 'm', Buffer.from('new'), s)), { ...s.files['media/m'], written: true, repaired: false, replaced: true }, 'different contents: written again');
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

// ---- 1.35.3 ----
const touch = (f, ms) => { const t = new Date(ms); fs.utimesSync(f, t, t); };

test('same-size corruption: not trusted for its size, found by the rolling check, repaired from the library', async () => {
  const r = tmp(), s = await store.readSums(r), f = path.join(r, 'media', 'pic');
  await store.putFile(r, 'media', 'pic', Buffer.from('picture-bytes'), s);
  assert.deepEqual(await store.goodNames(r, 'media', s), ['pic']);
  // changed in place, same size (a program wrote over it): its time changed, so it is no longer taken as good
  fs.writeFileSync(f, 'PICTURE-BYTES'); touch(f, Date.now() + 60e3);
  assert.deepEqual(await store.goodNames(r, 'media', s), [], 'changed since recorded: sent again');
  // bit rot: same size AND same time; only hashing finds it
  const s2 = await store.readSums(r); fs.writeFileSync(f, 'picture-bytes'); await store.putFile(r, 'media', 'pic', Buffer.from('picture-bytes'), s2);
  const rec = s2.files['media/pic']; fs.writeFileSync(f, 'picture-byteZ'); touch(f, rec.mtime);
  assert.deepEqual(await store.goodNames(r, 'media', s2), ['pic'], 'size and time match: looks good without hashing');
  const c = await store.verifySome(r, s2);
  assert.deepEqual(c.damaged, ['media/pic']); assert.ok(s2.damaged['media/pic']);
  assert.deepEqual(await store.goodNames(r, 'media', s2), [], 'once found damaged, it is sent again');
  const p = await store.putFile(r, 'media', 'pic', Buffer.from('picture-bytes'), s2);
  assert.deepEqual([p.written, p.repaired, fs.readFileSync(f, 'utf8'), !!s2.damaged['media/pic']], [true, true, 'picture-bytes', false]);
  assert.equal((await store.verifySome(r, s2)).damaged.length, 0);
});

test('the rolling check stays within its budget, checking the files checked longest ago first', async () => {
  const r = tmp(), s = await store.readSums(r);
  for (const n of ['a', 'b', 'c', 'd']) await store.putFile(r, 'media', n, Buffer.alloc(1000, n), s);
  s.files['media/a'].verified = 1; s.files['media/b'].verified = 2; s.files['media/c'].verified = 0; s.files['media/d'].verified = Date.now();
  const c = await store.verifySome(r, s, 1500);
  assert.equal(c.checked, 2); assert.ok(s.files['media/c'].verified > 2 && s.files['media/a'].verified > 2, 'c (never) and a (oldest) first');
  assert.equal(s.files['media/b'].verified, 2);
});

test('a manifest never takes the hash of a damaged file as the truth', async () => {
  const r = tmp(), name = 'library-2026-12-01.json', s = await store.readSums(r);
  await store.writeLibrary(r, name, lib(2)); await store.putFile(r, 'media', 'm', Buffer.from('good'), s);
  const good = s.files['media/m'].sha256, f = path.join(r, 'media', 'm');
  fs.writeFileSync(f, 'bad!'); touch(f, Date.now() + 60e3);
  const p = await store.publishManifest(r, name, { media: ['m'] }, s);
  assert.deepEqual(p.damaged, ['media/m']); assert.equal(p.manifest.files['media/m'].sha256, good, 'listed with the hash it was written with');
  const v = await store.verifyBackup(r, name);
  assert.deepEqual([v.health, v.library, v.media.damaged, v.bibles.damaged], ['damaged', 'ok', ['media/m'], []]);
});

test('health: the library and its files are reported apart; missing or damaged files are never "healthy"', async () => {
  const r = tmp(), name = 'library-2026-12-02.json', s = await store.readSums(r);
  await store.writeLibrary(r, name, lib(2));
  await store.putFile(r, 'media', 'm', Buffer.from('m'), s); await store.putFile(r, 'bibles', 'b.json', Buffer.from('{}'), s);
  await store.publishManifest(r, name, { media: ['m'], bibles: ['b.json'] }, s);
  let v = await store.verifyBackup(r, name);
  assert.deepEqual([v.health, v.committed, v.library, v.media.listed, v.bibles.listed], ['healthy', true, 'ok', 1, 1]);
  fs.unlinkSync(path.join(r, 'bibles', 'b.json'));
  v = await store.verifyBackup(r, name); assert.deepEqual([v.health, v.library, v.bibles.missing, v.media.missing], ['incomplete', 'ok', ['bibles/b.json'], []]);
  fs.writeFileSync(path.join(r, 'media', 'm'), 'M');
  v = await store.verifyBackup(r, name); assert.deepEqual([v.health, v.library, v.media.damaged], ['damaged', 'ok', ['media/m']], 'files damaged, library fine');
  await store.putFile(r, 'media', 'm', Buffer.from('m'), s); await store.putFile(r, 'bibles', 'b.json', Buffer.from('{}'), s);
  fs.writeFileSync(path.join(r, name), lib(3));   // the library itself changed
  v = await store.verifyBackup(r, name); assert.deepEqual([v.health, v.library, v.media.damaged, v.bibles.missing], ['damaged', 'damaged', [], []], 'library damaged, files fine');
});

test('manifests are checked: paths outside the folder, odd names and other shapes are refused, nothing outside is read', async () => {
  const r = tmp(), name = 'library-2026-12-03.json', s = await store.readSums(r);
  await store.writeLibrary(r, name, lib(1)); await store.publishManifest(r, name, {}, s);
  const m = JSON.parse(fs.readFileSync(path.join(r, store.manifestName(name)), 'utf8')), rec = { sha256: 'ab'.repeat(32), size: 3 };
  const outside = path.join(path.dirname(r), 'secret-' + path.basename(r)); fs.writeFileSync(outside, 'abc');
  const bad = [['media/../../' + path.basename(outside)], ['media/..'], [outside], ['C:\\Windows\\win.ini'], ['/etc/passwd'], ['other/x'], ['media/a/b'], ['media/con'], ['media/NUL.txt'], ['media/x.'], ['media/.hidden'], ['media/x.part'], ['media/'], ['bibles']];
  for (const [k] of bad) {
    const c = store.checkManifest({ ...m, files: { [k]: rec } }, name);
    assert.ok(c.invalid, 'refused: ' + k);
    fs.writeFileSync(path.join(r, store.manifestName(name)), JSON.stringify({ ...m, files: { [k]: rec } }));
    const v = await store.verifyBackup(r, name);
    assert.deepEqual([v.manifest, v.health, v.missing, v.damaged], ['invalid', 'unverified', [], []], 'and not followed: ' + k);
  }
  for (const bad2 of [{ ...m, version: 2 }, { ...m, files: [] }, { ...m, library: { ...m.library, sha256: 'x' } }, { ...m, missing: ['../x'] }, { ...m, files: { 'media/a': { sha256: 'ab'.repeat(32), size: -1 } } }, 'not an object'])
    assert.ok(store.checkManifest(bad2, name).invalid, JSON.stringify(bad2).slice(0, 80));
  fs.writeFileSync(path.join(r, store.manifestName(name)), '{cut short');
  assert.equal((await store.verifyBackup(r, name)).manifest, 'invalid');
  assert.equal(store.keyPath(r, 'media/../x'), null); assert.equal(store.keyPath(r, 'media/ok'), path.join(path.resolve(r), 'media', 'ok'));
  // checksums.json with bad entries: those are dropped, the rest kept
  fs.writeFileSync(path.join(r, 'checksums.json'), JSON.stringify({ format: 1, files: { 'media/../../x': rec, 'media/fine': rec, 'media/odd': { sha256: 'zz', size: 1 } }, damaged: { '/abs': 1 } }));
  const s2 = await store.readSums(r); assert.deepEqual(Object.keys(s2.files), ['media/fine']); assert.deepEqual(s2.damaged, {});
});

test('transactions: a staged library goes into place only on commit; a stop at any step leaves a finished backup', async () => {
  const r = tmp(), name = 'library-2026-12-04.json', s = await store.readSums(r), file = path.join(r, name);
  // the last finished backup
  await store.writeStaged(r, name, 'aaaaaa', lib(5)); let b = await store.buildManifest(r, name, {}, s, '', store.stagedName(name, 'aaaaaa'));
  await store.commitStaged(r, name, 'aaaaaa', b.manifest);
  assert.equal((await store.verifyBackup(r, name)).health, 'healthy');
  assert.deepEqual(fs.readdirSync(r).filter(f => f.includes('.txn-')), []);
  const good = fs.readFileSync(file);
  // a new backup staged but never committed: the finished one is untouched
  await store.writeStaged(r, name, 'bbbbbb', lib(7));
  assert.ok(good.equals(fs.readFileSync(file))); assert.equal((await store.verifyBackup(r, name)).health, 'healthy');
  // a stop after the manifest's .next and the checksum's .next, before the library moved: still the old one, healthy
  b = await store.buildManifest(r, name, {}, s, '', store.stagedName(name, 'bbbbbb'));
  await store.writeVerified(path.join(r, store.manifestName(name)) + '.next', JSON.stringify(b.manifest));
  fs.copyFileSync(path.join(r, store.stagedName(name, 'bbbbbb')) + '.sha256', file + '.sha256.next');
  assert.equal(await store.checkFile(file), 'ok'); assert.equal((await store.verifyBackup(r, name)).health, 'healthy');
  // a stop after the library moved, before the checksum and manifest: the new library, checked and committed by its .next files
  fs.copyFileSync(path.join(r, store.stagedName(name, 'bbbbbb')), file);
  assert.equal(await store.checkFile(file), 'ok');
  const v = await store.verifyBackup(r, name); assert.deepEqual([v.health, v.committed], ['healthy', true], 'the .next manifest matched and was put in place');
  assert.ok(!fs.existsSync(path.join(r, store.manifestName(name)) + '.next'));
  // staged files of backups that will never commit are cleaned; a live one younger than the limit is kept
  await store.writeStaged(r, name, 'cccccc', lib(1));
  assert.equal(await store.cleanStaged(r, new Set(['cccccc'])), 2, 'bbbbbb (not live): library and checksum');
  assert.ok(fs.existsSync(path.join(r, store.stagedName(name, 'cccccc'))));
  assert.equal(await store.cleanStaged(r, new Set(), 30 * 60e3), 2, 'cccccc after a restart');
});

test('the full check: damaged, missing and unrecorded files, and every library', async () => {
  const r = tmp(), s = await store.readSums(r), name = 'library-2026-12-05.json';
  for (const n of ['a', 'b', 'c']) await store.putFile(r, 'media', n, Buffer.from('file ' + n), s);
  await store.writeLibrary(r, name, lib(1)); await store.publishManifest(r, name, { media: ['a', 'b', 'c'] }, s);
  fs.writeFileSync(path.join(r, 'media', 'a'), 'FILE a'); fs.unlinkSync(path.join(r, 'media', 'b')); fs.writeFileSync(path.join(r, 'media', 'extra'), 'x');
  const out = await store.scanAll(r, s);
  assert.deepEqual([out.files, out.damaged, out.missing, out.unrecorded], [2, ['media/a'], ['media/b'], ['media/extra']]);
  assert.deepEqual(out.libraries.map(l => [l.name, l.library, l.health]), [[name, 'ok', 'damaged']]);
  assert.ok(s.damaged['media/a']);
});

test('1.36: a file changed in the library under the same name is "replaced", not "repaired"; older manifests call it updated, not damaged', async () => {
  const r = tmp(), s = await store.readSums(r), v1 = Buffer.from('picture version one'), v2 = Buffer.from('picture version two, edited');
  assert.equal((await store.putFile(r, 'media', 'p1', v1, s)).written, true);
  await store.writeLibrary(r, 'library-2026-12-01.json', lib(3));
  await store.publishManifest(r, 'library-2026-12-01.json', { media: ['p1'] }, s);
  // the picture is edited in the library and the next backup sends it again
  const w = await store.putFile(r, 'media', 'p1', v2, s);
  assert.deepEqual([w.written, w.replaced, w.repaired], [true, true, false]);
  // the older backup's manifest lists version one: with the folder's records it is "replaced", not damage
  const old = await store.verifyBackup(r, 'library-2026-12-01.json', { sums: s });
  assert.deepEqual([old.health, old.damaged, old.replaced], ['healthy', [], ['media/p1']]);
  // without the records (a caller from 1.35.x) it is still reported as not matching
  assert.deepEqual((await store.verifyBackup(r, 'library-2026-12-01.json')).damaged, ['media/p1']);
  // real damage stays damage, even with the records
  fs.writeFileSync(path.join(r, 'media', 'p1'), Buffer.alloc(v2.length, 7));
  const bad = await store.verifyBackup(r, 'library-2026-12-01.json', { sums: s });
  assert.deepEqual([bad.health, bad.damaged, bad.replaced], ['damaged', ['media/p1'], []]);
  // and is repaired (not "replaced") by the next put
  assert.deepEqual([(await store.putFile(r, 'media', 'p1', v2, s)).repaired, s.files['media/p1'].sha256], [true, store.sha256(v2)]);
});

test('1.36: links and junctions in a backup folder are never followed, written through or read', async () => {
  const r = tmp(), outside = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-outside-')), s = await store.readSums(r);
  fs.writeFileSync(path.join(outside, 'secret'), 'not part of the backup');
  // a junction (no administrator rights needed on Windows) in place of media/
  fs.rmSync(path.join(r, 'media'), { recursive: true }); fs.symlinkSync(outside, path.join(r, 'media'), 'junction');
  await assert.rejects(store.putFile(r, 'media', 'p1', Buffer.from('x'), s), e => e.code === 'ELINK' && /link/.test(e.message));
  await assert.rejects(store.goodNames(r, 'media', s), e => e.code === 'ELINK');
  await assert.rejects(store.scanAll(r, s), e => e.code === 'ELINK');
  assert.ok(!fs.existsSync(path.join(outside, 'p1')), 'nothing was written through the junction');
  // a real media/ folder with a junction named like a file in it: refused, and never replaced or deleted
  fs.rmSync(path.join(r, 'media')); fs.mkdirSync(path.join(r, 'media'));
  fs.symlinkSync(outside, path.join(r, 'media', 'p2'), 'junction');
  await assert.rejects(store.putFile(r, 'media', 'p2', Buffer.from('y'), s), e => e.code === 'ELINK');
  assert.equal(fs.readFileSync(path.join(outside, 'secret'), 'utf8'), 'not part of the backup');
  assert.equal(await store.fileStat(path.join(r, 'media', 'p2')), null);
  const scan = await store.scanAll(r, s);
  assert.deepEqual(scan.links, ['media/p2']);
  // a file symbolic link (needs Developer Mode or administrator rights on Windows: skipped where it can't be made)
  let fileLink = true; try { fs.symlinkSync(path.join(outside, 'secret'), path.join(r, 'media', 'p3'), 'file'); } catch { fileLink = false; }
  if (fileLink) {
    s.files['media/p3'] = { sha256: store.sha256(Buffer.from('not part of the backup')), size: 22, mtime: null, verified: 0 };
    assert.deepEqual(await store.goodNames(r, 'media', s), [], 'a link is never "already there"');
    assert.equal((await store.verifySome(r, s)).checked, 0, 'nothing outside is hashed');
    await assert.rejects(store.putFile(r, 'media', 'p3', Buffer.from('z'), s), e => e.code === 'ELINK');
    assert.equal(fs.readFileSync(path.join(outside, 'secret'), 'utf8'), 'not part of the backup');
  }
});

test('1.36: the last full check is kept in checksums.json and read back', async () => {
  const r = tmp(), s = await store.readSums(r);
  await store.putFile(r, 'media', 'p1', Buffer.from('one'), s);
  const scan = await store.scanAll(r, s); await store.saveSums(r, s);
  assert.equal(scan.files, 1);
  const back = await store.readSums(r);
  assert.equal(back.lastFullCheck.ok, true); assert.equal(back.lastFullCheck.files, 1); assert.ok(Date.now() - back.lastFullCheck.at < 60e3);
});

test('1.39.2: a backup without some presentations is incomplete, by its manifest, and its problem list is checked', async () => {
  const r = tmp(), name = 'library-2026-12-02.json', s = await store.readSums(r); await store.writeLibrary(r, name, lib(2));
  await store.publishManifest(r, name, { problems: ['“Welcome” (missing)'] }, s);
  let v = await store.verifyBackup(r, name); assert.deepEqual([v.health, v.problems, v.library, v.missing], ['incomplete', ['“Welcome” (missing)'], 'ok', []]);
  await store.publishManifest(r, name, {}, s); v = await store.verifyBackup(r, name); assert.deepEqual([v.health, v.problems], ['healthy', []]);
  const m = await store.readManifest(r, name); for (const problems of ['x', [1], ['y'.repeat(400)]]) assert.ok(store.checkManifest({ ...m, problems }, name).invalid);
});
