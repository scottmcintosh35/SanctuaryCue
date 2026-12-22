// Files: schedules opened from Explorer or a second start, Save dialogs, the run sheet (print or PDF), the built-in
// Bible, the free backgrounds bundled with the app, and EasyWorship schedules and libraries.
const { app, BrowserWindow, dialog, session } = require('electron');
const path = require('path');
const fs = require('fs');
const ctx = require('./context');
const ipc = require('./ipc');
const ew = require('../easyworship');

const { fileURLToPath } = require('url');
const ROOT = path.join(__dirname, '..');
const MB = 1024 * 1024;
const OPEN_EXT = /\.(sancue|sancuepres|sancuemedia|ewsx|ewp|ewpx)$/i;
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
    const filters = kind === 'schedule' ? [{ name: 'SanctuaryCue schedule', extensions: ['sancue'] }] : kind === 'presentation' ? [{ name: 'SanctuaryCue presentation', extensions: ['sancuepres'] }] : kind === 'media' ? [{ name: 'SanctuaryCue media', extensions: ['sancuemedia'] }] : kind === 'zip' ? [{ name: 'ZIP file', extensions: ['zip'] }] : png ? [{ name: 'PNG picture', extensions: ['png'] }] : kind === 'text' ? [{ name: 'Text', extensions: ['txt'] }] : [{ name: 'All files', extensions: ['*'] }];
    const r = await dialog.showSaveDialog(ctx.mainWin, { title: png ? 'Save picture' : kind === 'text' ? 'Save report' : kind === 'presentation' ? 'Save presentation' : kind === 'schedule' ? 'Save schedule' : 'Save', defaultPath: path.join(app.getPath(png ? 'pictures' : 'documents'), safeName(name || 'schedule')), filters });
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
  // Presentation pictures and PDF (1.39): the slides, drawn by the console as plain HTML, are loaded from a temporary
  // folder in a hidden window with scripts off that can reach nothing but that folder, then captured or printed.
  ipc.handle('pd-render', 'main', async (_e, pages, files, o) => {
    const w = Math.round(+o.w), h = Math.round(+o.h), kind = o.kind;
    if (!['png', 'jpeg', 'pdf'].includes(kind) || !(w >= 320 && w <= 7680 && h >= 240 && h <= 7680) || !pages.length || pages.length > 1000
      || pages.some(x => typeof x !== 'string' || x.length > 20 * MB) || typeof o.css !== 'string' || o.css.length > 2 * MB
      || files.some(f => !f || typeof f.name !== 'string' || !/^m-[\w-]+(-frame)?\.\w{2,4}$/.test(f.name) || !(f.data instanceof Uint8Array))) return { error: 'not allowed' };
    const name = safeName(typeof o.name === 'string' ? o.name.slice(0, 120) : '') || 'Presentation';
    let target;
    if (kind === 'pdf' || pages.length === 1) {
      const ext = kind === 'jpeg' ? 'jpg' : kind;
      const r = await dialog.showSaveDialog(ctx.mainWin, { title: kind === 'pdf' ? 'Save PDF' : 'Save picture', defaultPath: path.join(app.getPath(kind === 'pdf' ? 'documents' : 'pictures'), name + '.' + ext),
        filters: [kind === 'pdf' ? { name: 'PDF', extensions: ['pdf'] } : { name: kind.toUpperCase() + ' picture', extensions: [ext] }] });
      if (r.canceled || !r.filePath) return { canceled: true }; target = r.filePath;
    } else {
      const r = await dialog.showOpenDialog(ctx.mainWin, { title: 'Choose a folder for the pictures', defaultPath: app.getPath('pictures'), properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true }; target = r.filePaths[0];
    }
    const dir = await fs.promises.mkdtemp(path.join(app.getPath('temp'), 'sancue-export-'));
    const ses = session.fromPartition('pd-export'), inside = (dir + path.sep).toLowerCase();
    ses.webRequest.onBeforeRequest((d, cb) => { let ok = false; try { ok = d.url.startsWith('file:') && path.resolve(fileURLToPath(d.url)).toLowerCase().startsWith(inside); } catch {} cb({ cancel: !ok }); });
    const head = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; style-src 'unsafe-inline'; font-src file:">
      <style>${o.css.replace(/<\/style/gi, '')}</style><style>html,body{margin:0;padding:0;background:#000}@page{size:${w}px ${h}px;margin:0}.pg{width:${w}px;height:${h}px;position:relative;overflow:hidden;break-after:page}.pg:last-child{break-after:auto}</style></head><body>`;
    const win = new BrowserWindow({ show: false, width: w, height: h, useContentSize: true, enableLargerThanScreen: true, paintWhenInitiallyHidden: true,
      webPreferences: { javascript: false, sandbox: true, contextIsolation: true, session: ses, offscreen: kind !== 'pdf', zoomFactor: 1 } });
    try {
      for (const f of files) await fs.promises.writeFile(path.join(dir, f.name), Buffer.from(f.data.buffer, f.data.byteOffset, f.data.byteLength));
      if (kind === 'pdf') {
        const file = path.join(dir, 'slides.html');
        await fs.promises.writeFile(file, head + pages.map(x => `<div class="pg">${x}</div>`).join('') + '</body></html>');
        await win.loadFile(file);
        const pdf = await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, margins: { marginType: 'none' } });
        await fs.promises.writeFile(target, pdf); return { path: target, count: pages.length };
      }
      win.setContentSize(w, h);
      const pad = String(pages.length).length, out = [];
      for (let i = 0; i < pages.length; i++) {
        const file = path.join(dir, `slide-${i}.html`);
        await fs.promises.writeFile(file, head + `<div class="pg">${pages[i]}</div></body></html>`);
        await win.loadFile(file); await new Promise(r => setTimeout(r, 120));
        const img = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h });
        const sized = img.getSize().width === w ? img : img.resize({ width: w, height: h, quality: 'best' });
        const bytes = kind === 'jpeg' ? sized.toJPEG(92) : sized.toPNG();
        const dest = pages.length === 1 ? target : path.join(target, `${name} - ${String(i + 1).padStart(pad, '0')}.${kind === 'jpeg' ? 'jpg' : 'png'}`);
        await fs.promises.writeFile(dest, bytes); out.push(dest);
      }
      return { path: target, count: out.length };
    } catch (err) { return { error: err.message }; }
    finally { if (!win.isDestroyed()) win.destroy(); fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {}); }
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
