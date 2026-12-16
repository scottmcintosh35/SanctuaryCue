// Files: schedules opened from Explorer or a second start, Save dialogs, the run sheet (print or PDF), the built-in
// Bible, the free backgrounds bundled with the app, and EasyWorship schedules and libraries.
const { app, BrowserWindow, dialog, session } = require('electron');
const path = require('path');
const fs = require('fs');
const ctx = require('./context');
const ipc = require('./ipc');
const ew = require('../easyworship');

const ROOT = path.join(__dirname, '..');
const OPEN_EXT = /\.(sancue|ewsx|ewp|ewpx)$/i;
let pendingOpen = [];
function fileArgs(argv) { return (argv || []).slice(1).filter(a => OPEN_EXT.test(a) && !a.startsWith('-')); }
function sendOpenFiles(paths) {
  for (const p of paths) { try { const st = fs.statSync(p); if (st.isFile() && st.size < 4e9) pendingOpen.push(p); } catch {} }
  if (pendingOpen.length && ctx.mainWin && !ctx.mainWin.webContents.isLoading()) ctx.mainWin.webContents.send('open-files');
}
const hasPending = () => pendingOpen.length > 0;

const STOCK_DIR = path.join(ROOT, 'app', 'stock');
const stockFiles = () => { try { return fs.readdirSync(STOCK_DIR).filter(f => /\.(jpe?g|png|webm|mp4)$/i.test(f)).sort(); } catch { return []; } };
const safeName = n => String(n || '').replace(/[\\/:*?"<>|]/g, '_');

function register() {
  ipc.on('flush-storage', 'main', e => e.sender.session.flushStorageData());
  app.on('before-quit', () => { try { session.defaultSession.flushStorageData(); } catch {} });
  app.on('will-quit', () => { try { session.defaultSession.flushStorageData(); } catch {} });   // after the windows have closed (and marked a clean exit)
  ipc.handle('take-open-files', 'main', () => {
    const list = pendingOpen; pendingOpen = [];
    return list.map(p => { try { return { name: path.basename(p), path: p, bytes: fs.readFileSync(p) }; } catch (err) { return { name: path.basename(p), error: err.message }; } });
  }, []);
  ipc.handle('save-file', 'main', async (_e, name, bytes, kind) => {
    if (!(bytes instanceof Uint8Array)) return null;
    const png = kind === 'png';
    const filters = kind === 'schedule' ? [{ name: 'SanctuaryCue schedule', extensions: ['sancue'] }] : png ? [{ name: 'PNG picture', extensions: ['png'] }] : kind === 'text' ? [{ name: 'Text', extensions: ['txt'] }] : [{ name: 'All files', extensions: ['*'] }];
    const r = await dialog.showSaveDialog(ctx.mainWin, { title: png ? 'Save picture' : kind === 'text' ? 'Save report' : 'Save schedule', defaultPath: path.join(app.getPath(png ? 'pictures' : 'documents'), safeName(name || 'schedule')), filters });
    if (r.canceled || !r.filePath) return null;
    await fs.promises.writeFile(r.filePath, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    return r.filePath;
  });
  // Run sheet: print it, or save it as a PDF. The page is plain HTML with scripts switched off.
  ipc.handle('run-sheet', 'main', async (_e, html, name, action) => {
    if (typeof html !== 'string') return { error: 'not allowed' };
    const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true } });
    try {
      await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
      if (action === 'pdf') {
        const pdf = await w.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, margins: { marginType: 'custom', top: 0.5, bottom: 0.5, left: 0.45, right: 0.45 } });
        const r = await dialog.showSaveDialog(ctx.mainWin, { title: 'Save run sheet', defaultPath: path.join(app.getPath('documents'), safeName(name || 'run sheet') + '.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
        if (r.canceled || !r.filePath) return {};
        await fs.promises.writeFile(r.filePath, pdf); return { path: r.filePath };
      }
      return await new Promise(res => w.webContents.print({ printBackground: true }, (ok, why) => res(ok ? { ok: true } : (why && why !== 'cancelled' ? { error: why } : {}))));
    } catch (err) { return { error: err.message }; }
    finally { if (!w.isDestroyed()) w.destroy(); }
  }, { error: 'not allowed' });
  // Built-in Bible (public-domain KJV)
  ipc.handle('builtin-bible', 'main', () => { try { return fs.readFileSync(path.join(ROOT, 'app', 'bibles', 'kjv.json'), 'utf8'); } catch { return null; } });
  // Free backgrounds bundled with the app
  ipc.handle('stock-list', 'main', () => stockFiles().map(file => ({ file })), []);
  ipc.handle('stock-read', 'main', (_e, file) => stockFiles().includes(String(file)) ? new Uint8Array(fs.readFileSync(path.join(STOCK_DIR, String(file)))) : null);
  // EasyWorship
  ipc.handle('ew-read', 'main', async (_e, bytes, name, filePath) => {
    if (!(bytes instanceof Uint8Array) || (filePath != null && typeof filePath !== 'string') || filePath && filePath.length > 1024) return { error: 'not allowed' };
    try { return await ew.readEwZip(bytes, name, filePath ? path.join(path.dirname(filePath), 'Resources') : null); }
    catch (err) { return { error: err.message }; }
  }, { error: 'not allowed' });
  ipc.handle('ew-library', 'main', async (_e, pick) => {
    let dir = ew.defaultLibraryDir();
    if (pick || !dir) {
      const r = await dialog.showOpenDialog(ctx.mainWin, { title: 'Find EasyWorship’s Songs.db (in Databases\\Data)', defaultPath: dir || app.getPath('documents'),
        filters: [{ name: 'EasyWorship song database', extensions: ['db'] }], properties: ['openFile'] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      dir = path.dirname(r.filePaths[0]);
    }
    try { return await ew.readLibrary(dir); } catch (err) { return { error: err.message, dir }; }
  }, { error: 'not allowed' });
}
module.exports = { register, fileArgs, sendOpenFiles, hasPending };
