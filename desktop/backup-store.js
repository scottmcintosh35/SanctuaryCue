// The backup folder's files, without Electron (tested in tests/unit/backup-store.test.mjs).
//
// A backup folder holds:
//   library-<day>.json              the library (also library-<day>-kept-<time>.json, before-restore-<time>.json)
//   library-<day>.json.sha256       its SHA-256 ("<hex>  <name>"), since 1.35
//   library-<day>.manifest.json     since 1.35.2: published last, once the library and every file it needs are written
//                                   and checked: the library's hash and each media / Bible file's hash and size
//   media/<id>, bibles/<id>.json    pictures, videos, audio and imported Bibles, copied once each
//   checksums.json                  since 1.35.2: hash and size of each file in media/ and bibles/
// Older folders (no manifest, no checksums.json, even no .sha256) are still read: their checks say 'none'.
//
// Every write goes to a uniquely named .part file, is read back and compared, then renamed into place, so an
// interrupted write never replaces a good file; leftover .part files are removed by the next backup. A library's
// checksum is written as .sha256.next before the library is renamed and moved into place after, so a stop between
// the two is repaired on the next read instead of making a good backup look damaged. One operation at a time.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
async function sha256File(file) {
  const h = crypto.createHash('sha256');
  await new Promise((res, rej) => fs.createReadStream(file).on('data', d => h.update(d)).on('end', res).on('error', rej));
  return h.digest('hex');
}
const exists = async f => { try { await fs.promises.access(f); return true; } catch { return false; } };

// Errors in words a volunteer can act on; the original code stays on .code.
function plainError(err) {
  const c = err && err.code, msg = {
    ENOSPC: 'the backup drive is full', EDQUOT: 'the backup drive is full',
    EACCES: 'no permission to write to the backup folder', EPERM: 'no permission to write to the backup folder (or a file there is in use)',
    EROFS: 'the backup drive is read-only', ENOENT: 'the backup folder is not there (is the USB stick plugged in?)',
    EIO: 'the backup drive could not be read or written (check the drive)', EBUSY: 'a backup file is in use by another program',
  }[c];
  if (!msg) return err;
  const e = new Error(msg); e.code = c; return e;
}

// One backup operation at a time (two backups at once could otherwise interleave their files).
let chain = Promise.resolve();
function serial(fn) { const run = chain.then(fn, fn); chain = run.then(() => {}, () => {}); return run; }

let partN = 0;
// Write to a unique .part, read back, compare, rename. Returns the SHA-256.
async function writeVerified(file, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data), want = sha256(buf);
  const tmp = `${file}.${process.pid}-${Date.now().toString(36)}-${++partN}.part`;
  try {
    await fs.promises.writeFile(tmp, buf);
    if (sha256(await fs.promises.readFile(tmp)) !== want) throw new Error('the backup could not be written correctly (read back different): check the drive');
    await fs.promises.rename(tmp, file);
    return want;
  } catch (err) { try { await fs.promises.unlink(tmp); } catch {} throw plainError(err); }
}

// Free space check before writing `bytes` (skipped where the platform can't say). `freeOf` is for tests.
async function ensureSpace(dir, bytes, freeOf = d => fs.promises.statfs(d).then(s => s.bavail * s.bsize)) {
  let free = null; try { free = await freeOf(dir); } catch { return; }
  const need = bytes * 2 + 50 * 1024 * 1024;
  if (free !== null && free < need) { const e = new Error(`the backup drive is full (${Math.round(free / 1048576)} MB free, about ${Math.round(need / 1048576)} MB needed)`); e.code = 'ENOSPC'; throw e; }
}

// Leftovers of interrupted writes, older than `ageMs`, in the folder and its media/bibles.
async function cleanParts(root, ageMs = 10 * 60e3) {
  let n = 0;
  for (const dir of [root, path.join(root, 'media'), path.join(root, 'bibles')]) {
    let names = []; try { names = await fs.promises.readdir(dir); } catch { continue; }
    for (const f of names) if (f.endsWith('.part')) {
      try { const st = await fs.promises.stat(path.join(dir, f)); if (ageMs <= 0 || Date.now() - st.mtimeMs >= ageMs) { await fs.promises.unlink(path.join(dir, f)); n++; } } catch {}
    }
  }
  return n;
}

// A library file and its checksum: checksum first (as .next), then the library, then the checksum into place.
async function writeLibrary(root, name, text) {
  const file = path.join(root, name), buf = Buffer.from(String(text)), hash = sha256(buf);
  await ensureSpace(root, buf.length);
  await writeVerified(file + '.sha256.next', `${hash}  ${name}\n`);
  await writeVerified(file, buf);
  try { await fs.promises.rename(file + '.sha256.next', file + '.sha256'); } catch (err) { throw plainError(err); }
  return { hash, size: buf.length };
}
// 'ok' | 'damaged' | 'none' (no checksum, a backup from before 1.35). A checksum left as .next by an interrupted
// write is used if it matches, and put in place.
async function checkFile(file, data) {
  const buf = data !== undefined ? data : await fs.promises.readFile(file), have = sha256(buf);
  const read = async f => { try { return (await fs.promises.readFile(f, 'utf8')).trim().split(/\s+/)[0]; } catch { return null; } };
  const cur = await read(file + '.sha256'), next = await read(file + '.sha256.next');
  if (cur === have) return 'ok';
  if (next === have) { try { await fs.promises.rename(file + '.sha256.next', file + '.sha256'); } catch {} return 'ok'; }
  return cur === null && next === null ? 'none' : 'damaged';
}

