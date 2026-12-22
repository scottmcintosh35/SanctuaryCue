// The backup folder's files, without Electron (tested in tests/unit/backup-store.test.mjs).
//
// A backup folder holds:
//   library-<day>.json              the library (also library-<day>-kept-<time>.json, before-restore-<time>.json)
//   library-<day>.json.sha256       its SHA-256 ("<hex>  <name>"), since 1.35
//   library-<day>.manifest.json     since 1.35.2: published last, once the library and every file it needs are written
//                                   and checked: the library's hash and each media / Bible file's hash and size
//   media/<id>, bibles/<id>.json    pictures, videos, audio and imported Bibles, copied once each
//   checksums.json                  since 1.35.2: hash and size of each file in media/ and bibles/ (1.35.3: also its
//                                   time and when it was last checked, and which files were found damaged)
//   library-<day>.json.txn-<id>     since 1.35.3: a backup in progress (its library, staged); moved into place only when
//                                   the backup commits, so an interrupted backup leaves the last finished one as it was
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
// Links (1.36): a symbolic link, or on Windows a junction (Node reports both as links), is never followed, written
// through or deleted inside a backup folder: media/ and bibles/ must be real folders, and their files real files.
// Other reparse points (OneDrive files kept online, deduplicated files) are ordinary files to Node and work as before.
// The backup folder itself is the one the person chose, wherever it really is.
const linkErr = what => { const e = new Error(`${what} in the backup folder is a link to somewhere else, which SanctuaryCue doesn't follow: remove the link, or choose another backup folder`); e.code = 'ELINK'; return e; };
async function lstatOf(f) { try { return await fs.promises.lstat(f); } catch { return null; } }
async function realDir(root, sub) { const st = await lstatOf(path.join(root, sub)); if (st && st.isSymbolicLink()) throw linkErr(`The ${sub} folder`); return st; }
// a real file (not a link, not a folder), or null
async function fileStat(f) { const st = await lstatOf(f); return st && st.isFile() ? st : null; }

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
async function writeLibrary(root, name, text, label = name) {
  const file = path.join(root, name), buf = Buffer.from(String(text)), hash = sha256(buf);
  await ensureSpace(root, buf.length);
  await writeVerified(file + '.sha256.next', `${hash}  ${label}\n`);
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

// Names and paths that may appear in a backup folder's checksums.json and manifests (1.35.3). Anything else is refused:
// absolute paths, '..', separators, other folders, Windows device names, names ending in a dot or space, .part files.
const NAME_RE = /^[\w.\- ]{1,120}$/;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
const validName = n => typeof n === 'string' && NAME_RE.test(n) && !n.startsWith('.') && !n.endsWith('.part') && !/[. ]$/.test(n) && !RESERVED.test(n);
const SUBS = ['media', 'bibles'];
const validKey = k => { if (typeof k !== 'string') return false; const i = k.indexOf('/'); return i > 0 && SUBS.includes(k.slice(0, i)) && validName(k.slice(i + 1)); };
const HEX = /^[0-9a-f]{64}$/;
const validRec = r => !!r && typeof r === 'object' && HEX.test(r.sha256) && Number.isSafeInteger(r.size) && r.size >= 0;
// The file for a checked key, and never outside root/<sub>/ (checked again after resolving, in case).
function keyPath(root, key) {
  if (!validKey(key)) return null;
  const [sub, name] = [key.slice(0, key.indexOf('/')), key.slice(key.indexOf('/') + 1)], dir = path.resolve(root, sub), f = path.resolve(dir, name);
  return path.dirname(f) === dir ? f : null;
}

// checksums.json: {format: 1, files: {"media/<name>": {sha256, size, mtime, verified}}, damaged: {"media/<name>": time}}
//   mtime     the file's modification time when it was written or last hashed (1.35.3): a file whose size or time
//             changed since is hashed again (or copied again) instead of being trusted
//   verified  when its contents were last hashed and found right (0: not since 1.35.2)
//   damaged   files whose contents were found not to match: copied again from the library at the next backup
const SUMS = 'checksums.json';
async function readSums(root) {
  const out = { format: 1, files: {}, damaged: {} };
  try {
    const j = JSON.parse(await fs.promises.readFile(path.join(root, SUMS), 'utf8'));
    if (j && j.format === 1 && j.files && typeof j.files === 'object' && !Array.isArray(j.files)) {
      for (const [k, r] of Object.entries(j.files)) if (validKey(k) && validRec(r))
        out.files[k] = { sha256: r.sha256, size: r.size, mtime: Number.isFinite(r.mtime) ? r.mtime : null, verified: Number.isFinite(r.verified) ? r.verified : 0 };
      if (j.damaged && typeof j.damaged === 'object') for (const [k, t] of Object.entries(j.damaged)) if (validKey(k)) out.damaged[k] = +t || Date.now();
      const L = j.lastFullCheck; if (L && Number.isFinite(L.at)) out.lastFullCheck = { at: L.at, ok: L.ok === true, files: +L.files || 0, damaged: +L.damaged || 0, missing: +L.missing || 0 };
    }
  } catch {}
  return out;
}
const saveSums = (root, sums) => writeVerified(path.join(root, SUMS), JSON.stringify(sums));
// FAT and exFAT USB sticks keep modification times to 2 seconds
const sameTime = (a, b) => a !== null && b !== null && Math.abs(a - b) <= 2000;
const fingerprintOk = (rec, st) => !!rec && !!st && st.size === rec.size && sameTime(rec.mtime, Math.round(st.mtimeMs));
const record = (sums, key, hash, st, verified) => { sums.files[key] = { sha256: hash, size: st.size, mtime: Math.round(st.mtimeMs), verified }; delete sums.damaged[key]; return sums.files[key]; };

// A media or Bible file the console sent. Already there with the same contents (hashed, not just the same size):
// not written again. There but different (damaged, or cut short): written again, and counted as repaired.
// One that was there exactly as recorded but differs from what the library has now is a newer version: replaced.
// Returns {written, repaired, replaced, sha256, size}.
async function putFile(root, sub, name, bytes, sums) {
  if (!SUBS.includes(sub) || !validName(name)) throw new Error('bad file name');
  const f = path.join(root, sub, name), key = `${sub}/${name}`, want = sha256(bytes);
  await realDir(root, sub);
  const ls = await lstatOf(f); if (ls && !ls.isFile()) throw linkErr(key);
  const st = ls, rec = sums.files[key]; let have = null; const hash = async () => (have = have || await sha256File(f));
  if (st && st.size === bytes.length && await hash() === want) return { written: false, repaired: false, replaced: false, ...record(sums, key, want, st, Date.now()) };
  // there and still exactly as recorded: the library has a newer version (a picture edited, an audio file replaced), not damage
  const replaced = !!st && !!rec && !sums.damaged[key] && st.size === rec.size && await hash() === rec.sha256;
  const repaired = !!st && !replaced;
  await ensureSpace(path.dirname(f), bytes.length);
  await writeVerified(f, bytes);
  const st2 = await fs.promises.stat(f);
  return { written: true, repaired, replaced, ...record(sums, key, want, st2, Date.now()) };
}
// Names in media/ or bibles/ that don't need copying again: recorded, unchanged since (size and time) and not known to
// be damaged. Files recorded by 1.35.2 (no time) take their time now and are hashed first by the rolling check.
// Files with no record (older folders) are copied again once: putFile compares them and keeps the ones that match.
// `check` (from verifySome) has already moved damaged files out of this list.
async function goodNames(root, sub, sums) {
  await realDir(root, sub);
  let names = []; try { names = await fs.promises.readdir(path.join(root, sub)); } catch { return []; }
  const out = [];
  for (const n of names) {
    if (!validName(n)) continue;
    const key = `${sub}/${n}`, rec = sums.files[key];
    if (!rec || sums.damaged[key]) continue;
    const st = await fileStat(path.join(root, sub, n)); if (!st) continue;
    if (rec.mtime === null && st.size === rec.size) { rec.mtime = Math.round(st.mtimeMs); rec.verified = 0; }
    if (!fingerprintOk(rec, st)) continue;
    out.push(n);
  }
  return out;
}
// The rolling check, during each backup: hash up to `budget` bytes of recorded files, those never checked first, then
// those checked longest ago. Damaged files are marked (and copied again by this backup). Returns {checked, bytes, damaged}.
async function verifySome(root, sums, budget = 256 * 1024 * 1024) {
  const order = Object.entries(sums.files).filter(([k]) => !sums.damaged[k]).sort((a, b) => (a[1].verified || 0) - (b[1].verified || 0));
  let bytes = 0, checked = 0; const damaged = [];
  for (const [key, rec] of order) {
    if (bytes >= budget) break;
    const f = keyPath(root, key); if (!f) continue;
    const st = await fileStat(f); if (!st) continue;   // gone (or a link): the backup copies it again
    bytes += st.size; checked++;
    if (st.size === rec.size && await sha256File(f) === rec.sha256) { rec.verified = Date.now(); rec.mtime = Math.round(st.mtimeMs); }
    else { sums.damaged[key] = Date.now(); damaged.push(key); }
  }
  return { checked, bytes, damaged };
}
// The full check (Backups → Check the whole backup…): every recorded file hashed, every file in media/ and bibles/
// without a record listed, every library checked against its checksum and manifest.
async function scanAll(root, sums) {
  const t0 = Date.now(), damaged = [], missing = [], unrecorded = [], links = []; let bytes = 0, files = 0;
  for (const sub of SUBS) await realDir(root, sub);
  for (const [key, rec] of Object.entries(sums.files)) {
    const f = keyPath(root, key); if (!f) continue;
    const st = await fileStat(f); if (!st) { missing.push(key); continue; }
    files++; bytes += st.size;
    if (st.size === rec.size && await sha256File(f) === rec.sha256) { rec.verified = Date.now(); rec.mtime = Math.round(st.mtimeMs); delete sums.damaged[key]; }
    else { sums.damaged[key] = Date.now(); damaged.push(key); }
  }
  for (const sub of SUBS) { let names = []; try { names = await fs.promises.readdir(path.join(root, sub)); } catch {}
    for (const n of names) { const st = await lstatOf(path.join(root, sub, n)); if (st && st.isSymbolicLink()) links.push(`${sub}/${n}`);
      else if (validName(n) && !sums.files[`${sub}/${n}`]) unrecorded.push(`${sub}/${n}`); } }
  const libraries = [];
  for (const f of await fs.promises.readdir(root)) if (/^(library-.*|before-restore-.*)\.json$/.test(f) && !/\.manifest\.json$/.test(f)) {
    if (!await fileStat(path.join(root, f))) { links.push(f); continue; }
    const v = await verifyBackup(root, f, { hashFiles: false, knownDamaged: new Set(damaged), sums }); libraries.push({ name: f, library: v.library, health: v.health, replaced: v.replaced.length });
  }
  // the last full check, for Diagnostics and the Backups window (kept in checksums.json)
  sums.lastFullCheck = { at: Date.now(), ok: !damaged.length && !missing.length && libraries.every(l => l.library !== 'damaged'), files, damaged: damaged.length, missing: missing.length };
  return { files, bytes, damaged, missing, unrecorded, links, libraries, ms: Date.now() - t0 };
}

const manifestName = name => name.replace(/\.json$/, '.manifest.json');
// A manifest as read from a folder (one this SanctuaryCue made, or one picked with Another backup file…): its shape and
// every path in it checked. Returns {m} or {invalid: reason}.
function checkManifest(m, name) {
  if (!m || typeof m !== 'object' || m.format !== 'sanctuarycue-backup-manifest') return { invalid: 'not a SanctuaryCue backup manifest' };
  if (m.version !== 1) return { invalid: `made by a newer SanctuaryCue (manifest version ${m.version})` };
  const L = m.library;
  // (a kept generation is renamed, so its manifest names the library as it was first written)
  if (!L || typeof L !== 'object' || !validName(L.name) || !/\.json$/.test(L.name) || !HEX.test(L.sha256) || !Number.isSafeInteger(L.size)) return { invalid: 'its library entry is wrong' };
  if (!m.files || typeof m.files !== 'object' || Array.isArray(m.files)) return { invalid: 'its file list is wrong' };
  const keys = Object.keys(m.files);
  if (keys.length > 200000) return { invalid: 'it lists too many files' };
  for (const k of keys) { if (!validKey(k)) return { invalid: `it names a file outside the backup folder (${String(k).slice(0, 60)})` }; if (!validRec(m.files[k])) return { invalid: `its entry for ${k} is wrong` }; }
  for (const list of ['missing', 'damaged']) if (m[list] !== undefined) {
    if (!Array.isArray(m[list]) || m[list].length > 200000) return { invalid: `its ${list} list is wrong` };
    for (const k of m[list]) if (!validKey(k)) return { invalid: `it names a file outside the backup folder (${String(k).slice(0, 60)})` };
  }
  // what the console could not put in it (1.39.2: designed presentations that couldn't be read), in words
  if (m.problems !== undefined && (!Array.isArray(m.problems) || m.problems.length > 1000 || !m.problems.every(x => typeof x === 'string' && x.length <= 300))) return { invalid: 'its problem list is wrong' };
  return { m };
}
// Publish the manifest for library `name` (as `file`, when it is still a staged copy) once everything it needs is there.
// A needed file is listed with the hash recorded when it was written or last checked, never with the hash of whatever
// is on the disk now: one that no longer matches is listed as damaged, and one not there as missing.
// Returns {manifest, missing, damaged}; with `write: false` only builds it.
async function buildManifest(root, name, need, sums, appVersion = '', libFile = name) {
  const buf = await fs.promises.readFile(path.join(root, libFile));
  const files = {}, missing = [], damaged = [];
  for (const [sub, list] of [['media', need.media || []], ['bibles', need.bibles || []]]) for (const n of list) {
    if (!validName(n)) continue;
    const key = `${sub}/${n}`, f = path.join(root, sub, n);
    const st = await fileStat(f);
    if (!st || !st.size) { missing.push(key); continue; }
    let rec = sums.files[key];
    if (sums.damaged[key]) { damaged.push(key); if (rec) files[key] = { sha256: rec.sha256, size: rec.size }; continue; }
    if (!rec) rec = record(sums, key, await sha256File(f), st, Date.now());   // there, but not written by a backup that recorded it
    else if (!fingerprintOk(rec, st)) {
      if (st.size === rec.size && await sha256File(f) === rec.sha256) { rec.mtime = Math.round(st.mtimeMs); rec.verified = Date.now(); }
      else { sums.damaged[key] = Date.now(); damaged.push(key); files[key] = { sha256: rec.sha256, size: rec.size }; continue; }
    }
    files[key] = { sha256: rec.sha256, size: rec.size };
  }
  const manifest = { format: 'sanctuarycue-backup-manifest', version: 1, created: new Date().toISOString(), app: appVersion,
    library: { name, sha256: sha256(buf), size: buf.length }, files, missing, damaged,
    ...((need.problems || []).length ? { problems: need.problems.slice(0, 1000).map(x => String(x).slice(0, 300)) } : {}) };
  return { manifest, missing, damaged };
}
async function publishManifest(root, name, need, sums, appVersion = '') {
  const r = await buildManifest(root, name, need, sums, appVersion);
  await saveSums(root, sums);
  await writeVerified(path.join(root, manifestName(name)), JSON.stringify(r.manifest));
  return r;
}
// The manifest for `name`: {m} (checked), {invalid: reason}, or null (none: a backup from before 1.35.2, or one never
// finished). A manifest left as .next by an interrupted commit is used if it matches the library, and put in place.
async function readManifestFull(root, name, libHash) {
  const file = path.join(root, manifestName(name)), parse = async f => { try { return JSON.parse(await fs.promises.readFile(f, 'utf8')); } catch (e) { return e.code === 'ENOENT' ? undefined : null; } };
  const next = await parse(file + '.next');
  if (next && libHash) { const c = checkManifest(next, name); if (c.m && c.m.library.sha256 === libHash) { try { await fs.promises.rename(file + '.next', file); } catch {} return c; } }
  const cur = await parse(file);
  if (cur === undefined) return null;
  if (cur === null) return { invalid: 'it cannot be read' };
  return checkManifest(cur, name);
}
async function readManifest(root, name) { const r = await readManifestFull(root, name); return r && r.m ? r.m : null; }
// Before a restore, or for the list: how healthy is this backup?
//   library   'ok' | 'damaged' | 'none' (no checksum: before 1.35)          (the library file itself)
//   manifest  true | false (none) | 'invalid'; committed: the manifest is this library's (it finished)
//   media, bibles: {listed, missing: [...], damaged: [...]}                 (the files it needs)
//   health    'healthy'      committed, library ok, every file there and matching
//             'incomplete'   committed, but files missing (they couldn't be found to back up, or have gone since), or
//                            presentations the console couldn't read (`problems`, 1.39.2)
//             'damaged'      the library, or files it needs, don't match their checksums
//             'interrupted'  the library is newer than its manifest: the backup stopped before finishing
//             'unverified'   no manifest (before 1.35.2) or an invalid one: only the library's checksum is known
//   replaced  (1.36, given the folder's `sums`) files replaced by a newer version since: not damage, not counted as bad
// `complete`, `missing` and `damaged` (both kinds together) are kept for callers from 1.35.2.
async function verifyBackup(root, name, { hashFiles = true, knownDamaged = null, sums = null } = {}) {
  for (const sub of SUBS) await realDir(root, sub);
  const file = path.join(root, name); if (!await fileStat(file)) throw linkErr(name);
  const buf = await fs.promises.readFile(file), have = sha256(buf), r = await readManifestFull(root, name, have);
  const parts = { media: { listed: 0, missing: [], damaged: [], replaced: [] }, bibles: { listed: 0, missing: [], damaged: [], replaced: [] } };
  const out = (o) => { const missing = [...parts.media.missing, ...parts.bibles.missing], damaged = [...parts.media.damaged, ...parts.bibles.damaged];
    return { problems: [], ...o, media: parts.media, bibles: parts.bibles, missing, damaged, replaced: [...parts.media.replaced, ...parts.bibles.replaced] }; };
  if (!r || r.invalid) {
    const library = await checkFile(file, buf);
    return out({ manifest: r ? 'invalid' : false, invalid: r ? r.invalid : '', committed: false, complete: false, library, health: library === 'damaged' ? 'damaged' : 'unverified' });
  }
  const m = r.m, committed = have === m.library.sha256, library = committed ? 'ok' : await checkFile(file, buf);
  const side = k => parts[k.slice(0, k.indexOf('/'))];
  for (const k of m.missing || []) side(k).missing.push(k);
  for (const k of m.damaged || []) side(k).damaged.push(k);
  for (const [key, rec] of Object.entries(m.files)) {
    if ((m.damaged || []).includes(key)) continue;
    side(key).listed++;
    const f = keyPath(root, key), st = f && await fileStat(f);
    if (!st) { side(key).missing.push(key); continue; }
    // the folder's checksums record a newer version than this (older) manifest lists, and the file is that version: a
    // picture or audio file replaced in the library since this backup, not damage (a restore brings the newer version)
    const cur = sums && sums.files[key];
    if (cur && cur.sha256 !== rec.sha256 && !sums.damaged[key] && st.size === cur.size && !(knownDamaged && knownDamaged.has(key))
      && (!hashFiles || await sha256File(f) === cur.sha256)) { side(key).replaced.push(key); continue; }
    if (st.size !== rec.size || (knownDamaged && knownDamaged.has(key)) || (hashFiles && await sha256File(f) !== rec.sha256)) side(key).damaged.push(key);
  }
  const bad = library === 'damaged' || parts.media.damaged.length || parts.bibles.damaged.length;
  const health = bad ? 'damaged' : !committed ? 'interrupted' : parts.media.missing.length || parts.bibles.missing.length || (m.problems || []).length ? 'incomplete' : 'healthy';
  return out({ problems: m.problems || [], manifest: true, committed, complete: committed, library, health });
}
// Backup transactions (1.35.3). backup-library stages the library as <name>.txn-<id>; backup-commit checks the staged
// copy, builds the manifest, and only then moves it into place, in an order where a stop at any point leaves either
// the last finished backup or the new one, each with a checksum and manifest that say which:
//   1. the manifest as .manifest.json.next     (read only if it matches the library: see readManifestFull)
//   2. the staged checksum as <name>.sha256.next
//   3. the staged library over <name>          (checkFile uses .sha256.next when it matches)
//   4. .sha256.next → .sha256, then .manifest.json.next → .manifest.json
const TXN_RE = /\.txn-([a-z0-9]{6,32})(\.sha256(\.next)?)?$/;
const stagedName = (name, id) => `${name}.txn-${id}`;
async function writeStaged(root, name, id, text) { return writeLibrary(root, stagedName(name, id), text, name); }
async function commitStaged(root, name, id, manifest) {
  const staged = path.join(root, stagedName(name, id)), file = path.join(root, name), man = path.join(root, manifestName(name));
  await writeVerified(man + '.next', JSON.stringify(manifest));
  try {
    await fs.promises.rename(staged + '.sha256', file + '.sha256.next');
    await fs.promises.rename(staged, file);
    await fs.promises.rename(file + '.sha256.next', file + '.sha256');
    await fs.promises.rename(man + '.next', man);
  } catch (err) { throw plainError(err); }
}
// Staged files of backups that will never commit: from an earlier run of SanctuaryCue (not in `live`), or older than
// `ageMs`. Returns how many files were removed.
async function cleanStaged(root, live = new Set(), ageMs = 30 * 60e3) {
  let n = 0, names = []; try { names = await fs.promises.readdir(root); } catch { return 0; }
  for (const f of names) { const m = f.match(TXN_RE); if (!m) continue;
    try { const st = await fs.promises.stat(path.join(root, f)); if (!live.has(m[1]) || ageMs <= 0 || Date.now() - st.mtimeMs >= ageMs) { await fs.promises.unlink(path.join(root, f)); n++; } } catch {} }
  return n;
}
async function removeStaged(root, name, id) { for (const f of [stagedName(name, id), stagedName(name, id) + '.sha256', stagedName(name, id) + '.sha256.next']) { try { await fs.promises.unlink(path.join(root, f)); } catch {} } }

// Older generations of a library file go together: the library, its checksum(s) and its manifest.
async function removeGeneration(root, name) {
  for (const f of [name, name + '.sha256', name + '.sha256.next', manifestName(name), manifestName(name) + '.next']) { try { await fs.promises.unlink(path.join(root, f)); } catch {} }
}
async function renameGeneration(root, from, to) {
  await fs.promises.rename(path.join(root, from), path.join(root, to));
  for (const [a, b] of [[from + '.sha256', to + '.sha256'], [from + '.sha256.next', to + '.sha256.next'], [manifestName(from), manifestName(to)]]) {
    try { await fs.promises.rename(path.join(root, a), path.join(root, b)); } catch {}
  }
}

module.exports = { sha256, sha256File, plainError, serial, writeVerified, ensureSpace, cleanParts, writeLibrary, checkFile,
  readSums, saveSums, putFile, goodNames, verifySome, scanAll, manifestName, checkManifest, buildManifest, publishManifest, readManifest, readManifestFull,
  verifyBackup, realDir, fileStat, removeGeneration, renameGeneration, exists, validName, validKey, keyPath, stagedName, writeStaged, commitStaged, cleanStaged, removeStaged };
