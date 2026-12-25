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
const priv = require('./private-state');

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
const AWAY = ['missing', 'ambiguous', 'unconfirmed', 'unauthorized'];
const geom = w => ({ bounds: w.getBounds(), fullScreen: w.isFullScreen(), visible: w.isVisible() });
// 1.37.2: the displays private windows may always be on (the operator's monitor and displays set for the operator)
const opNow = () => { try { return { operator: dm.operatorIds() }; } catch { return { operator: [] }; } };
const exposedNow = (w, id, r) => plan.exposed({ ...geom(w), visible: true }, r === undefined ? dm.resolveAll().res[id] : r, screen.getAllDisplays(), screen.getPrimaryDisplay().id, opNow());
const awayNow = w => plan.planAway({ bounds: w.getBounds(), fullScreen: w.isFullScreen() }, screen.getAllDisplays(), screen.getPrimaryDisplay().id, opNow());
// 1.37.2: every decision about a private window (hidden by a guard, placed, moved) bumps its generation. A delayed
// show (showChecked, showWhenSafe) remembers the generation it was made for and does nothing once a newer decision was
// taken, and it checks again, at that moment, that the window may be seen at all (mayShow). Windows hidden on purpose
// (closing, or "hide while its display is missing") are held and never shown by a delayed callback.
const gen = new WeakMap(), held = new WeakSet();
const bump = w => { const n = (gen.get(w) || 0) + 1; gen.set(w, n); return n; };
function mayShow(w) {
  if (!alive(w) || held.has(w)) return false;
  const id = idOfWin(w); if (!id) return false;
  if (!dm.sensitive(id)) return true;
  const r = dm.resolveAll().res[id], c = dm.custom(id);
  if (!r || r.state === 'none') return false;
  if (AWAY.includes(r.state) && c && c.onMissing === 'hide') return false;
  return !exposedNow(w, id, r);
}
// 1.37.1: a sensitive output's window (Foldback, Foldback 2, the church's confidence, pastor and livestream outputs)
// is moved only while hidden, and shown again only after checking it landed where it is allowed to be. Windows can
// finish leaving full screen after setBounds returns, so the check runs a moment later, up to three times; if the
// window still is not where it belongs it stays hidden and the log says so.
// If it is still not in place after about 1.5 s (a slow full-screen change), the whole placement runs again, up to
// three rounds; after that it stays hidden until the next display change, and the log says so.
function showChecked(w, name, ok, tries = 6, g = gen.get(w) || 0) {
  setTimeout(() => {
    if (!alive(w) || (gen.get(w) || 0) !== g || held.has(w)) return;   // a newer decision owns this window now
    if (ok() && mayShow(w)) { rounds.delete(w); if (!w.isVisible()) w.showInactive(); return; }
    if (tries > 1) { const again = relocateAway.get(w); if (again) again(); showChecked(w, name, ok, tries - 1, g); return; }
    const n = (rounds.get(w) || 0) + 1; rounds.set(w, n);
    if (n <= 3) placeSoon(`checked again (${name} was not yet in place)`, 500);
    else { rounds.delete(w); log('warn', `displays: ${name} is kept hidden: it could not be placed safely (it is shown again after the next display change or Display Manager change)`); }
  }, 250);
}
const relocateAway = new WeakMap(), rounds = new WeakMap();
// A display was connected, unplugged or changed resolution, or the computer woke up: each screen goes to the display
// it belongs on now, full screen; one whose display is gone becomes a window instead of covering the console.
// Returns what moved, for the log and the operator.
function placeScreens(why) {
  const displays = screen.getAllDisplays(), primary = screen.getPrimaryDisplay().id, moved = [], notes = [];
  const { res } = dm.resolveAll();
  // one window: to its display (full screen), or a window; hidden while its display is missing if it asks for that
  const place = (w, name, r, hideWhenMissing, sensitive) => {
    const target = r && r.state === 'display' ? r.displays[0] : null;
    const away = !!(r && AWAY.includes(r.state));
    if (sensitive || (away && hideWhenMissing)) bump(w);
    if (away && hideWhenMissing) { held.add(w); if (w.isVisible()) { w.hide(); moved.push(`${name} hidden (${r.reason})`); } return; }
    held.delete(w);
    if (sensitive && !target) {
      // never full screen, never on another display: a window on the operator's monitor, shown once it is there.
      // 1.37.3: the operator's monitor is a display set for the operator (connected, sure, confirmed), not whichever
      // display Windows calls primary; with none, the window is hidden until one is there (it is placed again then)
      const op = opNow(), ob = plan.operatorBounds(displays, primary, op);
      if (!ob) { relocateAway.delete(w); if (w.isVisible()) w.hide(); moved.push(`${name} kept hidden (no display is set for the operator)`); return; }
      const toWindow = () => { if (!alive(w)) return; if (w.isFullScreen()) w.setFullScreen(false); w.setBounds(plan.operatorBounds(screen.getAllDisplays(), screen.getPrimaryDisplay().id, opNow()) || ob); };
      relocateAway.set(w, toWindow);
      const p = plan.planAway({ bounds: w.getBounds(), fullScreen: w.isFullScreen() }, displays, primary, op);
      if (p.action === 'window') { if (w.isVisible()) w.hide(); toWindow(); moved.push(`${name} shown as a window on the operator's monitor (${(r && r.reason) || p.reason})`); }
      showChecked(w, name, () => awayNow(w).action === 'keep');
      return;
    }
    relocateAway.delete(w);
    const p = plan.planTo({ bounds: w.getBounds(), fullScreen: w.isFullScreen() }, target, displays, primary);
    if (p.action === 'fullscreen') { if (sensitive && w.isVisible()) w.hide(); if (w.isFullScreen()) w.setFullScreen(false); w.setBounds(p.display.bounds); w.setFullScreen(true); moved.push(`${name} back on its display`); }
    else if (p.action === 'window') { w.setFullScreen(false); w.setBounds(plan.windowBounds(displays, primary)); moved.push(`${name} shown as a window (${p.reason})`); }
    if (sensitive) { if (!w.isVisible()) showChecked(w, name, () => !exposedNow(w, idOfWin(w))); }
    else if (!w.isVisible()) { w.showInactive(); if (p.action === 'keep') moved.push(`${name} shown again`); }
  };
  for (const [role, w] of screenWins) {
    if (!w || w.isDestroyed()) { screenWins.delete(role); continue; }
    const id = ROLE_OUT[role], r = res[id];
    try { place(w, NAMES[role], r, false, dm.sensitive(id)); } catch (e) { log('warn', `displays: ${NAMES[role]} could not be moved: ${e.message}`); }
    copiesFor(id, r);
    if (r && r.state === 'ambiguous') notes.push(`${dm.nameOf(id)}: not sure which display is its display (Display Manager → confirm)`);
    if (r && r.state === 'unconfirmed') notes.push(`${dm.nameOf(id)}: its display is not confirmed (Display Manager → confirm)`);
    if (r && r.state === 'unauthorized') notes.push(`${dm.nameOf(id)}: its display is not set for it (Display Manager → the display's use)`);
  }
  for (const [id, w] of outWins) {
    if (!w || w.isDestroyed()) { outWins.delete(id); continue; }
    const c = dm.custom(id), r = res[id], name = dm.nameOf(id);
    if (!c || !c.enabled || (r && r.state === 'none')) { closeGently(w); continue; }
    try { place(w, name, r, c.onMissing === 'hide', !!c.sensitive); } catch (e) { log('warn', `displays: ${name} could not be moved: ${e.message}`); }
    copiesFor(id, r);
    if (r && r.state === 'ambiguous') notes.push(`${name}: not sure which display is its display (Display Manager → confirm)`);
    if (r && r.state === 'unconfirmed') notes.push(`${name}: its display is not confirmed (Display Manager → confirm)`);
    if (r && r.state === 'unauthorized') notes.push(`${name}: its display is not set for it (Display Manager → the display's use)`);
  }
  log('info', `displays ${why}: ${displays.length} connected${moved.length ? '; ' + moved.join('; ') : ''}`);
  if (moved.length || notes.length) ctx.toMain('displays-changed', [...moved, ...notes].join(' · '));
  outputsChanged();
  return moved;
}
// The output id a window draws (a screen, one of the church's own, or a copy), or ''.
function idOfWin(w) {
  for (const [role, x] of screenWins) if (x === w) return ROLE_OUT[role];
  for (const [id, x] of outWins) if (x === w) return id;
  for (const [id, list] of copyWins) if (list.includes(w)) return id;
  return '';
}
// Every window of a sensitive output that is open now: [{ id, w, name }].
function sensitiveWindows() {
  const out = [];
  for (const [role, w] of screenWins) if (alive(w) && dm.sensitive(ROLE_OUT[role])) out.push({ id: ROLE_OUT[role], w, name: NAMES[role] });
  for (const [id, w] of outWins) if (alive(w) && dm.sensitive(id)) out.push({ id, w, name: dm.nameOf(id) });
  for (const [id, list] of copyWins) if (dm.sensitive(id)) for (const w of list) if (alive(w)) out.push({ id, w, name: dm.nameOf(id) + ' (copy)' });
  return out;
}
// 1.37.1, at once, before anything else: a display was connected, unplugged or changed, an assignment or group
// changed, or a sensitive window moved. Every visible window of a sensitive output that is now full screen anywhere
// but on a display it is trusted on is hidden immediately (no waiting for the displays to settle); placeScreens shows
// it again once it is placed. Returns the names hidden.
function guardSensitive(why) {
  const list = sensitiveWindows(); if (!list.length) return [];
  let res = {}; try { res = dm.resolveAll().res; } catch (e) { log('warn', `displays: could not check the private outputs (${e.message}): hiding them`); }
  const displays = screen.getAllDisplays(), hid = [];
  for (const { id, w, name } of list) {
    if (!w.isVisible()) continue;
    if (plan.exposed(geom(w), res[id], displays, screen.getPrimaryDisplay().id, opNow())) { bump(w); w.hide(); hid.push(name); }
  }
  if (hid.length) log('warn', `displays ${why}: ${hid.join(', ')} hidden at once (not on a display it is trusted on) until it is placed again`);
  return hid;
}
const NAMES = { output: 'Output', alt: 'Alternate output', foldback: 'Foldback', foldback2: 'Foldback 2' };

