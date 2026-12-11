// SanctuaryCue — desktop shell.
// Operator console on the main monitor. Output, Alternate output and Foldback each go
// full-screen on the display chosen in Displays (Auto = the next free external display).
// Optional phone remote: a small web server on the local network, protected by a PIN.
const { app, BrowserWindow, screen, shell, Menu, ipcMain, session, dialog, net } = require('electron');
const path = require('path');
const http = require('http');
const os = require('os');
const fs = require('fs');
const ew = require('./easyworship');

let mainWin = null;

/* ---------------- windows ---------------- */
const webPreferences = { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.js') };

function externalDisplays() {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().filter(d => d.id !== primary.id);
}

// Which display each screen goes to, as chosen in the Displays dialog.
// display: 'auto' | 'window' | a display id.  Sent by the console page.
let screensCfg = { output: { display: 'auto' }, alt: { enabled: false, display: 'auto' }, foldback: { enabled: true, display: 'auto' } };
const ROLE = { 'sanctuary-output': 'output', 'sanctuary-alt': 'alt', 'sanctuary-stage': 'foldback' };
function targetFor(role) {
  const all = screen.getAllDisplays();
  const c = screensCfg[role] || { display: 'auto' };
  const d = String(c.display || 'auto');
  if (d === 'window') return null;
  if (d !== 'auto') return all.find(x => String(x.id) === d) || null;
  const used = (r) => r === 'output' || (screensCfg[r] && screensCfg[r].enabled);
  const taken = new Set(Object.keys(screensCfg).filter(used).map(r => String(screensCfg[r].display || 'auto')).filter(v => v !== 'auto' && v !== 'window'));
  const free = externalDisplays().filter(x => !taken.has(String(x.id)));
  const autoRoles = ['output', 'alt', 'foldback'].filter(r => used(r) && String(screensCfg[r].display || 'auto') === 'auto');
  return free[autoRoles.indexOf(role)] || null;
}

function windowOptionsFor(frameName) {
  // Screens must keep rendering even when another window covers them.
  const base = { backgroundColor: '#000000', autoHideMenuBar: true, title: 'SanctuaryCue',
    icon: path.join(__dirname, 'app', 'icon.png'), webPreferences: { ...webPreferences, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } };
  if (frameName === 'sanctuary-stream') return { ...base, width: 1280, height: 720 };
  const target = ROLE[frameName] ? targetFor(ROLE[frameName]) : undefined;
  if (target) {
    const b = target.bounds;
    return { ...base, x: b.x, y: b.y, width: b.width, height: b.height, frame: false, fullscreen: true };
  }
  return { ...base, width: 960, height: 540 };
}

function createMain() {
  mainWin = new BrowserWindow({
    width: 1500, height: 920, minWidth: 1100, minHeight: 650,
    backgroundColor: '#121417', title: 'SanctuaryCue', autoHideMenuBar: true,
    icon: path.join(__dirname, 'app', 'icon.png'), webPreferences
  });
  mainWin.maximize();
  mainWin.loadFile(path.join(__dirname, 'app', 'index.html'));
  // If the console page crashes, close the screens and reload it: the page offers to go back to the slide it was on.
  mainWin.webContents.on('render-process-gone', (_e, d) => {
    if (!d || d.reason === 'clean-exit') return;
    for (const w of BrowserWindow.getAllWindows()) if (w !== mainWin && w !== ssWin && w !== ytWin && !w.isDestroyed()) w.close();
    setTimeout(() => { if (mainWin && !mainWin.isDestroyed()) mainWin.reload(); }, 600);
  });

  mainWin.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (/^https?:/i.test(url)) { shell.openExternal(url); return { action: 'deny' }; }
    if (['sanctuary-output', 'sanctuary-alt', 'sanctuary-stage', 'sanctuary-stream'].includes(frameName)) {
      return { action: 'allow', overrideBrowserWindowOptions: windowOptionsFor(frameName) };
    }
    return { action: 'deny' };
  });
  // Dropped files must never navigate the console away.
  mainWin.webContents.on('will-navigate', e => e.preventDefault());
  // Screens stay on SanctuaryCue's page and open nothing else.
  mainWin.webContents.on('did-create-window', w => {
    const appPage = path.join(__dirname, 'app', 'index.html').replace(/\\/g, '/').toLowerCase();
    w.webContents.on('will-navigate', (e, url) => {
      let p = ''; try { p = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, '').toLowerCase(); } catch {}
      if (!url.startsWith('file:') || p !== appPage) e.preventDefault();
    });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // a screen that crashes on its own reloads and picks up the live slide again
    w.webContents.on('render-process-gone', (_e, d) => { if (d && d.reason !== 'clean-exit' && !w.isDestroyed() && mainWin && !mainWin.webContents.isCrashed()) setTimeout(() => { if (!w.isDestroyed()) w.reload(); }, 400); });
  });

  // Right-click menu: spelling suggestions in the editors, plus cut / copy / paste.
  mainWin.webContents.on('context-menu', (_e, p) => {
    const wc = mainWin.webContents, items = [];
    if (p.misspelledWord) {
      for (const w of (p.dictionarySuggestions || []).slice(0, 6)) items.push({ label: w, click: () => wc.replaceMisspelling(w) });
      if (!items.length) items.push({ label: 'No spelling suggestions', enabled: false });
      items.push({ label: `Add “${p.misspelledWord}” to dictionary`, click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
      items.push({ type: 'separator' });
    }
    if (p.isEditable) items.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' });
    else if (p.selectionText) items.push({ role: 'copy' });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: mainWin });
  });

  // Closing the operator console quits everything (output windows included).
  mainWin.on('closed', () => { mainWin = null; app.quit(); });
}