// checksums.json: {format: 1, files: {"media/<name>": {sha256, size}}}
const SUMS = 'checksums.json';
async function readSums(root) {
  try { const j = JSON.parse(await fs.promises.readFile(path.join(root, SUMS), 'utf8')); if (j && j.format === 1 && j.files && typeof j.files === 'object') return j; } catch {}
  return { format: 1, files: {} };
}
const saveSums = (root, sums) => writeVerified(path.join(root, SUMS), JSON.stringify(sums));

// A media or Bible file: written verified unless the same file is already there. A file whose size doesn't match
// its recorded checksum is written again. Returns {written, sha256, size}.
async function putFile(root, sub, name, bytes, sums) {
  const f = path.join(root, sub, name), key = `${sub}/${name}`, rec = sums.files[key];
  let st = null; try { st = await fs.promises.stat(f); } catch {}
  if (st && st.size === bytes.length && (!rec || rec.size === st.size)) {
    if (!rec) sums.files[key] = { sha256: sha256(bytes), size: st.size };
    return { written: false, ...sums.files[key] };
  }
  await ensureSpace(path.dirname(f), bytes.length);
  const hash = await writeVerified(f, bytes);
  sums.files[key] = { sha256: hash, size: bytes.length };
  return { written: true, ...sums.files[key] };
}
// Names in media/ or bibles/ that are present and the right size (what doesn't need copying again).
async function goodNames(root, sub, sums) {
  let names = []; try { names = await fs.promises.readdir(path.join(root, sub)); } catch { return []; }
  const out = [];
  for (const n of names) {
    if (n.startsWith('.') || n.endsWith('.part')) continue;
    const rec = sums.files[`${sub}/${n}`];
    if (rec) { try { if ((await fs.promises.stat(path.join(root, sub, n))).size !== rec.size) continue; } catch { continue; } }
    out.push(n);
  }
  return out;
}

const manifestName = name => name.replace(/\.json$/, '.manifest.json');
// Publish the manifest for library `name` once everything it needs is there: files missing from the folder are
// listed in it (and returned). The manifest is written last and atomically, so its presence means "complete".
async function publishManifest(root, name, need, sums, appVersion = '') {
  const file = path.join(root, name), buf = await fs.promises.readFile(file);
  const files = {}, missing = [];
  for (const [sub, list] of [['media', need.media || []], ['bibles', need.bibles || []]]) for (const n of list) {
    const key = `${sub}/${n}`, f = path.join(root, sub, n);
    let st = null; try { st = await fs.promises.stat(f); } catch {}
    if (!st || !st.size) { missing.push(key); continue; }
    let rec = sums.files[key];
    if (!rec || rec.size !== st.size) { rec = sums.files[key] = { sha256: await sha256File(f), size: st.size }; }
    files[key] = rec;
  }
  await saveSums(root, sums);
  const m = { format: 'sanctuarycue-backup-manifest', version: 1, created: new Date().toISOString(), app: appVersion,
    library: { name, sha256: sha256(buf), size: buf.length }, files, missing };
  await writeVerified(path.join(root, manifestName(name)), JSON.stringify(m));
  return { missing };
}
async function readManifest(root, name) {
  try { const m = JSON.parse(await fs.promises.readFile(path.join(root, manifestName(name)), 'utf8')); return m && m.format === 'sanctuarycue-backup-manifest' && m.library ? m : null; } catch { return null; }
}
// Before a restore: is the backup whole? With a manifest: the library and every file it lists are checked
// against their hashes. Without (older backups): the library's .sha256 if there is one; files aren't checked here.
// Returns {manifest, complete, library: 'ok'|'damaged'|'none', missing: [...], damaged: [...]}.
async function verifyBackup(root, name, { hashFiles = true } = {}) {
  const file = path.join(root, name), buf = await fs.promises.readFile(file), m = await readManifest(root, name);
  if (!m) return { manifest: false, complete: false, library: await checkFile(file, buf), missing: [], damaged: [] };
  const library = sha256(buf) === m.library.sha256 ? 'ok' : await checkFile(file, buf);
  const missing = [...(m.missing || [])], damaged = [];
  for (const [key, rec] of Object.entries(m.files || {})) {
    const f = path.join(root, ...key.split('/'));
    let st = null; try { st = await fs.promises.stat(f); } catch {}
    if (!st) { missing.push(key); continue; }
    if (st.size !== rec.size || (hashFiles && await sha256File(f) !== rec.sha256)) damaged.push(key);
  }
  // a library newer than its manifest: written, but its files weren't finished (the manifest is the old one's)
  const complete = sha256(buf) === m.library.sha256;
  return { manifest: true, complete, library: complete ? 'ok' : library, missing, damaged };
}
// Older generations of a library file go together: the library, its checksum(s) and its manifest.
async function removeGeneration(root, name) {
  for (const f of [name, name + '.sha256', name + '.sha256.next', manifestName(name)]) { try { await fs.promises.unlink(path.join(root, f)); } catch {} }
}
async function renameGeneration(root, from, to) {
  await fs.promises.rename(path.join(root, from), path.join(root, to));
  for (const [a, b] of [[from + '.sha256', to + '.sha256'], [from + '.sha256.next', to + '.sha256.next'], [manifestName(from), manifestName(to)]]) {
    try { await fs.promises.rename(path.join(root, a), path.join(root, b)); } catch {}
  }
}

module.exports = { sha256, sha256File, plainError, serial, writeVerified, ensureSpace, cleanParts, writeLibrary, checkFile,
  readSums, saveSums, putFile, goodNames, manifestName, publishManifest, readManifest, verifyBackup, removeGeneration, renameGeneration, exists };
