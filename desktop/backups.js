// Automatic backups: only into folders the person picked in a dialog. Names are checked; files are written to
// .part first, read back and compared, then renamed, so a half-written or corrupted backup never replaces a good one.
// Each library backup gets a .sha256 file beside it; listing and reading a backup check it ('ok', 'damaged', or
// 'none' for backups from before 1.35).
const { app, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const ctx = require('./context');
const ipc = require('./ipc');
const { log } = require('./log');
const crypto = require('crypto');

const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
// Write a file safely: to .part, read it back, compare, then rename over the real name.
async function writeVerified(file, data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data), want = sha256(buf), tmp = file + '.part';
  await fs.promises.writeFile(tmp, buf);
  if (sha256(await fs.promises.readFile(tmp)) !== want) { try { await fs.promises.unlink(tmp); } catch {} throw new Error('the backup could not be written correctly (read back different): check the drive'); }
  await fs.promises.rename(tmp, file);
  return want;
}
// 'ok' | 'damaged' | 'none' (no checksum beside it)
async function checkFile(file, data) {
  let want; try { want = (await fs.promises.readFile(file + '.sha256', 'utf8')).trim().split(/\s+/)[0]; } catch { return 'none'; }
  return sha256(data !== undefined ? data : await fs.promises.readFile(file)) === want ? 'ok' : 'damaged';
}

const BK_CFG = () => path.join(app.getPath('userData'), 'backup-folders.json');
let bkRoots = null;
const bkAllowed = () => { if (!bkRoots) { try { bkRoots = new Set(JSON.parse(fs.readFileSync(BK_CFG(), 'utf8'))); } catch { bkRoots = new Set(); } } return bkRoots; };
const bkAllow = root => { bkAllowed().add(root); try { fs.writeFileSync(BK_CFG(), JSON.stringify([...bkRoots])); } catch {} };
const bkRoot = root => { if (typeof root !== 'string' || !bkAllowed().has(root)) throw new Error('choose the backup folder again'); if (!fs.existsSync(root)) throw new Error('the backup folder is not there (is the USB stick plugged in?)'); return root; };
const bkName = n => { n = String(n); if (!/^[\w.\- ]{1,120}$/.test(n) || n.startsWith('.')) throw new Error('bad file name'); return n; };
const bkSub = s => { if (!['media', 'bibles'].includes(s)) throw new Error('bad folder'); return s; };

// Today's backup is replaced through the day. If what replaces it has far fewer songs and schedules (a library that
// started empty after it couldn't be read, or most of it deleted by mistake), the earlier file is kept beside it as
// library-<day>-kept-<time>.json instead of being overwritten. Returns the kept file's name, or ''.
async function keepIfShrunk(root, name, file, text) {
  if (!/^library-\d{4}-\d\d-\d\d\.json$/.test(name)) return '';
  let old; try { old = await fs.promises.readFile(file, 'utf8'); } catch { return ''; }
  const count = t => { try { const d = JSON.parse(t); return (Array.isArray(d.songs) ? d.songs.length : 0) + (Array.isArray(d.services) ? d.services.length : 0); } catch { return -1; } };
  const before = count(old), after = count(text);
  if (before < 10 || after < 0 || after >= before / 2) return '';
  const t = new Date(), p2 = n => String(n).padStart(2, '0'), keep = name.replace(/\.json$/, `-kept-${p2(t.getHours())}${p2(t.getMinutes())}${p2(t.getSeconds())}.json`);
  await fs.promises.rename(file, path.join(root, keep));
  try { await fs.promises.rename(file + '.sha256', path.join(root, keep + '.sha256')); } catch {}
  log('warn', `backup: the library shrank from ${before} songs and schedules to ${after}; the earlier backup was kept as ${keep}`);
  return keep;
}
function register() {
  ipc.handle('backup-choose', 'main', async () => {
    const r = await dialog.showOpenDialog(ctx.mainWin, { title: 'Choose where to keep SanctuaryCue backups (a USB stick or OneDrive folder is best)', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const root = path.join(r.filePaths[0], 'SanctuaryCue Backup');
    await fs.promises.mkdir(root, { recursive: true }); bkAllow(root); return root;
  });
  ipc.handle('backup-library', 'main', async (_e, root, name, text, keep) => {
    if (typeof text !== 'string') return { error: 'not allowed' };
    try {
      root = bkRoot(root); name = bkName(name);
      for (const s of ['media', 'bibles']) await fs.promises.mkdir(path.join(root, s), { recursive: true });
      const file = path.join(root, name);
      const kept = await keepIfShrunk(root, name, file, text);
      const hash = await writeVerified(file, String(text));
      await fs.promises.writeFile(file + '.sha256', `${hash}  ${name}\n`);
      const libs = (await fs.promises.readdir(root)).filter(f => /^library-\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
      for (const f of libs.slice(0, Math.max(0, libs.length - Math.max(3, +keep || 14)))) { await fs.promises.unlink(path.join(root, f)); try { await fs.promises.unlink(path.join(root, f + '.sha256')); } catch {} }
      return { media: await fs.promises.readdir(path.join(root, 'media')), bibles: await fs.promises.readdir(path.join(root, 'bibles')), kept };
    } catch (err) { return { error: err.message }; }
  }, { error: 'not allowed' });
  ipc.handle('backup-put', 'main', async (_e, root, sub, name, bytes) => {
    if (!(bytes instanceof Uint8Array)) return { error: 'not allowed' };
    try { const f = path.join(bkRoot(root), bkSub(sub), bkName(name)); if (!fs.existsSync(f)) await writeVerified(f, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)); return { ok: true }; }
    catch (err) { return { error: err.message }; }
  }, { error: 'not allowed' });
  ipc.handle('backup-pick', 'main', async () => {
    const r = await dialog.showOpenDialog(ctx.mainWin, { title: 'Pick a SanctuaryCue backup (library-date.json)', properties: ['openFile'], filters: [{ name: 'SanctuaryCue backup', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const f = r.filePaths[0], root = path.dirname(f);
    try { const buf = await fs.promises.readFile(f); bkAllow(root); const check = await checkFile(f, buf); if (check === 'damaged') log('warn', `backup ${path.basename(f)} does not match its checksum`); return { text: buf.toString('utf8'), root, name: path.basename(f), check }; } catch (err) { return { error: err.message }; }
  });
  ipc.handle('backup-list', 'main', async (_e, root) => {
    try { root = bkRoot(root); const out = [];
      for (const f of await fs.promises.readdir(root)) if (/^(library-\d{4}-\d\d-\d\d(-kept-\d{6})?|before-restore-[\d-]+)\.json$/.test(f)) { const st = await fs.promises.stat(path.join(root, f)); out.push({ name: f, size: st.size, t: st.mtimeMs, check: await checkFile(path.join(root, f)) }); }
      return out.sort((a, b) => b.t - a.t);
    } catch (err) { return { error: err.message }; }
  });
  ipc.handle('backup-read', 'main', async (_e, root, name) => {
    try { const f = path.join(bkRoot(root), bkName(name)), buf = await fs.promises.readFile(f), check = await checkFile(f, buf);
      if (check === 'damaged') log('warn', `backup ${name} does not match its checksum`);
      return { text: buf.toString('utf8'), root, name, check }; } catch (err) { return { error: err.message }; }
  });
  // Before a restore: which of these files are missing (or empty) in the backup folder.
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
