// Windows and displays: the operator console on the main monitor; Output, Alternate output and Foldback each go
// full-screen on the display chosen in Displays (Auto = the next free external display); the Stream and Production
// windows; raising the console for its dialogs; identifying displays.
// 1.37: where each screen goes comes from the Display Manager (display-manager.js: named displays, assignments,
// groups). The church's own outputs are windows the main process creates, each in its own renderer process, so one
// that stops responding is reloaded on its own without touching the console. An output shown on a group of displays
// gets a copy window on each further display.
const { app, BrowserWindow, screen, shell, Menu, powerMonitor } = require('electron');
const path = require('path');
const ctx = require('./context');
const ipc = require('./ipc');
const { log } = require('./log');
const plan = require('./display-plan');
const dm = require('./display-manager');

const ROOT = path.join(__dirname, '..');
const ICON = path.join(ROOT, 'app', 'icon.png');
const webPreferences = { contextIsolation: true, sandbox: true, preload: path.join(ROOT, 'preload.js') };
const SCREEN_FRAMES = ['sanctuary-output', 'sanctuary-alt', 'sanctuary-stage', 'sanctuary-stage2', 'sanctuary-stream', 'sanctuary-prod'];

const ROLE = { 'sanctuary-output': 'output', 'sanctuary-alt': 'alt', 'sanctuary-stage': 'foldback', 'sanctuary-stage2': 'foldback2' };
// The role each screen window has for IPC (context.js): what it may ask the shell for.
const FRAME_ROLE = { ...ROLE, 'sanctuary-stream': 'stream', 'sanctuary-prod': 'prod' };
const ROLE_OUT = { output: 'main', alt: 'alt', foldback: 'fb1', foldback2: 'fb2' };
const OUT_ROLE = Object.fromEntries(Object.entries(ROLE_OUT).map(([r, id]) => [id, r]));
// The display a screen belongs on now, or null (a window).
const targetFor = role => { const r = dm.resolveAll().res[ROLE_OUT[role]]; return r && r.state === 'display' ? r.displays[0] : null; };

// Open screen windows by role, so they can be put back where they belong when displays change.
const screenWins = new Map();
// A display was connected, unplugged or changed resolution, or the computer woke up: each screen goes to the display
// it belongs on now, full screen; one whose display is gone becomes a window instead of covering the console.
// Returns what moved, for the log and the operator.
function placeScreens(why) {
  const displays = screen.getAllDisplays(), primary = screen.getPrimaryDisplay().id, moved = [], notes = [];
  const { res } = dm.resolveAll();
  // one window: to its display (full screen), or a window; hidden while its display is missing if it asks for that
  const place = (w, name, r, hideWhenMissing) => {
    const target = r && r.state === 'display' ? r.displays[0] : null;
    const away = r && (r.state === 'missing' || r.state === 'ambiguous');
    if (away && hideWhenMissing) { if (w.isVisible()) { w.hide(); moved.push(`${name} hidden (${r.reason})`); } return; }
    const p = plan.planTo({ bounds: w.getBounds(), fullScreen: w.isFullScreen() }, target, displays, primary);
    if (p.action === 'fullscreen') { if (w.isFullScreen()) w.setFullScreen(false); w.setBounds(p.display.bounds); w.setFullScreen(true); moved.push(`${name} back on its display`); }
    else if (p.action === 'window') { w.setFullScreen(false); w.setBounds(plan.windowBounds(displays, primary)); moved.push(`${name} shown as a window (${p.reason})`); }
    if (!w.isVisible()) { w.showInactive(); if (p.action === 'keep') moved.push(`${name} shown again`); }
  };
  for (const [role, w] of screenWins) {
    if (!w || w.isDestroyed()) { screenWins.delete(role); continue; }
    const id = ROLE_OUT[role], r = res[id];
    try { place(w, NAMES[role], r, false); } catch (e) { log('warn', `displays: ${NAMES[role]} could not be moved: ${e.message}`); }
    copiesFor(id, r);
    if (r && r.state === 'ambiguous') notes.push(`${dm.nameOf(id)}: not sure which display is its display (Display Manager → confirm)`);
  }
  for (const [id, w] of outWins) {
    if (!w || w.isDestroyed()) { outWins.delete(id); continue; }
    const c = dm.custom(id), r = res[id], name = dm.nameOf(id);
    if (!c || !c.enabled || (r && r.state === 'none')) { closeGently(w); continue; }
    try { place(w, name, r, c.onMissing === 'hide'); } catch (e) { log('warn', `displays: ${name} could not be moved: ${e.message}`); }
    copiesFor(id, r);
    if (r && r.state === 'ambiguous') notes.push(`${name}: not sure which display is its display (Display Manager → confirm)`);
  }
  log('info', `displays ${why}: ${displays.length} connected${moved.length ? '; ' + moved.join('; ') : ''}`);
  if (moved.length || notes.length) ctx.toMain('displays-changed', [...moved, ...notes].join(' · '));
  outputsChanged();
  return moved;
}
const NAMES = { output: 'Output', alt: 'Alternate output', foldback: 'Foldback', foldback2: 'Foldback 2' };