/* ---- the private live state (1.37.1) ----
   The console broadcasts the live state to every screen without sermon notes, stage messages or PowerPoint speaker
   notes. Those come here instead, one entry per confidence output ({ fb1, fb2, <own confidence output id> }), and each
   entry is sent only to that output's windows (its copies included), after checking again here that the output is a
   confidence monitor and that its own switches allow notes and stage messages. Audience and livestream outputs, the
   Output, the Alternate output, the Stream and Production windows and the OBS page are never sent any of it. */
let privateLast = {};
const privateFor = id => priv.entryFor(id, privateLast[id], id === 'fb1' || id === 'fb2' ? null : dm.custom(id));
// The windows of one output: its screen or its own window, and its copies.
function windowsOf(id) {
  const role = OUT_ROLE[id], list = [];
  if (role) { const w = screenWins.get(role); if (alive(w)) list.push(w); }
  const o = outWins.get(id); if (alive(o)) list.push(o);
  for (const w of copyWins.get(id) || []) if (alive(w)) list.push(w);
  return list;
}
// 1.37.4: only to a window that may be seen where it is now (mayShow: not closing, its display set for it, not on a
// display it may not be on); a window that may not is sent it when it is shown (hookScreen's 'show')
function routePrivate(p) {
  privateLast = p && typeof p === 'object' ? p : {};
  for (const id of priv.allowedIds(dm.outputs())) { const entry = privateFor(id); for (const w of windowsOf(id)) if (mayShow(w)) w.webContents.send('private-state', entry); }
}
// What every window that may show private content is sent when it finishes loading (a reload after a crash too).
function sendPrivateTo(w) { const id = idOfWin(w); if (id && alive(w) && priv.allowedIds(dm.outputs()).includes(id) && mayShow(w)) w.webContents.send('private-state', privateFor(id)); }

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
  // a private output with no trusted display opens in the middle of the operator's monitor (1.37.1)
  // (1.37.2: a custom size larger than the operator's monitor is scaled down to fit it, keeping its shape, so no part
  // of the window reaches another display)
  // (1.37.3: on the display set for the operator; with none, where Windows puts it, and it is not shown: mayShow)
  const opD = !display && dm.sensitive(id) ? plan.operatorDisplay(screen.getAllDisplays(), screen.getPrimaryDisplay().id, opNow()) : null;
  if (opD) { const wb = plan.windowBounds([opD], opD.id), p = opD.workArea || opD.bounds;
    const fit = size ? Math.min(1, (p.width - 40) / size.w, (p.height - 60) / size.h) : 1;
    const ww = size ? Math.floor(size.w * fit) : wb.width, hh = size ? Math.floor(size.h * fit) : wb.height;
    if (size && fit < 1) Object.assign(opts, { width: ww, height: hh });
    Object.assign(opts, { x: Math.round(p.x + Math.max(0, (p.width - ww) / 2)), y: Math.round(p.y + Math.max(0, (p.height - hh) / 2)) }); }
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
  // (1.37.2: whether it may be shown is decided when it is ready, not when it was opened: the displays may have changed)
  if (r && AWAY.includes(r.state) && c.onMissing === 'hide') held.add(w);
  w.once('ready-to-show', () => { if (!w.isDestroyed()) showWhenSafe(w, id); });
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
  // out of sight at once (1.37.1): a copy taken off a display, or a private output, is never seen while its page stops;
  // held (1.37.2), so no delayed show can bring it back while it closes
  held.add(w); bump(w);
  try { w.hide(); } catch {}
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
    if (!w) { const nw = outputWindow(id, d, true); w = have[i] = nw; nw.once('ready-to-show', () => { if (!nw.isDestroyed()) showWhenSafe(nw, id); }); }
    else { const p = plan.planTo({ bounds: w.getBounds(), fullScreen: w.isFullScreen() }, d, screen.getAllDisplays(), screen.getPrimaryDisplay().id);
      const sens = dm.sensitive(id);
      if (p.action === 'fullscreen') { if (sens) bump(w); if (sens && w.isVisible()) w.hide();
        if (w.isFullScreen()) w.setFullScreen(false); w.setBounds(d.bounds); w.setFullScreen(true); }
      // 1.37.3: a copy hidden while its display was away (a guard on unplugging or sleep) is shown again once its display
      // is back and it is in place, checked a moment later like any private window; never one held (closing) or one
      // that may not be seen where it is (mayShow). 1.37.2 showed a copy again only if it had to be moved, so a copy
      // whose display came back where it was stayed hidden.
      if (!w.isVisible() && !held.has(w)) { if (sens) showChecked(w, dm.nameOf(id) + ' (copy)', () => !exposedNow(w, id)); else w.showInactive(); } }
  });
  if (have.length) copyWins.set(id, have); else copyWins.delete(id);
}
// Shows a newly made window once it is ready, if it may be seen where it is now: a sensitive output's window is
// checked against where it belongs at that moment (the displays may have changed while its page loaded).
function showWhenSafe(w, id) {
  if (!alive(w) || held.has(w)) return;
  if (dm.sensitive(id) && !mayShow(w)) {
    log('warn', `displays: ${dm.nameOf(id)} was not shown: where it is now is not a display it may be on (or it is to stay hidden)`); placeSoon('checked (a private output opened)', 50); return;
  }
  w.showInactive();
}
// Every window drawing an output now, for the load estimate (display-manager.js state): its pixels, its process.
const otherWins = new Map();   // 'stream' | 'prod' -> window
function windowInfo() {
  const px = w => { const b = w.getContentBounds(); let s = 1; try { s = screen.getDisplayMatching(w.getBounds()).scaleFactor || 1; } catch {} return { w: Math.round(b.width * s), h: Math.round(b.height * s) }; };
  const out = [];
  for (const [role, w] of screenWins) if (alive(w)) out.push({ id: ROLE_OUT[role], ...px(w), own: false, copy: false });
  for (const [id, w] of outWins) if (alive(w)) out.push({ id, ...px(w), own: true, copy: false });
  for (const [id, list] of copyWins) for (const w of list) if (alive(w)) out.push({ id, ...px(w), own: true, copy: true });
  for (const [k, w] of otherWins) if (alive(w)) out.push({ id: k, extra: true, name: k === 'stream' ? 'Stream window' : 'Production window', ...px(w), own: false, video: true, camera: k === 'prod' });
  return out;
}
let placeTimer = null;
// displays settle over a second or two after a change (Windows renumbers and moves windows itself first)
const placeSoon = (why, ms = 1500) => { clearTimeout(placeTimer); placeTimer = setTimeout(() => placeScreens(why), ms); };
function watchDisplays() {
  // first, at once, private outputs that may now be on the wrong display are hidden; then, once the displays have
  // settled, every screen is placed (and private ones shown again where they are trusted)
  screen.on('display-added', () => { guardSensitive('changed (one connected)'); placeSoon('changed (one connected)'); });
  screen.on('display-removed', () => { guardSensitive('changed (one unplugged)'); placeSoon('changed (one unplugged)', 800); });
  screen.on('display-metrics-changed', (_e, _d, changed) => { if (changed.includes('bounds') || changed.includes('scaleFactor')) { guardSensitive('changed (resolution or position)'); placeSoon('changed (resolution or position)'); } });
  powerMonitor.on('suspend', () => guardSensitive('going to sleep'));
  powerMonitor.on('resume', () => { log('info', 'the computer woke up'); guardSensitive('woke up'); placeSoon('checked after waking up', 3000); });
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
  // 1.37.1: Windows may move a window itself (a display unplugged, a dock reconnected): a private output's window that
  // ends up full screen where it is not trusted is hidden at once, then placed again
  // 1.37.2: the whole window is checked (a window dragged or resized so that part of it is on a public display, or
  // left full screen at a size that reaches one), on every move and resize, not only full screen
  const moved = () => { if (!alive(w) || !w.isVisible()) return; const id = idOfWin(w); if (!id || !dm.sensitive(id)) return;
    if (exposedNow(w, id)) { bump(w); w.hide(); log('warn', `displays: ${name} moved where it may not be (part of it on a display it is not allowed on): hidden until it is placed again`); placeSoon('checked (a private output was moved)', 300); } };
  w.on('move', moved); w.on('resize', moved); w.on('enter-full-screen', moved); w.on('leave-full-screen', moved);
  w.webContents.on('did-finish-load', () => setTimeout(() => sendPrivateTo(w), 50));
  // 1.37.4: a private output's window shown (by anything: a console focus() on a Foldback included) where it may not be
  // seen is hidden again at once and placed; when it is shown where it may be, it is sent its private content then
  w.on('show', () => { const id = idOfWin(w); if (!id || !dm.sensitive(id)) return;
    if (!mayShow(w)) { bump(w); w.hide(); log('warn', `displays: ${name} was shown where it may not be: hidden again until it is placed`); placeSoon('checked (a private output was shown)', 100); return; }
    sendPrivateTo(w); });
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
  if (frameName === 'sanctuary-prod') return { ...base, backgroundColor: '#15171c', width: 1440, height: 900, ...minFor(ctx.mainWin, ...MIN.prod) };
  const target = ROLE[frameName] ? targetFor(ROLE[frameName]) : undefined;
  if (target) {
    const b = target.bounds;
    // (1.37.4: a Foldback is hidden first on its own display too, and shown once it is checked there)
    return { ...base, x: b.x, y: b.y, width: b.width, height: b.height, frame: false, fullscreen: true,
      ...(dm.sensitive(ROLE_OUT[ROLE[frameName]]) ? { show: false } : {}) };
  }
  // a Foldback with no trusted display opens as a window in the middle of the operator's monitor (1.37.1), not
  // wherever Windows would put a new window.
  // 1.37.4: on a display set for the operator (connected, sure, confirmed: operatorDisplay), never on whichever display
  // Windows calls primary; and hidden first (show: false), like the church's own private outputs: did-create-window
  // shows it once it is ready and only if it may be seen there (showWhenSafe). With no display set for the operator
  // it is given no position and stays hidden until one is there (placeScreens).
  if (ROLE[frameName] && dm.sensitive(ROLE_OUT[ROLE[frameName]])) {
    const opD = plan.operatorDisplay(screen.getAllDisplays(), screen.getPrimaryDisplay().id, opNow());
    return { ...base, show: false, ...(opD ? plan.windowBounds([opD], opD.id) : { width: 960, height: 540 }) };
  }
  return { ...base, width: 960, height: 540 };
}

