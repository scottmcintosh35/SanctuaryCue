// SanctuaryCue — desktop shell.
// Operator console on the main monitor. Output, Alternate output and Foldback each go
// full-screen on the display chosen in Displays (Auto = the next free external display).
// Optional phone remote: a small web server on the local network, protected by a PIN.
const { app, BrowserWindow, screen, shell, Menu, ipcMain, session, dialog, net, safeStorage } = require('electron');
const path = require('path');
const http = require('http');
const os = require('os');
const fs = require('fs');
const ew = require('./easyworship');

// Windows treats a window that other windows cover completely as hidden, and Chromium then stops drawing it. The screens,
// the Stream window (captured by OBS and recorded) and the Production window must keep drawing when covered.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

let mainWin = null;

/* ---------------- diagnostic log ---------------- */
// A plain text file to send when something goes wrong: start-up details, screens, crashes and errors.
// It never holds song words, the remote PIN or anything typed into the app.
const logFile = () => path.join(app.getPath('logs'), 'sanctuarycue.log');
let logOpen = false, logRecent = new Map(), logCount = 0, logMinute = 0;
function log(level, msg) {
  const text = String(msg == null ? '' : msg).replace(/\s+/g, ' ').trim().slice(0, 1500);
  const now = Date.now(), last = logRecent.get(text);
  if (last && now - last < 10000) return;          // the same message over and over
  logRecent.set(text, now); if (logRecent.size > 200) logRecent.clear();
  if (Math.floor(now / 60000) !== logMinute) { logMinute = Math.floor(now / 60000); logCount = 0; }
  if (++logCount > 120) return;                      // never flood the disk
  try {
    if (!logOpen) {
      fs.mkdirSync(path.dirname(logFile()), { recursive: true });
      const f = logFile();
      if (fs.existsSync(f) && fs.statSync(f).size > 2e6) fs.renameSync(f, f.replace(/\.log$/, '.old.log'));
      logOpen = true;
    }
    fs.appendFileSync(logFile(), `${new Date().toISOString()} ${String(level).toUpperCase().padEnd(5)} ${text}\n`);
  } catch {}
}
function systemSummary() {
  const ds = screen.getAllDisplays().map(d => `${d.size.width}x${d.size.height}@${d.scaleFactor}${d.id === screen.getPrimaryDisplay().id ? ' (main)' : ''}`).join(', ');
  return `SanctuaryCue ${app.getVersion()}${process.env.PORTABLE_EXECUTABLE_DIR ? ' portable' : ''} · Electron ${process.versions.electron} · Chrome ${process.versions.chrome} · Windows ${os.release()} ${process.arch} · ${Math.round(os.totalmem() / 1073741824)} GB · displays: ${ds} · ${gpuStatus()}`;
}
function gpuStatus() { try { const g = app.getGPUFeatureStatus(); return `graphics: compositing ${g.gpu_compositing}, video decode ${g.video_decode}`; } catch { return ''; } }
process.on('uncaughtExceptionMonitor', err => log('error', 'main: ' + (err && err.stack || err)));
process.on('unhandledRejection', err => log('error', 'main (promise): ' + (err && err.stack || err)));