/* ---- the church's own outputs (1.37): one window each, created here, each in its own process ---- */
const outWins = new Map();    // output id -> its window
const copyWins = new Map();   // output id -> copy windows on the further displays of its group
const openOutputIds = () => [...[...screenWins.keys()].map(r => ROLE_OUT[r]), ...outWins.keys()];
let changedT = null;
// the console keeps its ▶ Screens button and the Display Manager's lights current from this
function outputsChanged() { clearTimeout(changedT); changedT = setTimeout(() => ctx.toMain('outputs-state', { open: [...outWins.keys()].filter(id => alive(outWins.get(id))) }), 150); }
const alive = w => !!(w && !w.isDestroyed());
function outputWindow(id, display, copy) {
  const c = dm.custom(id), size = c && c.size;
  const opts = { ...windowOptionsFor('sanctuary-out'), show: false, title: 'SanctuaryCue — ' + dm.nameOf(id) };
  if (display) Object.assign(opts, { x: display.bounds.x, y: display.bounds.y, width: display.bounds.width, height: display.bounds.height, frame: false, fullscreen: true });
  else if (size) Object.assign(opts, { width: size.w, height: size.h, useContentSize: true });   // a custom size: exactly that inside, for capturing it
  const w = new BrowserWindow(opts);
  ctx.registerWindow(w, 'screen');
  hookScreen(w, `${dm.nameOf(id)}${copy ? ' (copy)' : ''}`, true);
  w.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { view: 'out', id, ...(copy ? { copy: '1' } : {}) } });
  return w;
}
// Opens one of the church's own outputs (or brings it to the front; reopen: close it and open it again).
function openOutput(id, reopen) {
  const c = dm.custom(id); if (!c || !c.enabled) return false;
  const have = outWins.get(id);
  if (alive(have) && !reopen) { if (have.isVisible()) have.moveTop(); return true; }
  if (alive(have)) { outWins.delete(id); closeCopies(id); closeGently(have); }
  const r = dm.resolveAll().res[id];
  if (r && r.state === 'none') return false;
  const d = r && r.state === 'display' ? r.displays[0] : null;
  const w = outputWindow(id, d, false);
  outWins.set(id, w);
  const away = r && (r.state === 'missing' || r.state === 'ambiguous') && c.onMissing === 'hide';
  w.once('ready-to-show', () => { if (!w.isDestroyed() && !away) w.showInactive(); });
  // (a window closed after it was replaced by a new one leaves the new one's copies alone)
  w.on('closed', () => { if (outWins.get(id) === w) { outWins.delete(id); closeCopies(id); } outputsChanged(); });
  copiesFor(id, r);
  outputsChanged();
  return true;
}
function closeOutput(id) { closeGently(outWins.get(id)); closeCopies(id); }
function closeCopies(id) { for (const w of copyWins.get(id) || []) closeGently(w); copyWins.delete(id); }
// Closes a window that runs in its own process, letting its page stop its cameras first, as a window in the console's
// process does when it closes, instead of the process ending with a camera still open. (Chromium's video capture
// service crashed now and then in the e2e tests with the simulated camera, also on 1.36.0 without these windows; a
// crash stops every window's cameras.) A page that doesn't answer is closed after 0.8 s anyway.
function closeGently(w) {
  if (!alive(w)) return;
  let done = false; const go = () => { if (done) return; done = true; if (alive(w)) w.close(); };
  w.webContents.executeJavaScript('typeof camReleaseAll === "function" && camReleaseAll()', true).then(() => setTimeout(go, 250), go);
  setTimeout(go, 800);
}
// A copy window on every further display of the output's group, while the output itself is open.
function copiesFor(id, r) {
  const role = OUT_ROLE[id], mainOpen = role ? alive(screenWins.get(role)) : alive(outWins.get(id));
  const want = mainOpen && r && r.state === 'display' ? r.displays.slice(1) : [];
  const have = (copyWins.get(id) || []).filter(alive);
  while (have.length > want.length) closeGently(have.pop());
  want.forEach((d, i) => {
    let w = have[i];
    if (!w) { w = outputWindow(id, d, true); have[i] = w; w.once('ready-to-show', () => { if (!w.isDestroyed()) w.showInactive(); }); }
    else { const p = plan.planTo({ bounds: w.getBounds(), fullScreen: w.isFullScreen() }, d, screen.getAllDisplays(), screen.getPrimaryDisplay().id);
      if (p.action === 'fullscreen') { if (w.isFullScreen()) w.setFullScreen(false); w.setBounds(d.bounds); w.setFullScreen(true); } }
  });
  if (have.length) copyWins.set(id, have); else copyWins.delete(id);
}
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