// 1.46.1: the smallest size a window may have, never more than its display has room for: a 1280×720 screen at 125% has
// 1024×576 (less the taskbar), and a console held at 1100×650 there went over its edges
function minFor(w, width, height) {
  let a; try { a = (w ? screen.getDisplayMatching(w.getBounds()) : screen.getPrimaryDisplay()).workArea; } catch { return { minWidth: width, minHeight: height }; }
  return { minWidth: Math.max(480, Math.min(width, a.width)), minHeight: Math.max(270, Math.min(height, a.height)) };
}
const MIN = { main: [1100, 650], prod: [960, 600], rehearsal: [1000, 600] };
function keepMin(w, size) { const fit = () => { if (!alive(w)) return; const m = minFor(w, ...size), n = w.getMinimumSize(); if (n[0] !== m.minWidth || n[1] !== m.minHeight) w.setMinimumSize(m.minWidth, m.minHeight); };
  const later = () => setTimeout(fit, 300); w.on('moved', fit); screen.on('display-metrics-changed', later); screen.on('display-removed', later); screen.on('display-added', later);
  w.on('closed', () => { for (const e of ['display-metrics-changed', 'display-removed', 'display-added']) screen.off(e, later); }); fit(); }

function createMain() {
  dm.init();
  const mainWin = ctx.mainWin = new BrowserWindow({
    width: 1500, height: 920, ...minFor(null, ...MIN.main),
    backgroundColor: '#121417', title: 'SanctuaryCue', autoHideMenuBar: true,
    icon: ICON, webPreferences
  });
  ctx.registerWindow(mainWin, 'main');
  keepMin(mainWin, MIN.main);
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
      setTimeout(() => { if (!w.isDestroyed()) copiesFor(ROLE_OUT[r], dm.resolveAll().res[ROLE_OUT[r]]); }, 500);
      // 1.37.4: a Foldback (opened hidden: windowOptionsFor) is shown once its page is ready, only if it may be seen
      // where it is at that moment; otherwise it is placed (and stays hidden with nowhere safe to go)
      if (dm.sensitive(ROLE_OUT[r])) { let done = false; const ready = () => { if (done || w.isDestroyed()) return; done = true; showWhenSafe(w, ROLE_OUT[r]); };
        w.once('ready-to-show', ready); w.webContents.once('did-finish-load', () => setTimeout(ready, 100)); setTimeout(ready, 3000); } }
    hookScreen(w, name, false);
    const rec = () => require('./recording');
    if (frame === 'sanctuary-stream' || frame === 'sanctuary-prod') { const k = frame === 'sanctuary-stream' ? 'stream' : 'prod'; otherWins.set(k, w); w.on('closed', () => { if (otherWins.get(k) === w) otherWins.delete(k); }); if (k === 'prod') keepMin(w, MIN.prod); }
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
    if (ctx.closeOk || !ctx.mainWin || mainWin.webContents.isDestroyed()) {
      // a recording first: the recorded windows go with this one, and their last seconds with them (1.46.2)
      const rec = require('./recording'); if (ctx.mainWin && !rec.idle()) { e.preventDefault(); rec.finishAll(); }
      return;
    }
    e.preventDefault(); if (ctx.closeAsked) return; ctx.closeAsked = true;
    mainWin.webContents.send('closing');
    setTimeout(() => { ctx.closeOk = true; if (ctx.mainWin) ctx.mainWin.close(); }, 20000);
  });
  // Closing the operator console quits everything (output windows included).
  mainWin.on('closed', () => { ctx.mainWin = null; app.quit(); });
  return mainWin;
}