/* ---------------- phone remote ---------------- */
let remoteState = {};
let server = null;
let C = null;
const cfgPath = () => path.join(app.getPath('userData'), 'remote.json');
const newPin = () => String(Math.floor(1000 + Math.random() * 9000));
function loadCfg() {
  try { C = JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); } catch { C = {}; }
  C = { enabled: false, port: 18080, pin: newPin(), ...C };
  saveCfg();
}
function saveCfg() { try { fs.writeFileSync(cfgPath(), JSON.stringify(C)); } catch {} }
function lanUrls() {
  return Object.values(os.networkInterfaces()).flat()
    .filter(a => a && a.family === 'IPv4' && !a.internal).map(a => `http://${a.address}:${C.port}`);
}

const failures = new Map();   // ip -> {n, until}: slow down PIN guessing
function startRemote() {
  if (server) return;
  server = http.createServer((req, res) => {
    const ip = req.socket.remoteAddress;
    const u = new URL(req.url, 'http://local');
    if (req.method === 'GET' && u.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(path.join(__dirname, 'app', 'remote.html')));
    }
    const f = failures.get(ip);
    if (f && f.until > Date.now()) { res.writeHead(429); return res.end('Too many attempts, wait a minute'); }
    if (req.headers['x-pin'] !== C.pin) {
      const n = (f?.n || 0) + 1;
      failures.set(ip, { n, until: n >= 8 ? Date.now() + 60000 : 0 });
      res.writeHead(401); return res.end('Wrong PIN');
    }
    failures.delete(ip);
    if (req.method === 'GET' && u.pathname === '/state') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ...remoteState, serverNow: Date.now() }));
    }
    if (req.method === 'POST' && u.pathname === '/cmd') {
      let body = '';
      req.on('data', c => { body += c; if (body.length > 10000) req.destroy(); });
      req.on('end', () => {
        try { const cmd = JSON.parse(body); if (mainWin) mainWin.webContents.send('remote-cmd', cmd); res.writeHead(204); res.end(); }
        catch { res.writeHead(400); res.end(); }
      });
      return;
    }
    res.writeHead(404); res.end();
  });
  server.on('error', e => {
    server = null;
    if (mainWin) mainWin.webContents.send('remote-error', e.code === 'EADDRINUSE' ? `port ${C.port} is already in use` : e.message);
  });
  server.listen(C.port, '0.0.0.0');
}
function stopRemote() { if (server) server.close(); server = null; }

