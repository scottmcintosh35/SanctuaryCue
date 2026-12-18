// Web sites shown in their own windows and sessions, with no bridge to the app: SongSelect (lyrics downloads are
// handed to the console) and YouTube (videos play in YouTube's own embedded player in the Output).
const { app, BrowserWindow, Menu, dialog, shell, session, net } = require('electron');
const path = require('path');
const fs = require('fs');
const ctx = require('./context');
const ipc = require('./ipc');
const { ICON } = require('./windows');

/* ---------------- SongSelect ----------------
   A plain browser window on the real SongSelect site, in its own saved session so the
   sign-in is remembered. The page gets no bridge to the app. When the user downloads a
   lyrics file (.txt / .usr) it is handed to the console page and added to the library;
   any other download (PDF chord sheets…) is saved normally with a Save dialog. */
const SS_HOME = 'https://songselect.ccli.com/';
// A lyrics file, read through one open handle so its size and kind are checked on the file that is read (it can't be
// swapped or grow in between). { st, text }, text null when it isn't a regular file under maxBytes; throws if it can't be opened.
function readSmallFile(file, maxBytes) {
  const fd = fs.openSync(file, 'r');
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size >= maxBytes) return { st, text: null };
    const buf = Buffer.alloc(st.size), n = st.size ? fs.readSync(fd, buf, 0, st.size, 0) : 0;
    return { st, text: buf.toString('utf8', 0, n) };
  } finally { fs.closeSync(fd); }
}
let ssSessionReady = false;
function songselectSession() {
  const ses = session.fromPartition('persist:songselect');
  if (ssSessionReady) return ses;
  ssSessionReady = true;
  ses.setUserAgent(ses.getUserAgent().replace(/ (Electron|sanctuarycue|SanctuaryCue)\/[^ ]+/g, ''));
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.on('will-download', (_e, item) => {
    const name = item.getFilename() || 'song.txt';
    if (!/\.(txt|usr)$/i.test(name)) return;                       // not lyrics: normal Save dialog
    const dir = path.join(app.getPath('temp'), 'sanctuarycue-songselect');
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
    const file = path.join(dir, Date.now() + '-' + name.replace(/[^\w .()-]/g, '_'));
    item.setSavePath(file);
    item.once('done', (_ev, state) => {
      let text = null;
      try { if (state === 'completed') text = readSmallFile(file, 1e6).text; } catch {}
      try { fs.unlinkSync(file); } catch {}
      ctx.toMain('songselect-file', text == null ? { name, error: state === 'completed' ? 'file too large' : 'download ' + state } : { name, text });
    });
  });
  return ses;
}
function openSongSelect() {
  if (ctx.ssWin && !ctx.ssWin.isDestroyed()) { if (ctx.ssWin.isMinimized()) ctx.ssWin.restore(); ctx.ssWin.focus(); return; }
  const ses = songselectSession();
  const wp = { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false };
  ctx.ssWin = new BrowserWindow({ width: 1240, height: 880, title: 'SongSelect — SanctuaryCue', autoHideMenuBar: true,
    icon: ICON, webPreferences: wp });
  ctx.ssWin.setMenu(Menu.buildFromTemplate([
    { label: '◀ Back', click: () => ctx.ssWin.webContents.navigationHistory.canGoBack() && ctx.ssWin.webContents.navigationHistory.goBack() },
    { label: '⟳ Reload', click: () => ctx.ssWin.webContents.reload() },
    { label: '⌂ SongSelect home', click: () => ctx.ssWin.webContents.loadURL(SS_HOME) },
    { label: 'Open in my browser', click: () => shell.openExternal(ctx.ssWin.webContents.getURL()) }
  ]));
  ctx.ssWin.setMenuBarVisibility(true);
  // Only web pages; sign-in pop-ups open as further windows in the same session.
  ctx.ssWin.webContents.setWindowOpenHandler(({ url }) => /^https:/i.test(url)
    ? { action: 'allow', overrideBrowserWindowOptions: { width: 900, height: 760, autoHideMenuBar: true, webPreferences: wp } }
    : { action: 'deny' });
  ctx.ssWin.webContents.on('will-navigate', (e, url) => { if (!/^https:/i.test(url)) e.preventDefault(); });
  // The CCLI sign-in button never works in here (its robot check fails), so offer the web browser instead.
  let askedBrowser = false;
  ctx.ssWin.webContents.on('did-navigate', async (_e, url) => {
    if (askedBrowser || !/^https:\/\/profile\.ccli\.com\/account\/signin/i.test(url)) return;
    askedBrowser = true;
    const r = await dialog.showMessageBox(ctx.ssWin, { type: 'info', buttons: ['Use my web browser', 'Try here anyway'], defaultId: 0, cancelId: 1, noLink: true,
      title: 'Sign in to SongSelect', message: 'Please sign in to SongSelect in your web browser.',
      detail: "CCLI's sign-in page checks that a real person is signing in, and that check doesn't work inside SanctuaryCue (the Sign in button just keeps spinning).\n\nSanctuaryCue will open SongSelect in your normal web browser. Download lyrics there as usual (Download → Lyrics): any SongSelect lyrics file saved to your Downloads folder in the next 3 hours is added to your library automatically." });
    if (r.response === 0) { const w = songselectInBrowser(); ctx.toMain('songselect-watch', w); ctx.ssWin.close(); }
  });
  ctx.ssWin.on('page-title-updated', (e, t) => { e.preventDefault(); ctx.ssWin.setTitle(t + ' — SongSelect in SanctuaryCue'); });
  ctx.ssWin.on('closed', () => { ctx.ssWin = null; ctx.toMain('songselect-closed'); });
  ctx.ssWin.loadURL(SS_HOME);
}
// CCLI's sign-in page uses a Cloudflare check that only passes in a normal web browser, so
// SongSelect can be used there: lyrics files it downloads to the Downloads folder are picked up.
let ssWatch = null;
function watchDownloads(hours = 3) {
  const dir = app.getPath('downloads'), until = Date.now() + hours * 3600e3, since = Date.now() - 5000;
  if (ssWatch) { ssWatch.until = until; return { folder: dir, until }; }
  const seen = new Map(), timers = new Map();
  const check = name => {
    if (!/\.(txt|usr)$/i.test(name)) return;
    clearTimeout(timers.get(name));
    timers.set(name, setTimeout(() => {
      timers.delete(name);
      const f = path.join(dir, name);
      let st, text; try { ({ st, text } = readSmallFile(f, 1e6 + 1)); } catch { return; }
      if (text == null || st.mtimeMs < since || seen.get(name) === st.mtimeMs) return;
      if (!/CCLI/i.test(text)) return;                               // only SongSelect lyrics files
      seen.set(name, st.mtimeMs);
      ctx.toMain('songselect-file', { name, text, fromBrowser: true });
    }, 900));
  };
  let w; try { w = fs.watch(dir, (_ev, name) => name && check(String(name))); } catch (err) { return { error: err.message }; }
  ssWatch = { until, w, timer: setInterval(() => { if (Date.now() > ssWatch.until) { ssWatch.w.close(); clearInterval(ssWatch.timer); ssWatch = null; ctx.toMain('songselect-watch', null); } }, 60e3) };
  return { folder: dir, until };
}
function songselectInBrowser() { shell.openExternal(SS_HOME); return watchDownloads(); }
/* ---------------- YouTube ----------------
   Videos play in YouTube's own embedded player (youtube-nocookie.com) inside the Output.
   YouTube requires embeds to identify the app that shows them; a page loaded from a file
   sends no Referer, so one naming SanctuaryCue is added to the embed requests. */