/* ---------------- windows ---------------- */
const webPreferences = { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.js') };

function externalDisplays() {
  const primary = screen.getPrimaryDisplay();
  return screen.getAllDisplays().filter(d => d.id !== primary.id);
}

// Which display each screen goes to, as chosen in the Displays dialog.
// display: 'auto' | 'window' | a display id.  Sent by the console page.
let screensCfg = { output: { display: 'auto' }, alt: { enabled: false, display: 'auto' }, foldback: { enabled: true, display: 'auto' } };
const ROLE = { 'sanctuary-output': 'output', 'sanctuary-alt': 'alt', 'sanctuary-stage': 'foldback', 'sanctuary-stage2': 'foldback2' };
function targetFor(role) {
  const all = screen.getAllDisplays();
  const c = screensCfg[role] || { display: 'auto' };
  const d = String(c.display || 'auto');
  if (d === 'window') return null;
  if (d !== 'auto') return all.find(x => String(x.id) === d) || null;
  const used = (r) => r === 'output' || (screensCfg[r] && screensCfg[r].enabled);
  const taken = new Set(Object.keys(screensCfg).filter(used).map(r => String(screensCfg[r].display || 'auto')).filter(v => v !== 'auto' && v !== 'window'));
  const free = externalDisplays().filter(x => !taken.has(String(x.id)));
  const autoRoles = ['output', 'alt', 'foldback', 'foldback2'].filter(r => used(r) && String(screensCfg[r].display || 'auto') === 'auto');
  return free[autoRoles.indexOf(role)] || null;
}

function windowOptionsFor(frameName) {
  // Screens must keep rendering even when another window covers them.
  const base = { backgroundColor: '#000000', autoHideMenuBar: true, title: 'SanctuaryCue',
    icon: path.join(__dirname, 'app', 'icon.png'), webPreferences: { ...webPreferences, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } };
  if (frameName === 'sanctuary-stream') return { ...base, width: 1280, height: 720, useContentSize: true };   // exactly 16:9 inside, so captures and recordings have no edges
  if (frameName === 'sanctuary-prod') return { ...base, backgroundColor: '#15171c', width: 1440, height: 900, minWidth: 960, minHeight: 600 };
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
    log('error', `console page stopped (${d.reason}, code ${d.exitCode}): closing the screens and reloading`);
    for (const w of BrowserWindow.getAllWindows()) if (w !== mainWin && w !== ssWin && w !== ytWin && !w.isDestroyed()) w.close();
    setTimeout(() => { if (mainWin && !mainWin.isDestroyed()) mainWin.reload(); }, 600);
  });

  mainWin.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (/^https?:/i.test(url)) { shell.openExternal(url); return { action: 'deny' }; }
    if (['sanctuary-output', 'sanctuary-alt', 'sanctuary-stage', 'sanctuary-stage2', 'sanctuary-stream', 'sanctuary-prod'].includes(frameName)) {
      return { action: 'allow', overrideBrowserWindowOptions: windowOptionsFor(frameName) };
    }
    return { action: 'deny' };
  });
  // Dropped files must never navigate the console away.
  mainWin.webContents.on('will-navigate', e => e.preventDefault());
  // Screens stay on SanctuaryCue's page and open nothing else.
  mainWin.webContents.on('console-message', e => { if (e.level === 'error') log('error', `console: ${e.message} (${String(e.sourceId || '').split('/').pop()}:${e.lineNumber})`); });
  mainWin.webContents.on('did-create-window', (w, det) => {
    const name = ({ 'sanctuary-output': 'Output', 'sanctuary-alt': 'Alternate output', 'sanctuary-stage': 'Foldback', 'sanctuary-stage2': 'Foldback 2', 'sanctuary-stream': 'Stream overlay', 'sanctuary-prod': 'Production' })[det && det.frameName] || 'window';
    const b = w.getBounds(); log('info', `${name} opened at ${b.width}x${b.height}${w.isFullScreen() ? ' full screen' : ''}`);
    w.on('closed', () => log('info', `${name} closed`));
    if (det && det.frameName === 'sanctuary-stream') { streamWin = w; w.on('closed', () => { if (streamWin === w) streamWin = null; recClose('the Stream window was closed', 'stream'); }); }
    if (det && det.frameName === 'sanctuary-output') { outputWin = w; w.on('closed', () => { if (outputWin === w) outputWin = null; recClose('the Output was closed', 'output'); }); }
    w.webContents.on('console-message', e => { if (e.level === 'error') log('error', `${name}: ${e.message} (${String(e.sourceId || '').split('/').pop()}:${e.lineNumber})`); });
    const appPage = path.join(__dirname, 'app', 'index.html').replace(/\\/g, '/').toLowerCase();
    w.webContents.on('will-navigate', (e, url) => {
      let p = ''; try { p = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, '').toLowerCase(); } catch {}
      if (!url.startsWith('file:') || p !== appPage) e.preventDefault();
    });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // a screen that crashes on its own reloads and picks up the live slide again
    w.webContents.on('render-process-gone', (_e, d) => { if (d && d.reason !== 'clean-exit') log('error', `${name} stopped (${d.reason}): reloading it`); if (d && d.reason !== 'clean-exit' && !w.isDestroyed() && mainWin && !mainWin.webContents.isCrashed()) setTimeout(() => { if (!w.isDestroyed()) w.reload(); }, 400); });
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

  // Before closing, the console gets a few seconds to make a last backup of today's changes.
  mainWin.on('close', e => {
    if (closeOk || !mainWin || mainWin.webContents.isDestroyed()) return;
    e.preventDefault(); if (closeAsked) return; closeAsked = true;
    mainWin.webContents.send('closing');
    setTimeout(() => { closeOk = true; if (mainWin) mainWin.close(); }, 20000);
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
  C = { enabled: false, obs: false, api: false, port: 18080, pin: newPin(), ...C };
  saveCfg();
}
function saveCfg() { try { fs.writeFileSync(cfgPath(), JSON.stringify(C)); } catch {} }
function lanUrls() {
  return Object.values(os.networkInterfaces()).flat()
    .filter(a => a && a.family === 'IPv4' && !a.internal).map(a => `http://${a.address}:${C.port}`);
}

const failures = new Map();   // ip -> {n, until}: slow down PIN guessing
// The same small server also carries the OBS Browser Source overlay (/obs) and the control links for
// Stream Deck / Bitfocus Companion (/api/...). Each is switched on separately; all need the PIN.
let obsLive = null; const obsClients = new Set();
const API_CMDS = new Set(['next', 'prev', 'take', 'clear', 'clearText', 'clearBg', 'logo', 'bug', 'black', 'output', 'timer', 'notes', 'ticker',
  'notesUp', 'notesDown', 'hideMsg', 'msg', 'goto', 'item', 'audioPlay', 'audioStop', 'audioFade', 'nextItem', 'prevItem', 'altItem', 'altNext', 'altPrev', 'altMirror', 'lt', 'ltHide',
  'camPreview', 'camCut', 'camAuto', 'camBlack', 'camFreeze', 'camPrevious', 'camPreset', 'camScene', 'privacy', 'recStart', 'recStop']);
// The OBS Browser Source gets the app as one page: the stylesheet and scripts index.html lists are put inside it,
// so OBS needs nothing else from this server (and the PIN in the page's address covers everything).
function obsPage() {
  const app = path.join(__dirname, 'app');
  const read = rel => { const p = path.resolve(app, rel); if (!p.startsWith(app + path.sep)) throw new Error('outside the app: ' + rel); return fs.readFileSync(p, 'utf8'); };
  return fs.readFileSync(path.join(app, 'index.html'), 'utf8')
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => '<style>\n' + read(f) + '</style>')
    .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => '<script>\n' + read(f) + '</script>');
}
function syncServer() { if (C.enabled || C.obs || C.api) startRemote(); else stopRemote(); }
function startRemote() {
  if (server) return;
  server = http.createServer((req, res) => {
    const ip = req.socket.remoteAddress;
    const u = new URL(req.url, 'http://local');
    const isObs = u.pathname === '/obs' || u.pathname === '/obs/events', isApi = u.pathname.startsWith('/api/');
    if ((isObs && !C.obs) || (isApi && !C.api) || (!isObs && !isApi && !C.enabled)) { res.writeHead(404); return res.end('Switched off in SanctuaryCue'); }
    if (req.method === 'GET' && u.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(path.join(__dirname, 'app', 'remote.html')));
    }
    const f = failures.get(ip);
    if (f && f.until > Date.now()) { res.writeHead(429); return res.end('Too many attempts, wait a minute'); }
    if ((req.headers['x-pin'] || u.searchParams.get('pin')) !== C.pin) {
      const n = (f?.n || 0) + 1;
      failures.set(ip, { n, until: n >= 8 ? Date.now() + 60000 : 0 }); if (n === 3 || n === 8) log('warn', `phone remote: ${n} wrong PINs from ${ip}`);
      res.writeHead(401); return res.end('Wrong PIN');
    }
    failures.delete(ip);
    if (req.method === 'GET' && u.pathname === '/obs') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(obsPage());
    }
    if (req.method === 'GET' && u.pathname === '/obs/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 1500\n\n'); if (obsLive) res.write(`data: ${obsLive}\n\n`);
      obsClients.add(res); log('info', `OBS overlay connected from ${ip} (${obsClients.size} open)`);
      req.on('close', () => obsClients.delete(res));
      return;
    }
    if (isApi) {
      const cmd = decodeURIComponent(u.pathname.slice(5).replace(/\/+$/, ''));
      const reply = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(o)); };
      if (cmd === 'state') return reply(200, { service: remoteState.service, slide: remoteState.slide, next: remoteState.next, flags: remoteState.flags, timer: remoteState.timer });
      if (!API_CMDS.has(cmd)) return reply(404, { ok: false, error: 'unknown command', commands: [...API_CMDS, 'state'] });
      const q = Object.fromEntries(u.searchParams); delete q.pin;
      if (mainWin) mainWin.webContents.send('remote-cmd', { ...q, cmd, via: 'api' });
      return reply(200, { ok: true, cmd });
    }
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
  server.on('error', e => { log('error', `phone remote: ${e.code || ''} ${e.message}`);
    server = null;
    if (mainWin) mainWin.webContents.send('remote-error', e.code === 'EADDRINUSE' ? `port ${C.port} is already in use` : e.message);
  });
  server.listen(C.port, '0.0.0.0', () => log('info', `phone remote on, port ${C.port}`));
}
function stopRemote() { if (server) { for (const r of obsClients) r.end(); obsClients.clear(); server.close(); log('info', 'phone remote off'); } server = null; }
setInterval(() => { for (const r of obsClients) r.write(': ping\n\n'); }, 15000).unref();

