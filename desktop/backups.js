// Automatic backups: only into folders the person picked in a dialog, with checked names. The files themselves
// (verified writes, checksums, manifests, one operation at a time) are handled by backup-store.js.
//
// A backup is made in steps by the console (app/js/features/backups.js), as one transaction (1.35.3):
//   backup-library  stages the library (library-<day>.json.txn-<id>) and answers with the transaction's id and the
//                   media and Bible files already there and sound (a rolling check hashes some of them each time)
//   backup-put      each file still needed, for that transaction (1.36: a put for a transaction that isn't running is
//                   refused); one there but damaged is written again (repaired), one there as recorded but older than
//                   the library's is written again (replaced: a picture or audio file changed in the library)
//   backup-commit   for that transaction only: the manifest, then the staged library moved into place
// A commit for a transaction that a newer backup of the same library replaced, or that was abandoned (SanctuaryCue
// restarted, or more than 30 minutes), is refused, and its staged files removed; the last finished backup stays.
// Before a restore, backup-verify checks the library and every file against the manifest (older backups: the
// library's checksum, and backup-missing for the files). backup-scan checks everything in the folder.
const { app, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ctx = require('./context');
const ipc = require('./ipc');
const { log } = require('./log');
const store = require('./backup-store');
const { sha256, writeVerified, checkFile } = store;

const BK_CFG = () => path.join(app.getPath('userData'), 'backup-folders.json');
let bkRoots = null;
const bkAllowed = () => { if (!bkRoots) { try { bkRoots = new Set(JSON.parse(fs.readFileSync(BK_CFG(), 'utf8'))); } catch { bkRoots = new Set(); } } return bkRoots; };
const bkAllow = root => { bkAllowed().add(root); try { fs.writeFileSync(BK_CFG(), JSON.stringify([...bkRoots])); } catch {} };
const bkRoot = root => { if (typeof root !== 'string' || !bkAllowed().has(root)) throw new Error('choose the backup folder again'); if (!fs.existsSync(root)) throw new Error('the backup folder is not there (is the USB stick plugged in?)'); return root; };
const bkName = n => { n = String(n); if (!/^[\w.\- ]{1,120}$/.test(n) || n.startsWith('.') || n.endsWith('.part')) throw new Error('bad file name'); return n; };
const bkSub = s => { if (!['media', 'bibles'].includes(s)) throw new Error('bad folder'); return s; };
const LIB_RE = /^(library-\d{4}-\d\d-\d\d(-kept-\d{6})?|before-restore-[\d-]+)\.json$/;

// checksums.json per folder, kept in memory between a backup's steps and saved with its manifest
const sumsOf = new Map();
const sums = async root => { if (!sumsOf.has(root)) sumsOf.set(root, await store.readSums(root)); return sumsOf.get(root); };
// Backups in progress: id -> {root, name, hash, t}; and the newest transaction for each library (root + name).
const txns = new Map(), newest = new Map(), TXN_MS = 30 * 60e3;
const liveIds = () => { for (const [id, t] of txns) if (Date.now() - t.t > TXN_MS) txns.delete(id); return new Set(txns.keys()); };
// What a backup found and fixed in the folder, per root (for its answer and Diagnostics).
const lastCheck = new Map();

// Today's backup is replaced through the day. If what replaces it has far fewer songs and schedules (a library that
// started empty after it couldn't be read, or most of it deleted by mistake), the earlier file is kept beside it as
// library-<day>-kept-<time>.json (with its checksum and manifest) instead of being overwritten.
// So is one that has a designed presentation the new one could not read (1.39.2; `lost`: their ids).
async function keepIfShrunk(root, name, file, text, lost = []) {
  if (!/^library-\d{4}-\d\d-\d\d\.json$/.test(name)) return '';
  let old; try { old = await fs.promises.readFile(file, 'utf8'); } catch { return ''; }
  const count = t => { try { const d = JSON.parse(t); return (Array.isArray(d.songs) ? d.songs.length : 0) + (Array.isArray(d.services) ? d.services.length : 0); } catch { return -1; } };
  const before = count(old), after = count(text), shrunk = before >= 10 && after >= 0 && after < before / 2;
  const decks = t => { try { const d = JSON.parse(t)._backup.decks; return d && typeof d === 'object' ? d : {}; } catch { return {}; } };
  let had = 0; if (lost.length) { const o = decks(old), n = decks(text); had = lost.filter(id => Object.hasOwn(o, id) && o[id] && ((o[id].pub && !(n[id] && n[id].pub)) || (o[id].draft && !(n[id] && n[id].draft)))).length; }
  if (!shrunk && !had) return '';
  const t = new Date(), p2 = n => String(n).padStart(2, '0'), keep = name.replace(/\.json$/, `-kept-${p2(t.getHours())}${p2(t.getMinutes())}${p2(t.getSeconds())}.json`);
  await store.renameGeneration(root, name, keep);
  log('warn', shrunk ? `backup: the library shrank from ${before} songs and schedules to ${after}; the earlier backup was kept as ${keep}`
    : `backup: the earlier backup has ${had} designed presentation${had === 1 ? '' : 's'} that could not be read this time; it was kept as ${keep}`);
  return keep;
}
const fail = (what, err) => { const e = store.plainError(err); log('warn', `backup ${what}: ${e.message}`); return { error: e.message, code: e.code || '' }; };

function register() {
  ipc.handle('backup-choose', 'main', async () => {
    const r = await dialog.showOpenDialog(ctx.mainWin, { title: 'Choose where to keep SanctuaryCue backups (a USB stick or OneDrive folder is best)', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const root = path.join(r.filePaths[0], 'SanctuaryCue Backup');
    await fs.promises.mkdir(root, { recursive: true }); bkAllow(root); return root;
  });
  ipc.handle('backup-library', 'main', (_e, root, name, text, keep) => store.serial(async () => {
    try {
      root = bkRoot(root); name = bkName(name); if (!LIB_RE.test(name)) throw new Error('bad file name');
      for (const s of ['media', 'bibles']) await fs.promises.mkdir(path.join(root, s), { recursive: true });
      const cleaned = await store.cleanParts(root) + await store.cleanStaged(root, liveIds(), TXN_MS);
      if (cleaned) log('info', `backup: removed ${cleaned} unfinished file${cleaned === 1 ? '' : 's'} left by an interrupted backup`);
      const id = crypto.randomBytes(6).toString('hex'), key = root + '|' + name;
      const prev = newest.get(key); if (prev && txns.has(prev)) { txns.delete(prev); await store.removeStaged(root, name, prev); log('info', `backup ${name}: an unfinished backup was replaced by a newer one`); }
      for (const s of ['media', 'bibles']) await store.realDir(root, s);
      const w = await store.writeStaged(root, name, id, text);
      txns.set(id, { root, name, hash: w.hash, t: Date.now(), keep: +keep || 14, repaired: 0, replaced: 0, written: 0 }); newest.set(key, id);
      const s = await sums(root), check = await store.verifySome(root, s);
      if (check.damaged.length) log('warn', `backup: ${check.damaged.length} file${check.damaged.length === 1 ? '' : 's'} in the backup folder no longer match${check.damaged.length === 1 ? 'es' : ''} their checksum: copying again from the library`);
      lastCheck.set(root, { at: Date.now(), checked: check.checked, damagedFound: check.damaged.length, repaired: 0 });
      // with each file's recorded size (1.36), so the console also sends again a file whose size in the library differs
      const good = async sub => { const names = await store.goodNames(root, sub, s); return [names, Object.fromEntries(names.map(n => [n, s.files[`${sub}/${n}`].size]))]; };
      const [media, mediaSizes] = await good('media'), [bibles, bibleSizes] = await good('bibles');
      return { txn: id, media, bibles, sizes: { media: mediaSizes, bibles: bibleSizes }, damagedFound: check.damaged.length, checked: check.checked };
    } catch (err) { return fail('of the library', err); }
  }), { error: 'not allowed' });
  // A file for a backup in progress: for its transaction (from backup-library); a caller from before 1.36 that sends
  // none is accepted only while a backup of that folder is running. Anything else is refused and writes nothing.
  ipc.handle('backup-put', 'main', (_e, root, sub, name, bytes, id) => store.serial(async () => {
    if (!(bytes instanceof Uint8Array)) return { error: 'not allowed' };
    try { root = bkRoot(root); liveIds();
      const t = id != null ? txns.get(id) : [...txns.values()].find(x => x.root === root);
      if (!t || t.root !== root) { const e = new Error('this backup was interrupted or replaced by a newer one; nothing was written'); e.code = 'ETXN'; throw e; }
      const r = await store.putFile(root, bkSub(sub), bkName(name), Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), await sums(root));
      if (r.written) t.written++;
      if (r.repaired) { t.repaired++; const c = lastCheck.get(root); if (c) c.repaired++; log('info', `backup: ${sub}/${name} was damaged in the backup folder and has been copied again`); }
      if (r.replaced) t.replaced++;
      return { ok: true, written: r.written, repaired: r.repaired, replaced: r.replaced }; }
    catch (err) { return fail(`of ${sub}/${name}`, err); }
  }), { error: 'not allowed' });
  // The last step of a backup: for its own transaction only, the manifest, then the library moved into place.
  ipc.handle('backup-commit', 'main', (_e, root, name, need, id) => store.serial(async () => {
    try {
      root = bkRoot(root); name = bkName(name);
      if (id == null) id = newest.get(root + '|' + name);   // a caller from before transactions: its library's newest
      const t = id && txns.get(id);
      if (!t || t.root !== root || t.name !== name) { const e = new Error('this backup was interrupted or replaced by a newer one; the last finished backup is kept'); e.code = 'ETXN'; throw e; }
      if (newest.get(root + '|' + name) !== id) { txns.delete(id); await store.removeStaged(root, name, id); const e = new Error('a newer backup of this library has started; this one was not finished'); e.code = 'ETXN'; throw e; }
      const staged = store.stagedName(name, id);
      if (await store.checkFile(path.join(root, staged)) !== 'ok') { txns.delete(id); await store.removeStaged(root, name, id); throw new Error('the backup could not be written correctly (it changed before it was finished): check the drive'); }
      const clean = l => (Array.isArray(l) ? l : []).slice(0, 100000).map(String).filter(n => store.validName(n));
      const s = await sums(root);
      const strs = (l, n) => (Array.isArray(l) ? l : []).slice(0, 1000).map(x => String(x).slice(0, n)), problems = strs(need && need.problems, 300);
      const r = await store.buildManifest(root, name, { media: clean(need && need.media), bibles: clean(need && need.bibles), problems }, s, app.getVersion(), staged);
      const text = await fs.promises.readFile(path.join(root, staged), 'utf8');
      const kept = await keepIfShrunk(root, name, path.join(root, name), text, strs(need && need.lost, 80));
      await store.saveSums(root, s);
      await store.commitStaged(root, name, id, r.manifest);
      txns.delete(id); newest.delete(root + '|' + name);
      const libs = (await fs.promises.readdir(root)).filter(f => /^library-\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
      for (const f of libs.slice(0, Math.max(0, libs.length - Math.max(3, t.keep)))) await store.removeGeneration(root, f);
      if (problems.length) log('warn', `backup ${name}: incomplete, ${problems.length} designed presentation${problems.length === 1 ? '' : 's'} could not be read whole`);
      if (r.missing.length) log('warn', `backup ${name}: ${r.missing.length} file${r.missing.length === 1 ? '' : 's'} could not be found to back up`);
      if (r.damaged.length) log('warn', `backup ${name}: ${r.damaged.length} file${r.damaged.length === 1 ? ' is' : 's are'} damaged in the backup folder and could not be copied again (not in the library any more)`);
      if (t.replaced) log('info', `backup ${name}: ${t.replaced} file${t.replaced === 1 ? '' : 's'} changed in the library since the last backup and ${t.replaced === 1 ? 'was' : 'were'} copied again`);
      return { ok: true, missing: r.missing.length, damaged: r.damaged.length, repaired: t.repaired, replaced: t.replaced, kept, problems: problems.length, health: r.missing.length || problems.length ? 'incomplete' : r.damaged.length ? 'damaged' : 'healthy' };
    } catch (err) { return fail('manifest', err); }
  }), { error: 'not allowed' });
  // Backups → Check the whole backup…: every file hashed; damaged ones are marked, so the next backup copies them again.
  ipc.handle('backup-scan', 'main', (_e, root) => store.serial(async () => {
    try { root = bkRoot(root); const s = await sums(root), r = await store.scanAll(root, s); await store.saveSums(root, s);
      log(r.damaged.length || r.missing.length ? 'warn' : 'info', `backup folder checked: ${r.files} files (${Math.round(r.bytes / 1048576)} MB) in ${Math.round(r.ms / 1000)} s, ${r.damaged.length} damaged, ${r.missing.length} missing, ${r.unrecorded.length} not recorded`);
      return r; } catch (err) { return fail('check', err); }
  }), { error: 'not allowed' });
  ipc.handle('backup-pick', 'main', async () => {
    const r = await dialog.showOpenDialog(ctx.mainWin, { title: 'Pick a SanctuaryCue backup (library-date.json)', properties: ['openFile'], filters: [{ name: 'SanctuaryCue backup', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const f = r.filePaths[0], root = path.dirname(f);
    try { const buf = await fs.promises.readFile(f); bkAllow(root); const check = await checkFile(f, buf); if (check === 'damaged') log('warn', `backup ${path.basename(f)} does not match its checksum`); return { text: buf.toString('utf8'), root, name: path.basename(f), check }; }
    catch (err) { return { error: store.plainError(err).message }; }
  });
  ipc.handle('backup-list', 'main', (_e, root) => store.serial(async () => {
    try { root = bkRoot(root); const out = [];
      for (const f of await fs.promises.readdir(root)) if (LIB_RE.test(f)) {
        const file = path.join(root, f), st = await store.fileStat(file); if (!st) continue;   // a link or a folder: not a backup
        const buf = await fs.promises.readFile(file), check = await checkFile(file, buf);
        const mr = await store.readManifestFull(root, f, sha256(buf)), m = mr && mr.m, complete = !!m && m.library.sha256 === sha256(buf), s = await sums(root);
        const missing = m ? (m.missing || []).length : 0, damaged = m ? (m.damaged || []).length + Object.keys(m.files).filter(k => s.damaged[k]).length : 0;
        const replaced = m ? Object.keys(m.files).filter(k => s.files[k] && !s.damaged[k] && s.files[k].sha256 !== m.files[k].sha256).length : 0;
        // without hashing every file: what the manifest and the folder's own checks say (Check the whole backup… hashes all)
        const health = check === 'damaged' || damaged ? 'damaged' : !m ? 'unverified' : !complete ? 'interrupted' : missing || (m.problems || []).length ? 'incomplete' : 'complete';
        // `quick`: from the manifest and the folder's records, not every file hashed (backup-verify and backup-scan hash)
        out.push({ name: f, size: st.size, t: st.mtimeMs, check, manifest: m ? true : mr ? 'invalid' : false, complete, missing, damaged, replaced, problems: m ? (m.problems || []).length : 0, health, quick: true });
      }
      return out.sort((a, b) => b.t - a.t);
    } catch (err) { return { error: store.plainError(err).message }; }
  }));
  ipc.handle('backup-read', 'main', (_e, root, name) => store.serial(async () => {
    try { const f = path.join(bkRoot(root), bkName(name)), buf = await fs.promises.readFile(f), check = await checkFile(f, buf);
      if (check === 'damaged') log('warn', `backup ${name} does not match its checksum`);
      return { text: buf.toString('utf8'), root, name, check }; } catch (err) { return { error: store.plainError(err).message }; }
  }));
  // Before a restore: the library and every file the manifest lists, checked against their hashes.
  ipc.handle('backup-verify', 'main', (_e, root, name) => store.serial(async () => {
    try { root = bkRoot(root); const r = await store.verifyBackup(root, bkName(name), { sums: await sums(root) });
      if (r.library === 'damaged' || r.damaged.length || r.missing.length) log('warn', `backup ${name} checked before restoring: library ${r.library}, ${r.missing.length} missing, ${r.damaged.length} damaged`);
      return r; } catch (err) { return { error: store.plainError(err).message }; }
  }));
  // Older backups (no manifest): which of these files are missing (or empty) in the backup folder.
  ipc.handle('backup-missing', 'main', async (_e, root, sub, names) => {
    if (!Array.isArray(names) || names.length > 100000) return { error: 'not allowed' };
    try { root = bkRoot(root); await store.realDir(root, bkSub(sub)); const dir = path.join(root, sub), out = [];
      for (const n of names) { let ok = false; try { const st = await store.fileStat(path.join(dir, bkName(String(n)))); ok = !!st && st.size > 0; } catch {} if (!ok) out.push(String(n)); }
      return { missing: out }; } catch (err) { return { error: err.message }; }
  });
  ipc.handle('backup-get', 'main', async (_e, root, sub, name) => {
    try { root = bkRoot(root); await store.realDir(root, bkSub(sub)); const f = path.join(root, sub, bkName(name));
      if (!await store.fileStat(f)) return null;   // not there, or a link: never read through one
      return new Uint8Array(await fs.promises.readFile(f)); } catch { return null; }
  });
}
// For Diagnostics: the last rolling check of each backup folder this session.
const status = () => [...lastCheck.entries()].map(([root, c]) => ({ folder: path.basename(path.dirname(root)), ...c }));
module.exports = { register, writeVerified, checkFile, sha256, status };