const YT_REFERER = 'https://sanctuarycue.app/';
function youtubeEmbedReferer() {
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*'] }, (d, cb) => {
    const h = d.requestHeaders;
    if (!h.Referer && !h.referer) h.Referer = YT_REFERER;
    cb({ requestHeaders: h });
  });
}
// The real youtube.com in its own window; "Add this video" sends the page address to the console.
function openYouTube() {
  if (ctx.ytWin && !ctx.ytWin.isDestroyed()) { if (ctx.ytWin.isMinimized()) ctx.ytWin.restore(); ctx.ytWin.focus(); return; }
  const ses = session.fromPartition('persist:youtube');
  ses.setUserAgent(ses.getUserAgent().replace(/ (Electron|sanctuarycue|SanctuaryCue)\/[^ ]+/g, ''));
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ctx.ytWin = new BrowserWindow({ width: 1240, height: 880, title: 'YouTube — SanctuaryCue', autoHideMenuBar: true,
    icon: ICON, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const wc = ctx.ytWin.webContents;
  ctx.ytWin.setMenu(Menu.buildFromTemplate([
    { label: '◀ Back', click: () => wc.navigationHistory.canGoBack() && wc.navigationHistory.goBack() },
    { label: '⟳ Reload', click: () => wc.reload() },
    { label: '⌂ YouTube home', click: () => wc.loadURL('https://www.youtube.com/') },
    { label: '＋ Add this video to SanctuaryCue', accelerator: 'CmdOrCtrl+D', click: () => { ctx.toMain('yt-add', wc.getURL()); } }
  ]));
  ctx.ytWin.setMenuBarVisibility(true);
  wc.setWindowOpenHandler(({ url }) => { if (/^https:/i.test(url)) wc.loadURL(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!/^https:/i.test(url)) e.preventDefault(); });
  ctx.ytWin.on('page-title-updated', (e, t) => { e.preventDefault(); ctx.ytWin.setTitle(t + ' — SanctuaryCue'); });
  ctx.ytWin.on('closed', () => { ctx.ytWin = null; });
  ctx.ytWin.loadURL('https://www.youtube.com/');
}
function register() {
ipc.handle('yt-info', 'main', async (_e, vid) => {
  if (!/^[\w-]{11}$/.test(String(vid))) return { error: 'bad' };
  try {
    const r = await net.fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + vid));
    if (r.status === 401 || r.status === 403) return { error: 'noembed' };
    if (r.status === 400 || r.status === 404) return { error: 'notfound' };
    if (!r.ok) return { error: 'http ' + r.status };
    const j = await r.json();
    return { title: String(j.title || '').slice(0, 200), author: String(j.author_name || '').slice(0, 120) };
  } catch { return { error: 'offline' }; }
});
ipc.handle('yt-browse', 'main', () => { openYouTube(); });
ipc.handle('songselect-open', 'main', () => { openSongSelect(); });
ipc.handle('songselect-browser', 'main', () => songselectInBrowser());
ipc.handle('songselect-watching', 'main', () => ssWatch ? { folder: app.getPath('downloads'), until: ssWatch.until } : null);
ipc.handle('songselect-signout', 'main', async () => {
  if (ctx.ssWin && !ctx.ssWin.isDestroyed()) ctx.ssWin.close();
  await songselectSession().clearStorageData();
});
}
module.exports = { register, youtubeEmbedReferer };
