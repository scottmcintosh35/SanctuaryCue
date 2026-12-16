// Windows and displays: the operator console on the main monitor; Output, Alternate output and Foldback each go
// full-screen on the display chosen in Displays (Auto = the next free external display); the Stream and Production
// windows; raising the console for its dialogs; identifying displays.
const { app, BrowserWindow, screen, shell, Menu, powerMonitor } = require('electron');
const path = require('path');
const ctx = require('./context');
const ipc = require('./ipc');
const { log } = require('./log');
const plan = require('./display-plan');

const ROOT = path.join(__dirname, '..');
const ICON = path.join(ROOT, 'app', 'icon.png');
const webPreferences = { contextIsolation: true, sandbox: true, preload: path.join(ROOT, 'preload.js') };
const SCREEN_FRAMES = ['sanctuary-output', 'sanctuary-alt', 'sanctuary-stage', 'sanctuary-stage2', 'sanctuary-stream', 'sanctuary-prod'];

// Which display each screen goes to, as chosen in the Displays dialog.
// display: 'auto' | 'window' | a display id.  Sent by the console page.
let screensCfg = { output: { display: 'auto' }, alt: { enabled: false, display: 'auto' }, foldback: { enabled: true, display: 'auto' } };
const ROLE = { 'sanctuary-output': 'output', 'sanctuary-alt': 'alt', 'sanctuary-stage': 'foldback', 'sanctuary-stage2': 'foldback2' };
// The role each screen window has for IPC (context.js): what it may ask the shell for.
const FRAME_ROLE = { ...ROLE, 'sanctuary-stream': 'stream', 'sanctuary-prod': 'prod' };
const targetFor = role => plan.targetFor(role, screensCfg, screen.getAllDisplays(), screen.getPrimaryDisplay().id);

// Open screen windows by role, so they can be put back where they belong when displays change.
const screenWins = new Map();
// A display was connected, unplugged or changed resolution, or the computer woke up: each screen goes to the display
// it belongs on now, full screen; one whose display is gone becomes a window instead of covering the console.
// Returns what moved, for the log and the operator.
function placeScreens(why) {
  const displays = screen.getAllDisplays(), primary = screen.getPrimaryDisplay().id, moved = [];
  for (const [role, w] of screenWins) {
    if (!w || w.isDestroyed()) { screenWins.delete(role); continue; }
    const p = plan.planScreen(role, { bounds: w.getBounds(), fullScreen: w.isFullScreen() }, screensCfg, displays, primary);
    try {
      if (p.action === 'fullscreen') { if (w.isFullScreen()) w.setFullScreen(false); w.setBounds(p.display.bounds); w.setFullScreen(true); moved.push(`${NAMES[role]} back on its display`); }
      else if (p.action === 'window') { w.setFullScreen(false); w.setBounds(plan.windowBounds(displays, primary)); moved.push(`${NAMES[role]} shown as a window (${p.reason})`); }
    } catch (e) { log('warn', `displays: ${NAMES[role]} could not be moved: ${e.message}`); }
  }
  log('info', `displays ${why}: ${displays.length} connected${moved.length ? '; ' + moved.join('; ') : ''}`);
  if (moved.length) ctx.toMain('displays-changed', moved.join(' · '));
  return moved;
}
const NAMES = { output: 'Output', alt: 'Alternate output', foldback: 'Foldback', foldback2: 'Foldback 2' };
let placeTimer = null;
// displays settle over a second or two after a change (Windows renumbers and moves windows itself first)
const placeSoon = (why, ms = 1500) => { clearTimeout(placeTimer); placeTimer = setTimeout(() => placeScreens(why), ms); };
function watchDisplays() {
  screen.on('display-added', () => placeSoon('changed (one connected)'));
  screen.on('display-removed', () => placeSoon('changed (one unplugged)', 800));
  screen.on('display-metrics-changed', (_e, _d, changed) => { if (changed.includes('bounds') || changed.includes('scaleFactor')) placeSoon('changed (resolution or position)'); });
  powerMonitor.on('resume', () => { log('info', 'the computer woke up'); placeSoon('checked after waking up', 3000); });
  powerMonitor.on('suspend', () => log('info', 'the computer is going to sleep'));
}

