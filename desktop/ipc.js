// IPC registration in one place. Every channel says who may use it:
//   'main' = only the operator console, 'app' = any SanctuaryCue page (file://), 'any' = no check
//   (or a function of the event, for a channel with its own rule).
// A refused call gets `deny` back. An error inside a handler is written to the log; an invoke still rejects,
// as before, so the page sees it.
const { ipcMain } = require('electron');
const ctx = require('./context');
const { log } = require('./log');

const CHECKS = { main: ctx.fromMain, app: ctx.fromApp, any: () => true };
const check = from => typeof from === 'function' ? from : CHECKS[from] || (() => false);
const channels = [];   // for the architecture document and the tests: [name, kind, from]

function handle(channel, from, fn, deny = null) {
  const ok = check(from); channels.push([channel, 'handle', typeof from === 'string' ? from : 'own']);
  ipcMain.handle(channel, async (e, ...args) => {
    if (!ok(e)) return typeof deny === 'function' ? deny(e, ...args) : deny;
    try { return await fn(e, ...args); }
    catch (err) { log('error', `${channel}: ${err && err.message || err}`); throw err; }
  });
}
function on(channel, from, fn) {
  const ok = check(from); channels.push([channel, 'on', typeof from === 'string' ? from : 'own']);
  ipcMain.on(channel, (e, ...args) => {
    if (!ok(e)) return;
    try { fn(e, ...args); } catch (err) { log('error', `${channel}: ${err && err.message || err}`); }
  });
}
module.exports = { handle, on, channels };