const fromMain = e => mainWin && e.sender === mainWin.webContents;

/* --- Recording the Stream window (live video phase 4). The Stream window records its own picture with SanctuaryCue's
   sound mix (MediaRecorder) and sends the pieces here; they are written to Videos\SanctuaryCue Recordings. Only the
   main window can start and stop it, and only the Stream window can send pieces; the file name is chosen here. --- */
// Recording: the Stream window (the livestream's picture with the sound mix) and, if chosen, the Output (the room's
// picture) as a second file. Each window captures itself and sends its pieces here; each has its own file.
let streamWin = null, outputWin = null;
const recs = new Map();   // 'stream' | 'output' -> {file, out, bytes, since}
const recWins = () => ({ stream: streamWin, output: outputWin });
const recKind = e => Object.entries(recWins()).find(([, w]) => w && !w.isDestroyed() && e.sender === w.webContents)?.[0] || null;
const recFolder = () => process.env.SANCTUARYCUE_REC_DIR || path.join(app.getPath('videos'), 'SanctuaryCue Recordings');   // the tests record into a folder of their own
const recState = () => recs.size ? { on: true, file: path.basename([...recs.values()][0].file), files: [...recs.values()].map(r => path.basename(r.file)),
  bytes: [...recs.values()].reduce((a, r) => a + r.bytes, 0), since: Math.min(...[...recs.values()].map(r => r.since)) } : { on: false, last: lastRec };