function windowOptionsFor(frameName) {
  // Screens must keep rendering even when another window covers them.
  const base = { backgroundColor: '#000000', autoHideMenuBar: true, title: 'SanctuaryCue',
    icon: ICON, webPreferences: { ...webPreferences, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } };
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
  const mainWin = ctx.mainWin = new BrowserWindow({
    width: 1500, height: 920, minWidth: 1100, minHeight: 650,
    backgroundColor: '#121417', title: 'SanctuaryCue', autoHideMenuBar: true,
    icon: ICON, webPreferences
  });
  ctx.registerWindow(mainWin, 'main');
  mainWin.maximize();
  mainWin.loadFile(path.join(ROOT, 'app', 'index.html'));
  // If the console page crashes, close the screens and reload it: the page offers to go back to the slide it was on.
  mainWin.webContents.on('render-process-gone', (_e, d) => {
    if (!d || d.reason === 'clean-exit') return;
    log('error', `console page stopped (${d.reason}, code ${d.exitCode}): closing the screens and reloading`);
    for (const w of BrowserWindow.getAllWindows()) if (w !== mainWin && w !== ctx.ssWin && w !== ctx.ytWin && !w.isDestroyed()) w.close();
    setTimeout(() => { if (ctx.alive(ctx.mainWin)) ctx.mainWin.reload(); }, 600);
  });

  mainWin.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (/^https?:/i.test(url)) { shell.openExternal(url); return { action: 'deny' }; }
    if (SCREEN_FRAMES.includes(frameName)) return { action: 'allow', overrideBrowserWindowOptions: windowOptionsFor(frameName) };
    return { action: 'deny' };
  });
  // Dropped files must never navigate the console away.
  mainWin.webContents.on('will-navigate', e => e.preventDefault());
  mainWin.webContents.on('console-message', e => { if (e.level === 'error') log('error', `console: ${e.message} (${String(e.sourceId || '').split('/').pop()}:${e.lineNumber})`); });
  // Screens stay on SanctuaryCue's page and open nothing else.
  mainWin.webContents.on('did-create-window', (w, det) => {
    const frame = det && det.frameName;
    const name = ({ 'sanctuary-output': 'Output', 'sanctuary-alt': 'Alternate output', 'sanctuary-stage': 'Foldback', 'sanctuary-stage2': 'Foldback 2', 'sanctuary-stream': 'Stream overlay', 'sanctuary-prod': 'Production' })[frame] || 'window';
    const role = FRAME_ROLE[frame]; if (role) ctx.registerWindow(w, role);
    if (ROLE[frame]) { const r = ROLE[frame]; screenWins.set(r, w); w.on('closed', () => { if (screenWins.get(r) === w) screenWins.delete(r); }); }
    // a screen that stops responding (its page stuck) is reloaded after 15 s; it picks up the live slide again
    let stuck = null;
    w.on('unresponsive', () => { log('warn', `${name} is not responding`); clearTimeout(stuck);
      stuck = setTimeout(() => { if (w.isDestroyed()) return;
        // only when it has a process of its own: a screen sharing the console's process is never crashed (that would stop the console too)
        const own = !ctx.mainWin || w.webContents.getOSProcessId() !== ctx.mainWin.webContents.getOSProcessId();
        if (own) { log('error', `${name} did not respond for 15 s: reloading it`); w.webContents.forcefullyCrashRenderer(); }
        else log('error', `${name} did not respond for 15 s (it shares the console's process, so it is left as it is)`); }, 15000); });
    w.on('responsive', () => { if (stuck) { clearTimeout(stuck); stuck = null; log('info', `${name} is responding again`); } });
    const b = w.getBounds(); log('info', `${name} opened at ${b.width}x${b.height}${w.isFullScreen() ? ' full screen' : ''}`);
    w.on('closed', () => log('info', `${name} closed`));
    const rec = () => require('./recording');
    if (frame === 'sanctuary-stream') { ctx.streamWin = w; w.on('closed', () => { if (ctx.streamWin === w) ctx.streamWin = null; rec().recClose('the Stream window was closed', 'stream'); }); }
    if (frame === 'sanctuary-output') { ctx.outputWin = w; w.on('closed', () => { if (ctx.outputWin === w) ctx.outputWin = null; rec().recClose('the Output was closed', 'output'); }); }
    w.webContents.on('console-message', e => { if (e.level === 'error') log('error', `${name}: ${e.message} (${String(e.sourceId || '').split('/').pop()}:${e.lineNumber})`); });
    w.webContents.on('will-navigate', (e, url) => { if (!ctx.isAppPage(url)) e.preventDefault(); });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // a screen that crashes on its own reloads and picks up the live slide again
    w.webContents.on('render-process-gone', (_e, d) => { if (d && d.reason !== 'clean-exit') log('error', `${name} stopped (${d.reason}): reloading it`); if (d && d.reason !== 'clean-exit' && !w.isDestroyed() && ctx.mainWin && !ctx.mainWin.webContents.isCrashed()) setTimeout(() => { if (!w.isDestroyed()) w.reload(); }, 400); });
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
    if (ctx.closeOk || !ctx.mainWin || mainWin.webContents.isDestroyed()) return;
    e.preventDefault(); if (ctx.closeAsked) return; ctx.closeAsked = true;
    mainWin.webContents.send('closing');
    setTimeout(() => { ctx.closeOk = true; if (ctx.mainWin) ctx.mainWin.close(); }, 20000);
  });
  // Closing the operator console quits everything (output windows included).
  mainWin.on('closed', () => { ctx.mainWin = null; app.quit(); });
  return mainWin;
}

