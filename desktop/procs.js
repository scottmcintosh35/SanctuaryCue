// Every program SanctuaryCue starts (FFmpeg, PowerShell) goes through here, so that:
//  - each one ends in exactly one callback, whether it could not start at all ('error' with no process), ran and
//    stopped ('close'), or failed in between;
//  - all that are still running are stopped when SanctuaryCue closes (killAll, on will-quit).
// No Electron here, so it can be tested on its own.
const cp = require('child_process');

const running = new Set();

// Start a long-running program. onDone(err, code, signal) is called exactly once:
//   err set, code null  – it could not start (missing file, not a program, no permission)
//   err null            – it stopped; code / signal as Node gives them
// Returns the child, or null if it could not start (onDone still comes, a moment later).
function spawn(file, args, opts, onDone) {
  let child, done = false, lateErr = null;
  const finish = (err, code, signal) => { if (done) return; done = true; if (child) running.delete(child); if (onDone) onDone(err, code, signal); };
  try { child = cp.spawn(file, args, opts); }
  catch (err) { setImmediate(() => finish(err, null, null)); return null; }
  running.add(child);
  child.on('error', err => { if (child.pid === undefined) finish(err, null, null); else lateErr = err; });   // after start: wait for 'close'
  child.on('close', (code, signal) => finish(lateErr && code == null ? lateErr : null, code, signal));
  return child;
}
// Run a program to the end (execFile), tracked so closing the app stops it. Same callback as child_process.execFile.
function execFile(file, args, opts, cb) {
  let child;
  try { child = cp.execFile(file, args, opts, (err, so, se) => { running.delete(child); cb(err, so, se); }); }
  catch (err) { setImmediate(() => cb(err, '', '')); return null; }
  running.add(child);
  return child;
}
// Stop everything still running. Returns how many were stopped.
function killAll() {
  let n = 0;
  for (const c of running) { try { if (c.exitCode === null && c.kill()) n++; } catch {} }
  running.clear();
  return n;
}
const count = () => running.size;
// For Diagnostics: what is running now (process id and program name).
const list = () => [...running].filter(c => c.pid && c.exitCode === null).map(c => ({ pid: c.pid, name: String(c.spawnfile || '').split(/[\\/]/).pop() }));
module.exports = { spawn, execFile, killAll, count, list };
