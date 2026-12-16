// Shared state between the desktop modules: the windows the shell keeps track of, and closing flags.
// Each module reads these through this object (ctx.mainWin), so they always see the current window.
const path = require('path');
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
const ROLES = ['main', 'output', 'alt', 'foldback', 'foldback2', 'stream', 'prod'];
const roles = new Map();   // webContents id → role
ctx.registerWindow = (w, role) => {
  if (!ROLES.includes(role) || !alive(w)) return;
  const id = w.webContents.id; roles.set(id, role);
  w.webContents.once('destroyed', () => { if (roles.get(id) === role) roles.delete(id); });
};
ctx.ROLES = ROLES;
const APP_PAGE = path.join(__dirname, '..', 'app', 'index.html').replace(/\\/g, '/').toLowerCase();
// The page a frame shows must be SanctuaryCue's own app page (file://…/app/index.html), whatever query it has.
const isAppPage = url => {
  try { const u = new URL(url); return u.protocol === 'file:' && decodeURIComponent(u.pathname).replace(/^\/+/, '').toLowerCase() === APP_PAGE; }
  catch { return false; }
};
// The role of the window a message came from, or null. It must be a registered window, the message must come from
// its top frame (not an embedded frame), and that frame must be showing SanctuaryCue's own page.
ctx.senderRole = e => {
  if (!e || !e.sender || e.sender.isDestroyed()) return null;
  const role = roles.get(e.sender.id); if (!role) return null;
  const f = e.senderFrame;
  if (!f || f !== e.sender.mainFrame || !isAppPage(f.url)) return null;
  return role;
};
ctx.fromRoles = list => e => list.includes(ctx.senderRole(e));
ctx.fromMain = e => ctx.senderRole(e) === 'main' && !!ctx.mainWin && e.sender === ctx.mainWin.webContents;
ctx.fromApp = e => !!ctx.senderRole(e);
ctx.isAppPage = isAppPage;
ctx.alive = alive;
// Send to the main window if it is there.
ctx.toMain = (channel, ...args) => { if (alive(ctx.mainWin)) ctx.mainWin.webContents.send(channel, ...args); };
module.exports = ctx;