let lastRec = null;
const recTell = () => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('rec-state', recState()); };
function recClose(why, kind = 'stream'){
  const r = recs.get(kind); if (!r) return; recs.delete(kind);
  r.out.end(() => { lastRec = { file: path.basename(r.file), bytes: r.bytes, secs: Math.round((Date.now() - r.since) / 1000), why: why || '' };
    log('info', `recording saved: ${path.basename(r.file)} (${Math.round(r.bytes / 1048576)} MB, ${lastRec.secs} s)${why ? ' · ' + why : ''}`); recTell();
    recToMp4(r.file); });
}
// With FFmpeg on this computer, the finished MKV is copied into an MP4 (no re-encoding: seconds, not minutes), which
// every editing program opens with its length known. The MKV is removed only once the MP4 is complete.
function recToMp4(file){
  const ff = findFfmpeg(); if (!ff || !/\.mkv$/i.test(file)) return;
  const mp4 = file.replace(/\.mkv$/i, '.mp4');
  require('child_process').execFile(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-c', 'copy', '-movflags', '+faststart', mp4], { windowsHide: true, timeout: 30 * 60000 }, err => {
    let ok = !err; try { ok = ok && fs.statSync(mp4).size > 1000; } catch { ok = false; }
    if (ok) { try { fs.unlinkSync(file); } catch {} if (lastRec && lastRec.file === path.basename(file)) lastRec = { ...lastRec, file: path.basename(mp4), mp4: true }; log('info', `recording copied to ${path.basename(mp4)}`); recTell(); }
    else { try { fs.unlinkSync(mp4); } catch {} log('warn', `recording kept as MKV (MP4 copy failed: ${err ? err.message.split('\n')[0] : 'empty'})`); }
  });
}
ipcMain.handle('rec-start', async (e, what) => {
  if (!fromMain(e)) return null;
  if (recs.size) return { ok: true, ...recState() };
  const kinds = what === 'both' ? ['stream', 'output'] : what === 'output' ? ['output'] : ['stream'];
  const name = { stream: 'the Stream window', output: 'the Output' }, notes = [];
  const d = new Date(), p2 = n => String(n).padStart(2, '0'), stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}`;
  for (const k of kinds) {
    const w = recWins()[k];
    if (!w || w.isDestroyed()) { notes.push(`open ${name[k]} first`); continue; }
    let r;   // started from here so the window may capture itself (it counts as a click in that window)
    try { r = await w.webContents.executeJavaScript('recBegin()', true); } catch (err) { r = { ok: false, error: String(err && err.message || err) }; }
    if (!r || !r.ok) { log('warn', `recording ${k} could not start: ` + (r && r.error)); notes.push(`${name[k]}: ${(r && r.error) || 'could not start'}`); continue; }
    fs.mkdirSync(recFolder(), { recursive: true });
    const file = path.join(recFolder(), `SanctuaryCue ${stamp}${k === 'output' ? ' Output' : ''}.${r.ext === 'mkv' ? 'mkv' : 'webm'}`);
    const rr = { file, out: fs.createWriteStream(file), bytes: 0, since: Date.now() }; recs.set(k, rr);
    rr.out.on('error', err => { log('error', 'recording: ' + err.message); recClose('could not write: ' + err.message, k); });
    log('info', `recording started: ${path.basename(file)} (${r.mime})`);
  }
  recTell();
  if (!recs.size) return { ok: false, error: 'Recording could not start: ' + notes.join('; ') };
  return { ok: true, ...recState(), note: notes.join('; ') };
});
ipcMain.on('rec-chunk', (e, bytes) => { const k = recKind(e), r = k && recs.get(k); if (!r || !(bytes instanceof Uint8Array)) return; r.out.write(Buffer.from(bytes)); r.bytes += bytes.length; });
ipcMain.on('rec-end', (e, why) => { const k = recKind(e); if (k) recClose(typeof why === 'string' ? why.slice(0, 200) : '', k); });
ipcMain.handle('rec-stop', async e => {
  if (!fromMain(e) || !recs.size) return recState();
  for (const k of [...recs.keys()]) { const w = recWins()[k];
    try { await w.webContents.executeJavaScript('recEnd()', true); } catch { recClose('', k); } }
  return recState();
});
ipcMain.handle('rec-state', e => fromMain(e) ? recState() : null);

/* --- Network cameras (RTSP, SRT, RTMP, HTTP): FFmpeg (the church's own copy, found like the audio converter's) reads
   the stream and turns it into JPEG pictures of the chosen size, which go to the windows showing the camera through
   the app's own messaging (no network port is opened). One FFmpeg per camera, started when a window shows it, stopped
   a few seconds after none does, restarted when the connection drops. Passwords are kept encrypted with Windows'
   protection (safeStorage) in netcam-secrets.json, never sent back to the pages and never written to the log. --- */
const netcams = new Map();   // id -> {cfg, proc, subs: Set<webContents>, state, error, buf, retry, tries, stopT, frames}
let netcamCfg = {};          // id -> {url, user, w, h, fps, transport} from the main window (no passwords)
const secretsFile = () => path.join(app.getPath('userData'), 'netcam-secrets.json');
let secrets = null;
const loadSecrets = () => secrets ||= (() => { try { return JSON.parse(fs.readFileSync(secretsFile(), 'utf8')); } catch { return {}; } })();
const getSecret = id => { const s = loadSecrets()[id]; if (!s || !safeStorage.isEncryptionAvailable()) return ''; try { return safeStorage.decryptString(Buffer.from(s, 'base64')); } catch { return ''; } };
const fromApp = e => /^file:\/\//i.test(e.sender.getURL());
const redact = (s, id) => { let t = String(s || '').replace(/(\w+:\/\/)[^/@\s]*@/g, '$1***@').replace(/(passphrase|password|pass|pwd)=[^&\s]*/gi, '$1=***');
  const p = id && getSecret(id); if (p) t = t.split(p).join('***'); return t; };
function netcamUrl(id){
  const c = netcamCfg[id]; if (!c) return null;
  const u = new URL(c.url), pass = getSecret(id);
  if (u.protocol === 'srt:') { if (pass) u.searchParams.set('passphrase', pass); if (!u.searchParams.has('mode')) u.searchParams.set('mode', 'caller'); }
  else if (c.user || pass) { u.username = encodeURIComponent(c.user || ''); u.password = encodeURIComponent(pass); }
  return u.toString();
}
function netcamTell(n){ const msg = { id: n.id, state: n.state, error: n.error };
  for (const wc of [...n.subs, mainWin && mainWin.webContents].filter(Boolean)) if (!wc.isDestroyed()) wc.send('netcam-state', msg); }
function netcamStart(n){
  clearTimeout(n.retry); n.retry = null;
  const ff = findFfmpeg(), c = netcamCfg[n.id];
  if (!ff) { n.state = 'error'; n.error = 'needs FFmpeg (see the Cameras window)'; return netcamTell(n); }
  if (!c) { n.state = 'error'; n.error = 'unknown camera'; return netcamTell(n); }
  let url; try { url = netcamUrl(n.id); } catch { n.state = 'error'; n.error = 'the address is not valid'; return netcamTell(n); }
  const w = Math.max(160, Math.min(3840, +c.w || 1280)), h = Math.max(90, Math.min(2160, +c.h || 720)), fps = Math.max(5, Math.min(60, +c.fps || 30));
  const rtsp = /^rtsps?:/i.test(url);
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', ...(rtsp ? ['-rtsp_transport', c.transport === 'udp' ? 'udp' : 'tcp', '-timeout', '5000000'] : ['-rw_timeout', '5000000']),
    '-fflags', 'nobuffer', '-flags', 'low_delay', '-threads', '2', '-i', url, '-an', '-filter_threads', '1', '-threads', '1',
    // two decoding threads and one picture-encoding thread: by default FFmpeg starts one encoder thread per core, which
    // took about 200 MB a camera on a 24-core PC; one thread takes about 45 MB and keeps up with 1080p at 30 fps
    '-vf', `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,fps=${fps}`, '-q:v', '5', '-f', 'mjpeg', 'pipe:1'];
  n.state = 'connecting'; n.error = ''; n.buf = Buffer.alloc(0); n.starts = (n.starts || 0) + 1; netcamTell(n);
  log('info', `network camera ${c.name || n.id}: connecting to ${redact(c.url, n.id)}`);
  const p = n.proc = require('child_process').spawn(ff, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let errText = '';
  p.stderr.on('data', d => { errText = (errText + d).slice(-600); });
  p.stdout.on('data', d => {
    n.buf = n.buf.length ? Buffer.concat([n.buf, d]) : d;
    for (;;) {   // whole JPEG pictures: from the start marker FFD8 to the end marker FFD9 (FFmpeg's pictures carry nothing else)
      const s = n.buf.indexOf(Buffer.from([0xff, 0xd8])); if (s < 0) { n.buf = Buffer.alloc(0); break; }
      const e = n.buf.indexOf(Buffer.from([0xff, 0xd9]), s + 2); if (e < 0) { if (s) n.buf = n.buf.subarray(s); break; }
      const frame = n.buf.subarray(s, e + 2); n.buf = n.buf.subarray(e + 2);
      if (n.state !== 'live') { n.state = 'live'; n.error = ''; n.tries = 0; netcamTell(n); log('info', `network camera ${c.name || n.id}: receiving`); }
      n.frames = (n.frames || 0) + 1;
      for (const wc of n.subs) if (!wc.isDestroyed()) wc.send('netcam-frame', n.id, new Uint8Array(frame));
    }
  });
  p.on('error', err => { errText = err.message; });
  p.on('exit', code => {
    if (n.proc !== p) return; n.proc = null;
    if (!n.subs.size) { n.state = 'off'; return; }
    const why = redact(errText.trim().split(/\r?\n/).pop() || `stopped (${code})`, n.id), was = n.state;
    n.state = 'error';
    n.error = /401|Unauthorized/i.test(why) ? 'the user name or password was refused'
      : /404|Not Found/i.test(why) ? 'the camera has no stream at that address (check the path after the port)'
      : was === 'live' ? 'the connection dropped: reconnecting'
      : /refused|timed out|Network is unreachable|No route|I\/O error|Connection setup/i.test(why) ? (/^srt:/i.test(c.url) ? 'no picture: the camera isn\'t sending, or the address or passphrase is wrong' : 'cannot reach the camera at that address')
      : /Invalid data|could not find codec|Unsupported/i.test(why) ? 'the camera sends a format FFmpeg can\'t read' : why.slice(0, 160);
    netcamTell(n); log('warn', `network camera ${c.name || n.id}: ${n.error} (${why.slice(0, 200)})`);
    n.tries = (n.tries || 0) + 1; n.retry = setTimeout(() => n.subs.size && netcamStart(n), Math.min(10000, 1500 * n.tries));
  });
}
function netcamStop(n){ clearTimeout(n.retry); n.retry = null; if (n.proc) { const p = n.proc; n.proc = null; try { p.kill(); } catch {} } n.state = 'off'; }
ipcMain.on('netcam-config', (e, list) => {
  if (!fromMain(e) || !Array.isArray(list)) return;
  const next = {}, prev = netcamCfg;
  for (const c of list.slice(0, 32)) if (c && typeof c.id === 'string' && /^(rtsps?|srt|rtmps?|https?|udp|rtp):\/\//i.test(String(c.url || '')))
    next[c.id] = { url: String(c.url).slice(0, 500), user: String(c.user || '').slice(0, 100), name: String(c.name || '').slice(0, 60), w: +c.w || 1280, h: +c.h || 720, fps: +c.fps || 30, transport: c.transport === 'udp' ? 'udp' : 'tcp' };
  netcamCfg = next;
  for (const [id, n] of netcams) if (JSON.stringify(prev[id]) !== JSON.stringify(next[id]) && n.subs.size) { netcamStop(n); netcamStart(n); }
});
ipcMain.handle('netcam-pass', (e, id, pass) => {
  if (!fromMain(e) || typeof id !== 'string') return false;
  const s = loadSecrets();
  if (!pass) delete s[id];
  else { if (!safeStorage.isEncryptionAvailable()) return false; s[id] = safeStorage.encryptString(String(pass).slice(0, 200)).toString('base64'); }
  fs.writeFileSync(secretsFile(), JSON.stringify(s));
  const n = netcams.get(id); if (n && (n.proc || n.retry)) { netcamStop(n); if (n.subs.size) netcamStart(n); }
  return true;
});
ipcMain.handle('netcam-has-pass', (e, id) => fromMain(e) && !!loadSecrets()[id]);
ipcMain.on('netcam-sub', (e, id, on) => {
  if (!fromApp(e) || typeof id !== 'string') return;
  let n = netcams.get(id); if (!n) { n = { id, subs: new Set(), state: 'off', error: '' }; netcams.set(id, n); }
  const wc = e.sender;
  if (on) { if (!n.subs.has(wc)) { n.subs.add(wc); wc.once('destroyed', () => { n.subs.delete(wc); netcamIdle(n); }); }
    clearTimeout(n.stopT); if (!n.proc && !n.retry) netcamStart(n); else wc.send('netcam-state', { id, state: n.state, error: n.error }); }
  else { n.subs.delete(wc); netcamIdle(n); }
});
function netcamIdle(n){ clearTimeout(n.stopT); if (!n.subs.size) n.stopT = setTimeout(() => { if (!n.subs.size) { netcamStop(n); log('info', `network camera ${(netcamCfg[n.id] || {}).name || n.id}: stopped (not shown)`); } }, 5000); }
app.on('before-quit', () => { for (const n of netcams.values()) { n.subs.clear(); netcamStop(n); } });
setInterval(() => { for (const n of netcams.values()) { n.fps = (n.frames || 0) - (n.f0 || 0); n.f0 = n.frames || 0; } }, 1000).unref();

// A dialog in the main window asked for from another window (e.g. the Production window): bring the main window in front
// of it, then give the focus back to that window when the dialog closes.
let raisedFrom = null;
ipcMain.on('raise-main', e => {
  if (!fromMain(e) || !mainWin) return;
  const f = BrowserWindow.getFocusedWindow(); raisedFrom = f && f !== mainWin ? f : null;
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show(); mainWin.moveTop(); mainWin.focus();
});
ipcMain.on('raise-back', e => {
  if (!fromMain(e)) return;
  const w = raisedFrom; raisedFrom = null;
  if (w && !w.isDestroyed()) { if (w.isMinimized()) w.restore(); w.moveTop(); w.focus(); }
});

// Diagnostics: each process's CPU and memory, the network cameras, the recording and the disk it goes to
ipcMain.handle('diag-info', async e => {
  if (!fromMain(e)) return null;
  const wins = new Map(BrowserWindow.getAllWindows().map(w => { try { return [w.webContents.getOSProcessId(), w.getTitle().replace(/^SanctuaryCue — /, '')]; } catch { return [0, '']; } }));
  const procs = app.getAppMetrics().map(p => ({ name: p.type === 'Browser' ? 'Main process' : p.type === 'GPU' ? 'Graphics (GPU process)' : p.type === 'Tab' ? (wins.get(p.pid) || 'Window') : (p.name || p.type),
    cpu: p.cpu.percentCPUUsage || 0, mem: (p.memory.workingSetSize || 0) * 1024 }));
  const ffs = [...netcams.values()].filter(n => n.proc).length;
  let recFree = 0; try { const st = await fs.promises.statfs(fs.existsSync(recFolder()) ? recFolder() : app.getPath('videos')); recFree = st.bavail * st.bsize; } catch {}
  return { summary: systemSummary().replace(/ · graphics:.*$/, ''), gpu: gpuStatus().replace(/^graphics: /, ''), cpus: os.cpus().length,
    cpu: procs.reduce((a, p) => a + p.cpu, 0), mem: procs.reduce((a, p) => a + p.mem, 0), freeMem: os.freemem(), totalMem: os.totalmem(),
    procs: [...procs, ...(ffs ? [{ name: `FFmpeg for network cameras (${ffs})`, cpu: 0, mem: 0, note: 'running (its own programs: see Task Manager for their use)' }] : [])].filter(p => p.cpu >= 0.05 || p.mem > 30e6 || p.note),
    netcams: [...netcams.values()].map(n => ({ id: n.id, state: n.state, error: n.error, fps: n.state === 'live' ? n.fps || 0 : 0, restarts: Math.max(0, (n.starts || 1) - 1), shownIn: n.subs.size })),
    rec: recState(), recFolder: recFolder(), recFree, ffmpeg: !!findFfmpeg() };
});
ipcMain.handle('rec-folder', e => { if (!fromMain(e)) return; fs.mkdirSync(recFolder(), { recursive: true }); shell.openPath(recFolder()); });
ipcMain.on('remote-state', (e, s) => { if (fromMain(e)) remoteState = s; });
const remoteInfo = () => ({ enabled: C.enabled, obs: C.obs, api: C.api, pin: C.pin, port: C.port, urls: lanUrls(), local: `http://127.0.0.1:${C.port}`, running: !!server, obsClients: obsClients.size });
ipcMain.handle('remote-info', () => remoteInfo());
ipcMain.handle('remote-enable', (e, on, which = 'enabled') => {
  if (!fromMain(e) || !['enabled', 'obs', 'api'].includes(which)) return null;
  C[which] = !!on; saveCfg(); syncServer();
  if (which === 'obs' && !on) { for (const r of obsClients) r.end(); obsClients.clear(); obsLive = null; } log('info', `${which === 'enabled' ? 'phone remote' : which === 'obs' ? 'OBS overlay' : 'control links'} ${on ? 'on' : 'off'}`);
  return remoteInfo();
});
ipcMain.on('obs-live', (e, s) => { if (!fromMain(e) || typeof s !== 'string') return; obsLive = s; for (const r of obsClients) r.write(`data: ${s}\n\n`); });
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
  const png = kind === 'png';
  const filters = kind === 'schedule' ? [{ name: 'SanctuaryCue schedule', extensions: ['sancue'] }] : png ? [{ name: 'PNG picture', extensions: ['png'] }] : kind === 'text' ? [{ name: 'Text', extensions: ['txt'] }] : [{ name: 'All files', extensions: ['*'] }];
  const r = await dialog.showSaveDialog(mainWin, { title: png ? 'Save picture' : kind === 'text' ? 'Save report' : 'Save schedule', defaultPath: path.join(app.getPath(png ? 'pictures' : 'documents'), String(name || 'schedule').replace(/[\\/:*?"<>|]/g, '_')), filters });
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
let closeOk = false, closeAsked = false;
ipcMain.on('close-ready', e => { if (!fromMain(e)) return; closeOk = true; if (mainWin) mainWin.close(); });
ipcMain.handle('backup-list', async (e, root) => {
  if (!fromMain(e)) return null;
  try { root = bkRoot(root); const out = [];
    for (const f of await fs.promises.readdir(root)) if (/^(library-\d{4}-\d\d-\d\d|before-restore-[\d-]+)\.json$/.test(f)) { const st = await fs.promises.stat(path.join(root, f)); out.push({ name: f, size: st.size, t: st.mtimeMs }); }
    return out.sort((a, b) => b.t - a.t);
  } catch (err) { return { error: err.message }; }
});
ipcMain.handle('backup-read', async (e, root, name) => {
  if (!fromMain(e)) return null;
  try { return { text: await fs.promises.readFile(path.join(bkRoot(root), bkName(name)), 'utf8'), root, name }; } catch (err) { return { error: err.message }; }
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

/* ---------------- diagnostic log: from the page, and for the user ---------------- */
ipcMain.on('log', (e, level, msg) => { if (fromMain(e) && ['info', 'warn', 'error'].includes(level)) log(level, msg); });
ipcMain.handle('log-open', e => { if (!fromMain(e)) return; log('info', 'log folder opened'); shell.showItemInFolder(logFile()); });
ipcMain.handle('log-save', async e => {
  if (!fromMain(e)) return null;
  const day = new Date().toISOString().slice(0, 10);
  const r = await dialog.showSaveDialog(mainWin, { title: 'Save the diagnostic log', defaultPath: path.join(app.getPath('documents'), `SanctuaryCue log ${day}.txt`), filters: [{ name: 'Text', extensions: ['txt'] }] });
  if (r.canceled || !r.filePath) return { canceled: true };
  let text = `${systemSummary()}\nSaved ${new Date().toString()}\n\n`;
  for (const f of [logFile().replace(/\.log$/, '.old.log'), logFile()]) { try { text += fs.readFileSync(f, 'utf8'); } catch {} }
  fs.writeFileSync(r.filePath, text); return { path: r.filePath };
});

/* ---------------- automatic updates ---------------- */
// Looks on GitHub for a newer version and downloads it in the background. It never restarts by itself:
// the new version installs when SanctuaryCue closes, or straight away if the operator clicks Restart.
// The portable copy can't replace itself, so it only says that a new version is out.
const PORTABLE = !!process.env.PORTABLE_EXECUTABLE_DIR;
let updater = null, upd = { state: 'idle' };
function sendUpd(patch) { upd = { ...upd, ...patch }; if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('update-state', updState()); }
const updState = () => ({ ...upd, current: app.getVersion(), portable: PORTABLE, packaged: app.isPackaged });
function getUpdater() {
  if (updater || !app.isPackaged) return updater;
  try { updater = require('electron-updater').autoUpdater; } catch (err) { log('error', 'updater: ' + err.message); return null; }
  updater.autoDownload = !PORTABLE; updater.autoInstallOnAppQuit = !PORTABLE; updater.allowPrerelease = false; updater.allowDowngrade = false; updater.disableWebInstaller = true;
  updater.logger = { info: m => log('info', 'update: ' + m), warn: m => log('warn', 'update: ' + m), error: m => log('error', 'update: ' + m), debug: () => {} };
  updater.on('checking-for-update', () => sendUpd({ state: 'checking', error: '' }));
  updater.on('update-available', i => sendUpd({ state: PORTABLE ? 'portable' : 'downloading', latest: i.version, percent: 0 }));
  updater.on('update-not-available', () => sendUpd({ state: 'none', checked: Date.now() }));
  updater.on('download-progress', p => sendUpd({ state: 'downloading', percent: Math.round(p.percent || 0) }));
  updater.on('update-downloaded', i => sendUpd({ state: 'ready', latest: i.version }));
  updater.on('error', err => sendUpd({ state: 'error', error: String(err && err.message || err).split('\n')[0].slice(0, 200) }));
  return updater;
}
ipcMain.handle('update-check', async e => {
  if (!fromMain(e)) return null;
  if (['checking', 'downloading', 'ready'].includes(upd.state)) return updState();
  const u = getUpdater(); if (!u) return updState();
  try { await u.checkForUpdates(); } catch (err) { sendUpd({ state: 'error', error: String(err.message || err).split('\n')[0].slice(0, 200) }); }
  return updState();
});
ipcMain.handle('update-state', e => fromMain(e) ? updState() : null);
ipcMain.handle('update-install', e => {
  if (!fromMain(e) || upd.state !== 'ready' || !updater) return false;
  log('info', `restarting to install ${upd.latest}`); closeOk = true;
  setTimeout(() => updater.quitAndInstall(true, true), 300); return true;
});

/* ---------------- app lifecycle ---------------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => { if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); } sendOpenFiles(fileArgs(argv)); });
  app.whenReady().then(() => {
    // Cameras: only SanctuaryCue's own pages (file://) may open a camera or microphone; web pages shown inside it
    // (a YouTube player, for instance) may not. Other permissions are left as they were.
    const appPage = u => /^file:\/\//i.test(u || '');
    session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => cb(perm !== 'media' || appPage((details && details.requestingUrl) || wc.getURL())));
    // the Stream window may capture its own picture for a recording; nothing else may capture the screen
    session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
      const ok = req.frame && [streamWin, outputWin].some(w => w && !w.isDestroyed() && req.frame === w.webContents.mainFrame);   // a recording window capturing itself, nothing else
      if (ok) cb({ video: req.frame }); else cb({});
    });
    session.defaultSession.setPermissionCheckHandler((wc, perm, origin, details) => perm !== 'media' || appPage((details && details.requestingUrl) || origin) || origin === 'file:///');
    log('info', '---- started: ' + systemSummary().replace(/ · graphics:.*$/, ''));
    setTimeout(() => log('info', gpuStatus()), 8000);   // the graphics process is only ready after a few seconds
    screen.on('display-added', (_e, d) => log('info', `display connected: ${d.size.width}x${d.size.height}`));
    screen.on('display-removed', (_e, d) => log('warn', `display disconnected: ${d.size.width}x${d.size.height}`));
    app.on('child-process-gone', (_e, d) => { if (d && d.reason !== 'clean-exit') log('error', `${d.type} process stopped (${d.reason}, code ${d.exitCode})`); });
    app.on('before-quit', () => log('info', 'closing'));
    loadCfg();
    youtubeEmbedReferer();
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'File', submenu: [{ role: 'quit' }] },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'togglefullscreen' }] }
    ]));
    createMain();
    sendOpenFiles(fileArgs(process.argv));
    mainWin.webContents.on('did-finish-load', () => { if (pendingOpen.length) mainWin.webContents.send('open-files'); });
    syncServer();
  });
  app.on('window-all-closed', () => app.quit());
}
