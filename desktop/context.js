// Shared state between the desktop modules: the windows the shell keeps track of, and closing flags.
// Each module reads these through this object (ctx.mainWin), so they always see the current window.
const path = require('path');
const { appPageCheck } = require('./app-page');
const ctx = {
  mainWin: null,      // the operator console
  streamWin: null,    // the Stream window (recorded, captured by OBS)
  outputWin: null,    // the Output (can be recorded too)
  ssWin: null,        // SongSelect
  ytWin: null,        // YouTube
  closeOk: false,     // the console may close now (its last backup is done)
  closeAsked: false,
};
const alive = w => !!(w && !w.isDestroyed());

// Windows allowed to talk to the shell, by role. A window is registered when the shell creates it (the console) or
// allows the console to open it (the screens), and forgotten when it is destroyed. SongSelect and YouTube have no
// bridge and are never registered.
// 'screen' (1.37): the church's own outputs and the copies of an output on its group's other displays. They may use
// only the channels every registered window may use ('app'); no channel names them, so they get nothing more.
// 'rehearsal' (1.43): the console practising in a window of its own. Besides the 'app' channels it may write to the log.
const ROLES = ['main', 'output', 'alt', 'foldback', 'foldback2', 'stream', 'prod', 'screen', 'rehearsal'];
const roles = new Map();   // webContents id → {role, wc}: the very webContents registered, not just its number
ctx.registerWindow = (w, role) => {
  if (!ROLES.includes(role) || !alive(w)) return;
  const wc = w.webContents, id = wc.id, entry = { role, wc }; roles.set(id, entry);
  wc.once('destroyed', () => { if (roles.get(id) === entry) roles.delete(id); });
};
ctx.registeredCount = () => roles.size;
// For logs: what a sender is, even when it is refused ('output', 'main (not its top frame)', 'unregistered').
ctx.describeSender = e => {
  try {
    const entry = e && e.sender && roles.get(e.sender.id);
    if (!entry || entry.wc !== e.sender) return 'unregistered';
    const f = e.senderFrame;
    return entry.role + (!f ? ' (frame gone)' : f !== e.sender.mainFrame ? ' (not its top frame)' : !isAppPage(f.url) ? ' (another page)' : '');
  } catch { return 'unknown'; }
};
ctx.ROLES = ROLES;
// The page a frame shows must be SanctuaryCue's own app page (file://…/app/index.html), whatever query it has.
const isAppPage = appPageCheck(path.join(__dirname, '..', 'app', 'index.html'));
// The role of the window a message came from, or null. It must be a registered window, the message must come from
// its top frame (not an embedded frame), and that frame must be showing SanctuaryCue's own page.
ctx.senderRole = e => {
  if (!e || !e.sender || e.sender.isDestroyed()) return null;
  const entry = roles.get(e.sender.id); if (!entry || entry.wc !== e.sender) return null;
  let f = null; try { f = e.senderFrame; } catch { return null; }      // a frame that navigated away or was disposed
  if (!f || f.detached || f !== e.sender.mainFrame || !isAppPage(f.url)) return null;
  return entry.role;
};
ctx.fromRoles = list => e => list.includes(ctx.senderRole(e));
ctx.fromMain = e => ctx.senderRole(e) === 'main' && !!ctx.mainWin && e.sender === ctx.mainWin.webContents;
ctx.fromApp = e => !!ctx.senderRole(e);
ctx.isAppPage = isAppPage;
ctx.alive = alive;
// Send to the main window if it is there.
ctx.toMain = (channel, ...args) => { if (alive(ctx.mainWin)) ctx.mainWin.webContents.send(channel, ...args); };
module.exports = ctx;