// What every screen window gets: logging, staying on SanctuaryCue's page, and recovery. `created`: a window this
// process made (the church's own outputs and copies), as opposed to one the console opened.
function hookScreen(w, name, created) {
  // a screen that stops responding (its page stuck) is reloaded after 15 s; it picks up the live slide again
  let stuck = null;
  w.on('unresponsive', () => { log('warn', `${name} is not responding`); clearTimeout(stuck);
    stuck = setTimeout(() => { if (w.isDestroyed()) return;
      // only when it has a process of its own: a screen sharing the console's process is never crashed (that would stop the console too)
      const own = !ctx.mainWin || w.webContents.getOSProcessId() !== ctx.mainWin.webContents.getOSProcessId();
      if (own) { log('error', `${name} did not respond for 15 s: reloading it`); w.webContents.forcefullyCrashRenderer(); }
      else log('error', `${name} did not respond for 15 s (it shares the console's process, so it is left as it is)`); }, 15000); });
  w.on('responsive', () => { if (stuck) { clearTimeout(stuck); stuck = null; log('info', `${name} is responding again`); } });
  const opened = () => { if (w.isDestroyed()) return; const b = w.getBounds(); log('info', `${name} opened at ${b.width}x${b.height}${w.isFullScreen() ? ' full screen' : ''}${created ? ' (its own process)' : ''}`); };
  if (created) w.once('ready-to-show', opened); else opened();
  w.on('closed', () => { clearTimeout(stuck); log('info', `${name} closed`); });
  w.webContents.on('console-message', e => { if (e.level === 'error') log('error', `${name}: ${e.message} (${String(e.sourceId || '').split('/').pop()}:${e.lineNumber})`); });
  w.webContents.on('will-navigate', (e, url) => { if (!ctx.isAppPage(url)) e.preventDefault(); });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // a screen that crashes on its own reloads and picks up the live slide again (black until it has it: nothing from
  // before the crash is shown, and Privacy Lock is applied before the first slide is drawn)
  w.webContents.on('render-process-gone', (_e, d) => { if (d && d.reason !== 'clean-exit') log('error', `${name} stopped (${d.reason}): reloading it`); if (d && d.reason !== 'clean-exit' && !w.isDestroyed() && ctx.mainWin && !ctx.mainWin.webContents.isCrashed()) setTimeout(() => { if (!w.isDestroyed()) w.reload(); }, 400); });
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
  dm.init();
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
    if (ROLE[frame]) { const r = ROLE[frame]; screenWins.set(r, w); w.on('closed', () => { if (screenWins.get(r) === w) screenWins.delete(r); closeCopies(ROLE_OUT[r]); });
      setTimeout(() => { if (!w.isDestroyed()) copiesFor(ROLE_OUT[r], dm.resolveAll().res[ROLE_OUT[r]]); }, 500); }
    hookScreen(w, name, false);
    const rec = () => require('./recording');
    if (frame === 'sanctuary-stream') { ctx.streamWin = w; w.on('closed', () => { if (ctx.streamWin === w) ctx.streamWin = null; rec().recClose('the Stream window was closed', 'stream'); }); }
    if (frame === 'sanctuary-output') { ctx.outputWin = w; w.on('closed', () => { if (ctx.outputWin === w) ctx.outputWin = null; rec().recClose('the Output was closed', 'output'); }); }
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
  dm.setOpenIds(openOutputIds);
  ipc.on('screens-config', 'main', (_e, c) => dm.setScreens(c));
  // the church's own outputs (1.37): their list, and opening and closing their windows
  ipc.on('outputs-config', 'main', (_e, list) => {
    dm.setOutputs(list);
    for (const [id, w] of outWins) { const c = dm.custom(id); if (!c || !c.enabled) closeGently(w); }
  });
  ipc.handle('output-open', 'main', (_e, id, reopen) => dm.OUT_ID_RE.test(id) ? openOutput(id, !!reopen) : false);
  ipc.on('output-close', 'main', (_e, id) => { if (dm.OUT_ID_RE.test(id)) closeOutput(id); });
  ipc.handle('output-place', 'main', () => { placeScreens('checked (Display Manager)'); return dm.state(openOutputIds()); });
  ipc.handle('displays', 'app', () => {
    const primary = screen.getPrimaryDisplay(), names = dm.displayNames();
    return screen.getAllDisplays().map((d, i) => ({ id: String(d.id), n: i + 1, primary: d.id === primary.id, name: names[String(d.id)] || '',
      label: d.label || '', width: Math.round(d.bounds.width * d.scaleFactor), height: Math.round(d.bounds.height * d.scaleFactor) }));
  });
  // Show a big number on every display for a few seconds so people can tell them apart.
  ipc.handle('identify-displays', 'main', () => {
    const names = dm.displayNames();
    screen.getAllDisplays().forEach((d, i) => {
      const w = new BrowserWindow({ x: d.bounds.x + 40, y: d.bounds.y + 40, width: 360, height: 260, frame: false, alwaysOnTop: true,
        skipTaskbar: true, focusable: false, resizable: false, backgroundColor: '#e8a33d', show: false, webPreferences: { sandbox: true, contextIsolation: true } });
      const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), nm = names[String(d.id)];
      const html = `<body style="margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;font-family:Segoe UI,Arial;color:#1a1206;background:#e8a33d;text-align:center"><div style="font-size:150px;font-weight:700;line-height:1">${i + 1}</div><div style="font-size:22px">${d.id === screen.getPrimaryDisplay().id ? 'Main display' : 'Display ' + (i + 1)}</div>${nm ? `<div style="font-size:18px;margin-top:4px;padding:0 10px">${esc(nm)}</div>` : ''}</body>`;
      w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).then(() => w.showInactive());
      setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 3500);
    });
  });
  // The console has made its last backup: it may close now.
  ipc.on('close-ready', 'main', () => { ctx.closeOk = true; if (ctx.mainWin) ctx.mainWin.close(); });
}
module.exports = { createMain, register, watchDisplays, placeScreens, openOutput, closeOutput, openOutputIds, ICON, ROOT };