/* ---- the rehearsal window (1.43) ----
   The console once more, to practise a service (app/js/rehearsal). Made here rather than by the console, so that it has a
   process of its own and no way back into the console's page; with a bridge that has next to nothing in it, a role that may
   use only the log, fonts, displays and network cameras, and no windows of its own. It opens on the console's display. */
let rehearsalWin = null;
function openRehearsal(svcId, training) {
  if (alive(rehearsalWin)) { if (rehearsalWin.isMinimized()) rehearsalWin.restore(); rehearsalWin.show(); rehearsalWin.focus(); return { ok: true, again: true }; }
  if (!alive(ctx.mainWin) || !/^[\w-]{1,64}$/.test(svcId)) return { error: 'not allowed' };
  const a = screen.getDisplayMatching(ctx.mainWin.getBounds()).workArea, width = Math.min(1500, a.width - 40), height = Math.min(920, a.height - 40);
  const w = rehearsalWin = new BrowserWindow({ x: a.x + Math.round((a.width - width) / 2), y: a.y + Math.round((a.height - height) / 2), width, height, ...minFor(ctx.mainWin, ...MIN.rehearsal), backgroundColor: '#1d1526', title: training ? 'SanctuaryCue — Practice' : 'SanctuaryCue — Rehearsal', autoHideMenuBar: true, icon: ICON,
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(ROOT, 'preload-rehearsal.js'), backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
  ctx.registerWindow(w, 'rehearsal'); hookScreen(w, 'Rehearsal', true); keepMin(w, MIN.rehearsal);
  w.on('closed', () => { if (rehearsalWin === w) rehearsalWin = null; });
  w.loadFile(path.join(ROOT, 'app', 'index.html'), { query: { view: 'rehearse', ...(training ? { training: '1' } : {}), svc: svcId } });
  return { ok: true };
}

function register() {
  ipc.handle('rehearsal-open', 'main', (_e, svcId, training) => openRehearsal(svcId, training === true), { error: 'not allowed' });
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
  dm.setConsoleDisplay(() => alive(ctx.mainWin) ? screen.getDisplayMatching(ctx.mainWin.getBounds()).id : null);
  dm.setWindowInfo(windowInfo);
  // a change in the Display Manager: private outputs checked at once, then everything placed
  dm.onChanged(why => { guardSensitive(why); placeScreens(why); });
  ipc.on('screens-config', 'main', (_e, c) => dm.setScreens(c));
  ipc.on('private-state', 'main', (_e, p) => routePrivate(p));
  // the church's own outputs (1.37): their list, and opening and closing their windows
  ipc.on('outputs-config', 'main', (_e, list) => {
    const before = JSON.stringify(dm.outputs().map(o => [o.id, o.enabled, o.sensitive, o.onMissing]));
    dm.setOutputs(list);
    for (const [id, w] of outWins) { const c = dm.custom(id); if (!c || !c.enabled) closeGently(w); }
    // an output made private (its kind changed to confidence or livestream) is checked and placed at once
    if (JSON.stringify(dm.outputs().map(o => [o.id, o.enabled, o.sensitive, o.onMissing])) !== before) { guardSensitive('outputs changed'); placeSoon('checked (outputs changed)', 100); }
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
module.exports = { mayShow, _gen: w => gen.get(w) || 0, _held: w => held.has(w), createMain, register, watchDisplays, placeScreens, guardSensitive, openOutput, closeOutput, openOutputIds, sensitiveWindows, windowInfo, privateFor, ICON, ROOT };
