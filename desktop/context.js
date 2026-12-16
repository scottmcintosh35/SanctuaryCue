// Shared state between the desktop modules: the windows the shell keeps track of, and closing flags.
// Each module reads these through this object (ctx.mainWin), so they always see the current window.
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
// Senders: only the main window, or any SanctuaryCue page (file://).
ctx.fromMain = e => !!(ctx.mainWin && e && e.sender === ctx.mainWin.webContents);
ctx.fromApp = e => !!(e && e.sender && /^file:\/\//i.test(e.sender.getURL()));
ctx.alive = alive;
// Send to the main window if it is there.
ctx.toMain = (channel, ...args) => { if (alive(ctx.mainWin)) ctx.mainWin.webContents.send(channel, ...args); };
module.exports = ctx;
