// Automatic backups: only into folders the person picked in a dialog. Names are checked; files are written to
// .part first and renamed, so a half-written backup never replaces a good one.
const { app, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const ctx = require('./context');
const ipc = require('./ipc');

const BK_CFG = () => path.join(app.getPath('userData'), 'backup-folders.json');
let bkRoots = null;
const bkAllowed = () => { if (!bkRoots) { try { bkRoots = new Set(JSON.parse(fs.readFileSync(BK_CFG(), 'utf8'))); } catch { bkRoots = new Set(); } } return bkRoots; };
const bkAllow = root => { bkAllowed().add(root); try { fs.writeFileSync(BK_CFG(), JSON.stringify([...bkRoots])); } catch {} };
const bkRoot = root => { if (typeof root !== 'string' || !bkAllowed().has(root)) throw new Error('choose the backup folder again'); if (!fs.existsSync(root)) throw new Error('the backup folder is not there (is the USB stick plugged in?)'); return root; };
const bkName = n => { n = String(n); if (!/^[\w.\- ]{1,120}$/.test(n) || n.startsWith('.')) throw new Error('bad file name'); return n; };
const bkSub = s => { if (!['media', 'bibles'].includes(s)) throw new Error('bad folder'); return s; };

function register() {
  ipc.handle('backup-choose', 'main', async () => {
    const r = await dialog.showOpenDialog(ctx.mainWin, { title: 'Choose where to keep SanctuaryCue backups (a USB stick or OneDrive folder is best)', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const root = path.join(r.filePaths[0], 'SanctuaryCue Backup');
    await fs.promises.mkdir(root, { recursive: true }); bkAllow(root); return root;
  });
  ipc.handle('backup-library', 'main', async (_e, root, name, text, keep) => {
    try {
      root = bkRoot(root); name = bkName(name);
      for (const s of ['media', 'bibles']) await fs.promises.mkdir(path.join(root, s), { recursive: true });
      const tmp = path.join(root, name + '.part'); await fs.promises.writeFile(tmp, String(text)); await fs.promises.rename(tmp, path.join(root, name));
      const libs = (await fs.promises.readdir(root)).filter(f => /^library-\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
      for (const f of libs.slice(0, Math.max(0, libs.length - Math.max(3, +keep || 14)))) await fs.promises.unlink(path.join(root, f));
      return { media: await fs.promises.readdir(path.join(root, 'media')), bibles: await fs.promises.readdir(path.join(root, 'bibles')) };
    } catch (err) { return { error: err.message }; }
  }, { error: 'not allowed' });
  ipc.handle('backup-put', 'main', async (_e, root, sub, name, bytes) => {
    if (!(bytes instanceof Uint8Array)) return { error: 'not allowed' };
    try { const f = path.join(bkRoot(root), bkSub(sub), bkName(name)); if (!fs.existsSync(f)) { await fs.promises.writeFile(f + '.part', Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)); await fs.promises.rename(f + '.part', f); } return { ok: true }; }
    catch (err) { return { error: err.message }; }
  }, { error: 'not allowed' });
  ipc.handle('backup-pick', 'main', async () => {
    const r = await dialog.showOpenDialog(ctx.mainWin, { title: 'Pick a SanctuaryCue backup (library-date.json)', properties: ['openFile'], filters: [{ name: 'SanctuaryCue backup', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const f = r.filePaths[0], root = path.dirname(f);
    try { const text = await fs.promises.readFile(f, 'utf8'); bkAllow(root); return { text, root, name: path.basename(f) }; } catch (err) { return { error: err.message }; }
  });
  ipc.handle('backup-list', 'main', async (_e, root) => {
    try { root = bkRoot(root); const out = [];
      for (const f of await fs.promises.readdir(root)) if (/^(library-\d{4}-\d\d-\d\d|before-restore-[\d-]+)\.json$/.test(f)) { const st = await fs.promises.stat(path.join(root, f)); out.push({ name: f, size: st.size, t: st.mtimeMs }); }
      return out.sort((a, b) => b.t - a.t);
    } catch (err) { return { error: err.message }; }
  });
  ipc.handle('backup-read', 'main', async (_e, root, name) => {
    try { return { text: await fs.promises.readFile(path.join(bkRoot(root), bkName(name)), 'utf8'), root, name }; } catch (err) { return { error: err.message }; }
  });
  ipc.handle('backup-get', 'main', async (_e, root, sub, name) => {
    try { return new Uint8Array(await fs.promises.readFile(path.join(bkRoot(root), bkSub(sub), bkName(name)))); } catch { return null; }
  });
}
module.exports = { register };