function register() {
  // A dialog in the main window asked for from another window (e.g. the Production window): bring the main window in
  // front of it, then give the focus back to that window when the dialog closes.
  let raisedFrom = null;
  ipc.on('raise-main', 'main', () => {
    const mainWin = ctx.mainWin; if (!mainWin) return;
    const f = BrowserWindow.getFocusedWindow(); raisedFrom = f && f !== mainWin ? f : null;
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show(); mainWin.moveTop(); mainWin.focus();
  });
  ipc.on('raise-back', 'main', () => {
    const w = raisedFrom; raisedFrom = null;
    if (w && !w.isDestroyed()) { if (w.isMinimized()) w.restore(); w.moveTop(); w.focus(); }
  });
  ipc.on('screens-config', 'main', (_e, c) => { if (c && typeof c === 'object') screensCfg = c; });
  ipc.handle('displays', 'app', () => {
    const primary = screen.getPrimaryDisplay();
    return screen.getAllDisplays().map((d, i) => ({ id: String(d.id), n: i + 1, primary: d.id === primary.id,
      label: d.label || '', width: Math.round(d.bounds.width * d.scaleFactor), height: Math.round(d.bounds.height * d.scaleFactor) }));
  });
  // Show a big number on every display for a few seconds so people can tell them apart.
  ipc.handle('identify-displays', 'main', () => {
    screen.getAllDisplays().forEach((d, i) => {
      const w = new BrowserWindow({ x: d.bounds.x + 40, y: d.bounds.y + 40, width: 360, height: 260, frame: false, alwaysOnTop: true,
        skipTaskbar: true, focusable: false, resizable: false, backgroundColor: '#e8a33d', show: false, webPreferences: { sandbox: true, contextIsolation: true } });
      const html = `<body style="margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;font-family:Segoe UI,Arial;color:#1a1206;background:#e8a33d"><div style="font-size:150px;font-weight:700;line-height:1">${i + 1}</div><div style="font-size:22px">${d.id === screen.getPrimaryDisplay().id ? 'Main display' : 'Display ' + (i + 1)}</div></body>`;
      w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).then(() => w.showInactive());
      setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 3500);
    });
  });
  // The console has made its last backup: it may close now.
  ipc.on('close-ready', 'main', () => { ctx.closeOk = true; if (ctx.mainWin) ctx.mainWin.close(); });
}
module.exports = { createMain, register, watchDisplays, placeScreens, ICON, ROOT };