const fromMain = e => mainWin && e.sender === mainWin.webContents;
ipcMain.on('remote-state', (e, s) => { if (fromMain(e)) remoteState = s; });
ipcMain.handle('remote-info', () => ({ enabled: C.enabled, pin: C.pin, port: C.port, urls: lanUrls() }));
ipcMain.handle('remote-enable', (e, on) => {
  if (!fromMain(e)) return null;
  C.enabled = !!on; saveCfg(); on ? startRemote() : stopRemote();
  return { enabled: C.enabled, pin: C.pin, port: C.port, urls: lanUrls() };
});
ipcMain.on('screens-config', (e, cfg) => { if (fromMain(e) && cfg && typeof cfg === 'object') screensCfg = cfg; });
ipcMain.handle('displays', () => {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().map((d, i) => ({ id: String(d.id), n: i + 1, primary: d.id === primary.id,
    label: d.label || '', width: Math.round(d.bounds.width * d.scaleFactor), height: Math.round(d.bounds.height * d.scaleFactor) }));
});
// Show a big number on every display for a few seconds so people can tell them apart.
ipcMain.handle('identify-displays', e => {
  if (!fromMain(e)) return;
  screen.getAllDisplays().forEach((d, i) => {
    const w = new BrowserWindow({ x: d.bounds.x + 40, y: d.bounds.y + 40, width: 360, height: 260, frame: false, alwaysOnTop: true,
      skipTaskbar: true, focusable: false, resizable: false, backgroundColor: '#e8a33d', show: false, webPreferences: { sandbox: true, contextIsolation: true } });
    const html = `<body style="margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;font-family:Segoe UI,Arial;color:#1a1206;background:#e8a33d"><div style="font-size:150px;font-weight:700;line-height:1">${i + 1}</div><div style="font-size:22px">${d.id === screen.getPrimaryDisplay().id ? 'Main display' : 'Display ' + (i + 1)}</div></body>`;
    w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).then(() => w.showInactive());
    setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 3500);
  });
});
/* ---------------- SongSelect ----------------
   A plain browser window on the real SongSelect site, in its own saved session so the
   sign-in is remembered. The page gets no bridge to the app. When the user downloads a
   lyrics file (.txt / .usr) it is handed to the console page and added to the library;
   any other download (PDF chord sheets…) is saved normally with a Save dialog. */
const SS_HOME = 'https://songselect.ccli.com/';
let ssWin = null, ssSessionReady = false;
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
      try { if (state === 'completed' && fs.statSync(file).size < 1e6) text = fs.readFileSync(file, 'utf8'); } catch {}
      try { fs.unlinkSync(file); } catch {}
      if (mainWin) mainWin.webContents.send('songselect-file', text == null ? { name, error: state === 'completed' ? 'file too large' : 'download ' + state } : { name, text });
    });
  });
  return ses;
}
function openSongSelect() {
  if (ssWin && !ssWin.isDestroyed()) { if (ssWin.isMinimized()) ssWin.restore(); ssWin.focus(); return; }
  const ses = songselectSession();
  const wp = { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false };
  ssWin = new BrowserWindow({ width: 1240, height: 880, title: 'SongSelect — SanctuaryCue', autoHideMenuBar: true,
    icon: path.join(__dirname, 'app', 'icon.png'), webPreferences: wp });
  ssWin.setMenu(Menu.buildFromTemplate([
    { label: '◀ Back', click: () => ssWin.webContents.navigationHistory.canGoBack() && ssWin.webContents.navigationHistory.goBack() },
    { label: '⟳ Reload', click: () => ssWin.webContents.reload() },
    { label: '⌂ SongSelect home', click: () => ssWin.webContents.loadURL(SS_HOME) },
    { label: 'Open in my browser', click: () => shell.openExternal(ssWin.webContents.getURL()) }
  ]));
  ssWin.setMenuBarVisibility(true);
  // Only web pages; sign-in pop-ups open as further windows in the same session.
  ssWin.webContents.setWindowOpenHandler(({ url }) => /^https:/i.test(url)
    ? { action: 'allow', overrideBrowserWindowOptions: { width: 900, height: 760, autoHideMenuBar: true, webPreferences: wp } }
    : { action: 'deny' });
  ssWin.webContents.on('will-navigate', (e, url) => { if (!/^https:/i.test(url)) e.preventDefault(); });
  // The CCLI sign-in button never works in here (its robot check fails), so offer the web browser instead.
  let askedBrowser = false;
  ssWin.webContents.on('did-navigate', async (_e, url) => {
    if (askedBrowser || !/^https:\/\/profile\.ccli\.com\/account\/signin/i.test(url)) return;
    askedBrowser = true;
    const r = await dialog.showMessageBox(ssWin, { type: 'info', buttons: ['Use my web browser', 'Try here anyway'], defaultId: 0, cancelId: 1, noLink: true,
      title: 'Sign in to SongSelect', message: 'Please sign in to SongSelect in your web browser.',
      detail: "CCLI's sign-in page checks that a real person is signing in, and that check doesn't work inside SanctuaryCue (the Sign in button just keeps spinning).\n\nSanctuaryCue will open SongSelect in your normal web browser. Download lyrics there as usual (Download → Lyrics): any SongSelect lyrics file saved to your Downloads folder in the next 3 hours is added to your library automatically." });
    if (r.response === 0) { const w = songselectInBrowser(); if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('songselect-watch', w); ssWin.close(); }
  });
  ssWin.on('page-title-updated', (e, t) => { e.preventDefault(); ssWin.setTitle(t + ' — SongSelect in SanctuaryCue'); });
  ssWin.on('closed', () => { ssWin = null; if (mainWin) mainWin.webContents.send('songselect-closed'); });
  ssWin.loadURL(SS_HOME);
}
/* Installed font families, straight from Windows (includes fonts installed just for this user). */
let fontList = null;
ipcMain.handle('fonts', () => fontList || (fontList = new Promise(res => {
  const ps = "Add-Type -AssemblyName System.Drawing; [Console]::OutputEncoding=[Text.Encoding]::UTF8; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }";
  require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 20000, maxBuffer: 4e6 },
    (err, out) => { const l = err ? [] : out.split(/\r?\n/).map(x => x.trim()).filter(Boolean); if (!l.length) fontList = null; res(l); });
})));
/* Audio conversion for formats Chromium can't play (WMA, ALAC, AC3…). Uses an FFmpeg the
   user installed: the one they picked, or ffmpeg.exe on the PATH. Output: AAC in .m4a. */
