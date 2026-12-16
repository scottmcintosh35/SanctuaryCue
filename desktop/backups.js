// Automatic backups: only into folders the person picked in a dialog, with checked names. The files themselves
// (verified writes, checksums, manifests, one operation at a time) are handled by backup-store.js.
//
// A backup is made in steps by the console (app/js/features/backups.js):
//   backup-library  the library and its checksum; answers with the media and Bible files already there and sound
//   backup-put      each file still needed
//   backup-commit   the manifest, published last, listing every file and its hash (and any still missing)
// Before a restore, backup-verify checks the library and every file against the manifest (older backups: the
// library's checksum, and backup-missing for the files).
const { app, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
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

// Today's backup is replaced through the day. If what replaces it has far fewer songs and schedules (a library that
// started empty after it couldn't be read, or most of it deleted by mistake), the earlier file is kept beside it as
// library-<day>-kept-<time>.json (with its checksum and manifest) instead of being overwritten.
async function keepIfShrunk(root, name, file, text) {
  if (!/^library-\d{4}-\d\d-\d\d\.json$/.test(name)) return '';
  let old; try { old = await fs.promises.readFile(file, 'utf8'); } catch { return ''; }
  const count = t => { try { const d = JSON.parse(t); return (Array.isArray(d.songs) ? d.songs.length : 0) + (Array.isArray(d.services) ? d.services.length : 0); } catch { return -1; } };
  const before = count(old), after = count(text);
  if (before < 10 || after < 0 || after >= before / 2) return '';
  const t = new Date(), p2 = n => String(n).padStart(2, '0'), keep = name.replace(/\.json$/, `-kept-${p2(t.getHours())}${p2(t.getMinutes())}${p2(t.getSeconds())}.json`);
  await store.renameGeneration(root, name, keep);
  log('warn', `backup: the library shrank from ${before} songs and schedules to ${after}; the earlier backup was kept as ${keep}`);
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
      root = bkRoot(root); name = bkName(name);
      for (const s of ['media', 'bibles']) await fs.promises.mkdir(path.join(root, s), { recursive: true });
      const cleaned = await store.cleanParts(root); if (cleaned) log('info', `backup: removed ${cleaned} unfinished file${cleaned === 1 ? '' : 's'} left by an interrupted backup`);
      const file = path.join(root, name);
      const kept = await keepIfShrunk(root, name, file, text);
      await store.writeLibrary(root, name, text);
      const libs = (await fs.promises.readdir(root)).filter(f => /^library-\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
      for (const f of libs.slice(0, Math.max(0, libs.length - Math.max(3, +keep || 14)))) await store.removeGeneration(root, f);
      const s = await sums(root);
      return { media: await store.goodNames(root, 'media', s), bibles: await store.goodNames(root, 'bibles', s), kept };
    } catch (err) { return fail('of the library', err); }
  }), { error: 'not allowed' });
  ipc.handle('backup-put', 'main', (_e, root, sub, name, bytes) => store.serial(async () => {
    if (!(bytes instanceof Uint8Array)) return { error: 'not allowed' };
    try { root = bkRoot(root); const r = await store.putFile(root, bkSub(sub), bkName(name), Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), await sums(root)); return { ok: true, written: r.written }; }
    catch (err) { return fail(`of ${sub}/${name}`, err); }
  }), { error: 'not allowed' });
  // The last step of a backup: the manifest, once everything it needs is there.
  ipc.handle('backup-commit', 'main', (_e, root, name, need) => store.serial(async () => {
    try {
      root = bkRoot(root); name = bkName(name);
      const clean = l => (Array.isArray(l) ? l : []).slice(0, 100000).map(String).filter(n => { try { bkName(n); return true; } catch { return false; } });
      const r = await store.publishManifest(root, name, { media: clean(need && need.media), bibles: clean(need && need.bibles) }, await sums(root), app.getVersion());
      if (r.missing.length) log('warn', `backup ${name}: ${r.missing.length} file${r.missing.length === 1 ? '' : 's'} could not be found to back up`);
      return { ok: true, missing: r.missing.length };
    } catch (err) { return fail('manifest', err); }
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
        const file = path.join(root, f), buf = await fs.promises.readFile(file), st = await fs.promises.stat(file), m = await store.readManifest(root, f), check = await checkFile(file, buf);
        out.push({ name: f, size: st.size, t: st.mtimeMs, check, manifest: !!m, complete: !!m && m.library.sha256 === sha256(buf), missing: m ? (m.missing || []).length : 0 });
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
    try { const r = await store.verifyBackup(bkRoot(root), bkName(name));
      if (r.library === 'damaged' || r.damaged.length || r.missing.length) log('warn', `backup ${name} checked before restoring: library ${r.library}, ${r.missing.length} missing, ${r.damaged.length} damaged`);
      return r; } catch (err) { return { error: store.plainError(err).message }; }
  }));
  // Older backups (no manifest): which of these files are missing (or empty) in the backup folder.
  ipc.handle('backup-missing', 'main', async (_e, root, sub, names) => {
    if (!Array.isArray(names) || names.length > 100000) return { error: 'not allowed' };
    try { const dir = path.join(bkRoot(root), bkSub(sub)), out = [];
      for (const n of names) { let ok = false; try { ok = (await fs.promises.stat(path.join(dir, bkName(String(n))))).size > 0; } catch {} if (!ok) out.push(String(n)); }
      return { missing: out }; } catch (err) { return { error: err.message }; }
  });
  ipc.handle('backup-get', 'main', async (_e, root, sub, name) => {
    try { return new Uint8Array(await fs.promises.readFile(path.join(bkRoot(root), bkSub(sub), bkName(name)))); } catch { return null; }
  });
}
module.exports = { register, writeVerified, checkFile, sha256 };
