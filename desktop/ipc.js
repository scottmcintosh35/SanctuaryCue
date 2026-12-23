// IPC registration in one place. Every channel says which windows may use it, by role (context.js):
//   'main' = only the operator console
//   'app'  = any registered SanctuaryCue window (console, screens, Stream window, Production window)
//   an array of roles, e.g. ['stream', 'output']
//   or a function of the event, for a channel with its own rule (still only for registered windows' top frames).
// There is no "anyone": a sender must be a window the shell registered, its top frame, on SanctuaryCue's own page.
// Each call's arguments are also checked: their size (MAX_BYTES below; 256 KB unless the channel carries files),
// nesting, count and types (payload.js), and their shape against the channel's schema (ipc-schema.js).
// A refused call gets `deny` back and is logged (once a minute per channel). An error inside a handler is written to
// the log; an invoke still rejects, as before, so the page sees it.
const { ipcMain } = require('electron');
const ctx = require('./context');
const { log } = require('./log');
const { sizeOver, checkPayload } = require('./payload');
const { checkArgs } = require('./ipc-schema');

const MB = 1024 * 1024, NO_LIMIT = 2 ** 31;
const DEFAULT_MAX = 256 * 1024;
// Channels that carry more than the default: files, recordings, the library, what is on the screens.
const MAX_BYTES = {
  'save-file': NO_LIMIT, 'pd-render': NO_LIMIT, 'backup-put': NO_LIMIT, 'ew-read': NO_LIMIT, 'audio-convert': NO_LIMIT, 'ppt-export': NO_LIMIT,
  'backup-library': 1024 * MB, 'run-sheet': 64 * MB, 'rec-chunk': 256 * MB,
  'remote-state': 4 * MB, 'obs-live': 4 * MB, 'obs-media-piece': 9 * MB, 'private-state': 4 * MB, 'log': 16 * 1024,
};
const maxFor = channel => MAX_BYTES[channel] || DEFAULT_MAX;

const checkFor = from =>
  typeof from === 'function' ? e => ctx.fromApp(e) && from(e)
  : Array.isArray(from) ? ctx.fromRoles(from)
  : from === 'main' ? ctx.fromMain
  : from === 'app' ? ctx.fromApp
  : () => false;
const describe = from => typeof from === 'string' ? from : Array.isArray(from) ? from.join('+') : 'own';
const channels = [];   // for the architecture document and the tests: [name, kind, from, maxBytes]
const refusedAt = new Map();
function refused(channel, why, e) {
  const t = Date.now(); if (t - (refusedAt.get(channel) || 0) < 60000) return;
  refusedAt.set(channel, t);
  let url = ''; try { url = e && e.senderFrame ? String(e.senderFrame.url).split('?')[0].split('/').pop().slice(0, 60) : ''; } catch {}
  log('warn', `ipc ${channel}: refused (${why}) from ${ctx.describeSender(e)}${url ? ', ' + url : ''}`);
}

function handle(channel, from, fn, deny = null) {
  const ok = checkFor(from), max = maxFor(channel); channels.push([channel, 'handle', describe(from), max]);
  ipcMain.handle(channel, async (e, ...args) => {
    const no = !ok(e) ? 'not an allowed window' : checkPayload(args, max) || checkArgs(channel, args);
    if (no) { refused(channel, no, e); return typeof deny === 'function' ? deny(e) : deny; }
    try { return await fn(e, ...args); }
    catch (err) { log('error', `${channel}: ${err && err.message || err}`); throw err; }
  });
}
function on(channel, from, fn) {
  const ok = checkFor(from), max = maxFor(channel); channels.push([channel, 'on', describe(from), max]);
  ipcMain.on(channel, (e, ...args) => {
    const no = !ok(e) ? 'not an allowed window' : checkPayload(args, max) || checkArgs(channel, args);
    if (no) { refused(channel, no, e); return; }
    try { fn(e, ...args); } catch (err) { log('error', `${channel}: ${err && err.message || err}`); }
  });
}
module.exports = { handle, on, channels, sizeOver, MAX_BYTES, DEFAULT_MAX };