function findFfmpeg() {
  if (C.ffmpeg && fs.existsSync(C.ffmpeg)) return C.ffmpeg;
  try {
    const out = require('child_process').execFileSync('where.exe', ['ffmpeg'], { windowsHide: true, encoding: 'utf8', timeout: 5000 });
    const p = out.split(/\r?\n/)[0].trim(); if (p && fs.existsSync(p)) return p;
  } catch {}
  return null;
}
ipcMain.handle('ffmpeg-info', e => fromMain(e) ? findFfmpeg() : null);
ipcMain.handle('ffmpeg-choose', async e => {
  if (!fromMain(e)) return null;
  const r = await dialog.showOpenDialog(mainWin, { title: 'Find ffmpeg.exe', filters: [{ name: 'FFmpeg', extensions: ['exe'] }], properties: ['openFile'] });
  if (!r.canceled && r.filePaths[0] && /ffmpeg/i.test(path.basename(r.filePaths[0]))) { C.ffmpeg = r.filePaths[0]; saveCfg(); }
  return findFfmpeg();
});
ipcMain.handle('audio-convert', async (e, bytes, name) => {
  if (!fromMain(e)) return { error: 'not allowed' };
  const ff = findFfmpeg(); if (!ff) return { error: 'noffmpeg' };
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'sanctuarycue-audio-'));
  const inp = path.join(dir, 'in' + (path.extname(String(name || '')).replace(/[^.\w]/g, '') || '.bin')), out = path.join(dir, 'out.m4a');
  try {
    fs.writeFileSync(inp, Buffer.from(bytes));
    await new Promise((res, rej) => require('child_process').execFile(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-i', inp, '-vn', '-map', '0:a:0', '-c:a', 'aac', '-b:a', '256k', out],
      { windowsHide: true, timeout: 10 * 60 * 1000, maxBuffer: 1e6 }, (err, _o, se) => err ? rej(new Error((se || err.message).toString().trim().split('\n').pop())) : res()));
    return { bytes: new Uint8Array(fs.readFileSync(out)) };
  } catch (err) { return { error: err.message || 'conversion failed' }; }
  finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
});
ipcMain.handle('songselect-open', e => { if (fromMain(e)) openSongSelect(); });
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
      let st; try { st = fs.statSync(f); } catch { return; }
      if (!st.isFile() || st.size > 1e6 || st.mtimeMs < since || seen.get(name) === st.mtimeMs) return;
      let text; try { text = fs.readFileSync(f, 'utf8'); } catch { return; }
      if (!/CCLI/i.test(text)) return;                               // only SongSelect lyrics files
      seen.set(name, st.mtimeMs);
      if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('songselect-file', { name, text, fromBrowser: true });
    }, 900));
  };
  let w; try { w = fs.watch(dir, (_ev, name) => name && check(String(name))); } catch (err) { return { error: err.message }; }
  ssWatch = { until, w, timer: setInterval(() => { if (Date.now() > ssWatch.until) { ssWatch.w.close(); clearInterval(ssWatch.timer); ssWatch = null; if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('songselect-watch', null); } }, 60e3) };
  return { folder: dir, until };
}
function songselectInBrowser() { shell.openExternal(SS_HOME); return watchDownloads(); }
ipcMain.handle('songselect-browser', e => fromMain(e) ? songselectInBrowser() : null);
ipcMain.handle('songselect-watching', e => fromMain(e) && ssWatch ? { folder: app.getPath('downloads'), until: ssWatch.until } : null);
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
// Title and channel for a video, and whether its owner allows playing it outside youtube.com.
ipcMain.handle('yt-info', async (e, vid) => {
  if (!fromMain(e) || !/^[\w-]{11}$/.test(String(vid))) return { error: 'bad' };
  try {
    const r = await net.fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + vid));
    if (r.status === 401 || r.status === 403) return { error: 'noembed' };
    if (r.status === 400 || r.status === 404) return { error: 'notfound' };
    if (!r.ok) return { error: 'http ' + r.status };
    const j = await r.json();
    return { title: String(j.title || '').slice(0, 200), author: String(j.author_name || '').slice(0, 120) };
  } catch { return { error: 'offline' }; }
});
// The real youtube.com in its own window; "Add this video" sends the page address to the console.
let ytWin = null;
function openYouTube() {
  if (ytWin && !ytWin.isDestroyed()) { if (ytWin.isMinimized()) ytWin.restore(); ytWin.focus(); return; }
  const ses = session.fromPartition('persist:youtube');
  ses.setUserAgent(ses.getUserAgent().replace(/ (Electron|sanctuarycue|SanctuaryCue)\/[^ ]+/g, ''));
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ytWin = new BrowserWindow({ width: 1240, height: 880, title: 'YouTube — SanctuaryCue', autoHideMenuBar: true,
    icon: path.join(__dirname, 'app', 'icon.png'), webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const wc = ytWin.webContents;
  ytWin.setMenu(Menu.buildFromTemplate([
    { label: '◀ Back', click: () => wc.navigationHistory.canGoBack() && wc.navigationHistory.goBack() },
    { label: '⟳ Reload', click: () => wc.reload() },
    { label: '⌂ YouTube home', click: () => wc.loadURL('https://www.youtube.com/') },
    { label: '＋ Add this video to SanctuaryCue', accelerator: 'CmdOrCtrl+D', click: () => { if (mainWin) mainWin.webContents.send('yt-add', wc.getURL()); } }
  ]));
  ytWin.setMenuBarVisibility(true);
  wc.setWindowOpenHandler(({ url }) => { if (/^https:/i.test(url)) wc.loadURL(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!/^https:/i.test(url)) e.preventDefault(); });
  ytWin.on('page-title-updated', (e, t) => { e.preventDefault(); ytWin.setTitle(t + ' — SanctuaryCue'); });
  ytWin.on('closed', () => { ytWin = null; });
  ytWin.loadURL('https://www.youtube.com/');
}
ipcMain.handle('yt-browse', e => { if (fromMain(e)) openYouTube(); });
/* ---------------- PowerPoint ----------------
   Opens the deck in the PowerPoint installed on this PC (hidden, read-only, macros off) and saves
   each visible slide as a 1920-wide PNG, with its text and speaker notes. A PowerPoint the user
   already has open is left running. */
const PPT_PS = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$inp = $env:SC_PPT_IN; $out = $env:SC_PPT_OUT
$was = [bool](Get-Process POWERPNT -ErrorAction SilentlyContinue)
try { $pp = New-Object -ComObject PowerPoint.Application } catch { Write-Output 'NOPOWERPOINT'; exit 0 }
try { $pp.AutomationSecurity = 3 } catch {}
$deck = $null
try {
  $deck = $pp.Presentations.Open($inp, -1, 0, 0)
  $slW = $deck.PageSetup.SlideWidth; $slH = $deck.PageSetup.SlideHeight
  $pxW = 1920; $pxH = [int][Math]::Round(1920 * $slH / $slW)
  $res = New-Object System.Collections.ArrayList
  foreach ($s in $deck.Slides) {
    if ($s.SlideShowTransition.Hidden -ne 0) { continue }
    $f = Join-Path $out ('s' + $s.SlideIndex + '.png')
    $s.Export($f, 'PNG', $pxW, $pxH)
    $t = @(); foreach ($shp in $s.Shapes) { try { if ($shp.HasTextFrame -ne 0 -and $shp.TextFrame.HasText -ne 0) { $t += $shp.TextFrame.TextRange.Text } } catch {} }
    $n = ''
    try { foreach ($shp in $s.NotesPage.Shapes) { try { if ($shp.PlaceholderFormat.Type -eq 2) { $n = $shp.TextFrame.TextRange.Text } } catch {} } } catch {}
    $tr = $s.SlideShowTransition
    $adv = 0; if ($tr.AdvanceOnTime -ne 0) { $adv = $tr.AdvanceTime }
    $fx = 0; $dur = 0; try { $fx = $tr.EntryEffect; $dur = $tr.Duration } catch {}
    [void]$res.Add(@{ file = $f; text = ($t -join [char]10); notes = $n; adv = $adv; fx = $fx; dur = $dur })
  }
  $loop = $false; $advMode = 2; try { $loop = ($deck.SlideShowSettings.LoopUntilStopped -ne 0); $advMode = $deck.SlideShowSettings.AdvanceMode } catch {}
  Write-Output ('JSON' + (ConvertTo-Json @{ w = $slW; h = $slH; loop = $loop; advMode = $advMode; slides = @($res) } -Depth 4 -Compress))
} finally {
  if ($deck) { try { $deck.Close() } catch {} }
  if (-not $was) { try { $pp.Quit() } catch {} }
  try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($pp) } catch {}
}
`;
ipcMain.handle('ppt-export', async (e, bytes, name) => {
  if (!fromMain(e)) return { error: 'not allowed' };
  const ext = (path.extname(String(name || '')).toLowerCase().match(/^\.(pptx|ppt|pptm|ppsx|pps|odp)$/) || ['.pptx'])[0];
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'sanctuarycue-ppt-'));
  const inp = path.join(dir, 'deck' + ext), out = path.join(dir, 'out');
  try {
    fs.mkdirSync(out); fs.writeFileSync(inp, Buffer.from(bytes));
    const enc = Buffer.from(PPT_PS, 'utf16le').toString('base64');
    const stdout = await new Promise((res, rej) => require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc],
      { windowsHide: true, timeout: 5 * 60 * 1000, maxBuffer: 2e7, env: { ...process.env, SC_PPT_IN: inp, SC_PPT_OUT: out } },
      (err, so, se) => { so = String(so || ''); if (/NOPOWERPOINT/.test(so) || so.includes('JSON')) return res(so); err ? rej(new Error(String(se || err.message).trim().split('\n').pop())) : res(so); }));
    if (/NOPOWERPOINT/.test(stdout)) return { error: 'nopowerpoint' };
    const line = stdout.split(/\r?\n/).find(l => l.startsWith('JSON'));
    if (!line) return { error: 'PowerPoint could not open the file' };
    const j = JSON.parse(line.slice(4));
    const slides = [].concat(j.slides || []).filter(x => x && path.resolve(String(x.file)).startsWith(path.resolve(out) + path.sep)).map(x => ({
      adv: +x.adv || 0, fx: +x.fx || 0, dur: +x.dur || 0,
      png: new Uint8Array(fs.readFileSync(x.file)), text: String(x.text || '').replace(/\r\n?|\v/g, '\n'), notes: String(x.notes || '').replace(/\r\n?|\v/g, '\n') }));
    return { w: j.w, h: j.h, loop: !!j.loop, advMode: +j.advMode || 2, slides };
  } catch (err) { return { error: (err.message || 'PowerPoint import failed').slice(0, 300) }; }
  finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
});
/* ---------------- free backgrounds bundled with the app ---------------- */
const STOCK_DIR = path.join(__dirname, 'app', 'stock');
const stockFiles = () => { try { return fs.readdirSync(STOCK_DIR).filter(f => /\.(jpe?g|png|webm|mp4)$/i.test(f)).sort(); } catch { return []; } };
ipcMain.handle('stock-list', e => fromMain(e) ? stockFiles().map(file => ({ file })) : []);
ipcMain.handle('stock-read', (e, file) => {
  if (!fromMain(e) || !stockFiles().includes(String(file))) return null;
  return new Uint8Array(fs.readFileSync(path.join(STOCK_DIR, String(file))));
});
ipcMain.handle('songselect-signout', async e => {
  if (!fromMain(e)) return;
  if (ssWin && !ssWin.isDestroyed()) ssWin.close();
  await songselectSession().clearStorageData();
});
ipcMain.handle('remote-newpin', e => { if (!fromMain(e)) return null; C.pin = newPin(); saveCfg(); return C.pin; });

/* ---------------- schedule files and EasyWorship ---------------- */
const OPEN_EXT = /\.(sancue|ewsx|ewp|ewpx)$/i;
let pendingOpen = [];
function fileArgs(argv) { return (argv || []).slice(1).filter(a => OPEN_EXT.test(a) && !a.startsWith('-')); }
function sendOpenFiles(paths) {
  for (const p of paths) { try { const st = fs.statSync(p); if (st.isFile() && st.size < 4e9) pendingOpen.push(p); } catch {} }
  if (pendingOpen.length && mainWin && !mainWin.webContents.isLoading()) mainWin.webContents.send('open-files');
}
ipcMain.on('flush-storage', e => { if (fromMain(e)) e.sender.session.flushStorageData(); });
app.on('before-quit', () => { try { session.defaultSession.flushStorageData(); } catch {} });
app.on('will-quit', () => { try { session.defaultSession.flushStorageData(); } catch {} });   // after the windows have closed (and marked a clean exit)
ipcMain.handle('take-open-files', e => {
  if (!fromMain(e)) return [];
  const list = pendingOpen; pendingOpen = [];
  return list.map(p => { try { return { name: path.basename(p), path: p, bytes: fs.readFileSync(p) }; } catch (err) { return { name: path.basename(p), error: err.message }; } });
});
ipcMain.handle('save-file', async (e, name, bytes, kind) => {
  if (!fromMain(e) || !(bytes instanceof Uint8Array)) return null;
  const filters = kind === 'schedule' ? [{ name: 'SanctuaryCue schedule', extensions: ['sancue'] }] : [{ name: 'All files', extensions: ['*'] }];
  const r = await dialog.showSaveDialog(mainWin, { title: 'Save schedule', defaultPath: path.join(app.getPath('documents'), String(name || 'schedule').replace(/[\\/:*?"<>|]/g, '_')), filters });
  if (r.canceled || !r.filePath) return null;
  await fs.promises.writeFile(r.filePath, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  return r.filePath;
});
// Run sheet: print it, or save it as a PDF. The page is plain HTML with scripts switched off.
ipcMain.handle('run-sheet', async (e, html, name, action) => {
  if (!fromMain(e) || typeof html !== 'string') return { error: 'not allowed' };
  const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true } });
  try {
    await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    if (action === 'pdf') {
      const pdf = await w.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, margins: { marginType: 'custom', top: 0.5, bottom: 0.5, left: 0.45, right: 0.45 } });
      const r = await dialog.showSaveDialog(mainWin, { title: 'Save run sheet', defaultPath: path.join(app.getPath('documents'), String(name || 'run sheet').replace(/[\\/:*?"<>|]/g, '_') + '.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
      if (r.canceled || !r.filePath) return {};
      await fs.promises.writeFile(r.filePath, pdf); return { path: r.filePath };
    }
    return await new Promise(res => w.webContents.print({ printBackground: true }, (ok, why) => res(ok ? { ok: true } : (why && why !== 'cancelled' ? { error: why } : {}))));
  } catch (err) { return { error: err.message }; }
  finally { if (!w.isDestroyed()) w.destroy(); }
});
// ---------- Built-in Bible (public-domain KJV) ----------
ipcMain.handle('builtin-bible', e => {
  if (!fromMain(e)) return null;
  try { return fs.readFileSync(path.join(__dirname, 'app', 'bibles', 'kjv.json'), 'utf8'); } catch { return null; }
});
// ---------- Automatic backups: only into folders the person picked in a dialog ----------
const BK_CFG = () => path.join(app.getPath('userData'), 'backup-folders.json');
let bkRoots = null;
const bkAllowed = () => { if (!bkRoots) { try { bkRoots = new Set(JSON.parse(fs.readFileSync(BK_CFG(), 'utf8'))); } catch { bkRoots = new Set(); } } return bkRoots; };
const bkAllow = root => { bkAllowed().add(root); try { fs.writeFileSync(BK_CFG(), JSON.stringify([...bkRoots])); } catch {} };
const bkRoot = root => { if (typeof root !== 'string' || !bkAllowed().has(root)) throw new Error('choose the backup folder again'); if (!fs.existsSync(root)) throw new Error('the backup folder is not there (is the USB stick plugged in?)'); return root; };
const bkName = n => { n = String(n); if (!/^[\w.\- ]{1,120}$/.test(n) || n.startsWith('.')) throw new Error('bad file name'); return n; };
const bkSub = s => { if (!['media', 'bibles'].includes(s)) throw new Error('bad folder'); return s; };
ipcMain.handle('backup-choose', async e => {
  if (!fromMain(e)) return null;
  const r = await dialog.showOpenDialog(mainWin, { title: 'Choose where to keep SanctuaryCue backups (a USB stick or OneDrive folder is best)', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const root = path.join(r.filePaths[0], 'SanctuaryCue Backup');
  await fs.promises.mkdir(root, { recursive: true }); bkAllow(root); return root;
});
ipcMain.handle('backup-library', async (e, root, name, text, keep) => {
  if (!fromMain(e)) return { error: 'not allowed' };
  try {
    root = bkRoot(root); name = bkName(name);
    for (const s of ['media', 'bibles']) await fs.promises.mkdir(path.join(root, s), { recursive: true });
    const tmp = path.join(root, name + '.part'); await fs.promises.writeFile(tmp, String(text)); await fs.promises.rename(tmp, path.join(root, name));
    const libs = (await fs.promises.readdir(root)).filter(f => /^library-\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
    for (const f of libs.slice(0, Math.max(0, libs.length - Math.max(3, +keep || 14)))) await fs.promises.unlink(path.join(root, f));
    return { media: await fs.promises.readdir(path.join(root, 'media')), bibles: await fs.promises.readdir(path.join(root, 'bibles')) };
  } catch (err) { return { error: err.message }; }
});
ipcMain.handle('backup-put', async (e, root, sub, name, bytes) => {
  if (!fromMain(e) || !(bytes instanceof Uint8Array)) return { error: 'not allowed' };
  try { const f = path.join(bkRoot(root), bkSub(sub), bkName(name)); if (!fs.existsSync(f)) { await fs.promises.writeFile(f + '.part', Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)); await fs.promises.rename(f + '.part', f); } return { ok: true }; }
  catch (err) { return { error: err.message }; }
});
ipcMain.handle('backup-pick', async e => {
  if (!fromMain(e)) return null;
  const r = await dialog.showOpenDialog(mainWin, { title: 'Pick a SanctuaryCue backup (library-date.json)', properties: ['openFile'], filters: [{ name: 'SanctuaryCue backup', extensions: ['json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const f = r.filePaths[0], root = path.dirname(f);
  try { const text = await fs.promises.readFile(f, 'utf8'); bkAllow(root); return { text, root, name: path.basename(f) }; } catch (err) { return { error: err.message }; }
});
ipcMain.handle('backup-get', async (e, root, sub, name) => {
  if (!fromMain(e)) return null;
  try { return new Uint8Array(await fs.promises.readFile(path.join(bkRoot(root), bkSub(sub), bkName(name)))); } catch { return null; }
});
ipcMain.handle('ew-read', async (e, bytes, name, filePath) => {
  if (!fromMain(e)) return { error: 'not allowed' };
  try { return await ew.readEwZip(bytes, name, filePath ? path.join(path.dirname(filePath), 'Resources') : null); }
  catch (err) { return { error: err.message }; }
});
ipcMain.handle('ew-library', async (e, pick) => {
  if (!fromMain(e)) return { error: 'not allowed' };
  let dir = ew.defaultLibraryDir();
  if (pick || !dir) {
    const r = await dialog.showOpenDialog(mainWin, { title: 'Find EasyWorship’s Songs.db (in Databases\\Data)', defaultPath: dir || app.getPath('documents'),
      filters: [{ name: 'EasyWorship song database', extensions: ['db'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    dir = path.dirname(r.filePaths[0]);
  }
  try { return await ew.readLibrary(dir); } catch (err) { return { error: err.message, dir }; }
});

/* ---------------- app lifecycle ---------------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => { if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); } sendOpenFiles(fileArgs(argv)); });
  app.whenReady().then(() => {
    loadCfg();
    youtubeEmbedReferer();
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'File', submenu: [{ role: 'quit' }] },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'togglefullscreen' }] }
    ]));
    createMain();
    sendOpenFiles(fileArgs(process.argv));
    mainWin.webContents.on('did-finish-load', () => { if (pendingOpen.length) mainWin.webContents.send('open-files'); });
    if (C.enabled) startRemote();
  });
  app.on('window-all-closed', () => app.quit());
}
