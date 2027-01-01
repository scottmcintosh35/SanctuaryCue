/* Recording: the Stream window (the livestream's picture with the sound mix) and, if chosen, the Output (the room's
   picture) as a second file. Each window captures itself (MediaRecorder) and sends its pieces here; they are written
   to Videos\SanctuaryCue Recordings. Only the main window can start and stop it, and only the recorded window can send
   pieces; the file name is chosen here. */
const { app, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const ctx = require('./context');
const ipc = require('./ipc');
const { log } = require('./log');
const { findFfmpeg } = require('./ffmpeg');
const mp4File = require('./mp4-finish');
const procs = require('./procs');

// Free space: a recording needs minFreeMB to start, and stops by itself (cleanly) if the drive gets below stopFreeMB
// while recording (checked every checkMs). quitWaitMs: how long closing SanctuaryCue waits for recordings to finish.
const LIMITS = { minFreeMB: 2048, stopFreeMB: 500, checkMs: 10000, quitWaitMs: 8000, stalledMs: 20000, queueBytes: 192 * 1048576 };
// queueBytes: how much may wait in memory for a drive that is too slow (about 3 minutes of video). Beyond it the
// recording ends, with everything up to then kept, instead of filling the memory during a service (1.46.1).
const MB = 1048576;
async function freeBytes(dir) { try { const st = await fs.promises.statfs(dir); return st.bavail * st.bsize; } catch { return null; } }
const gb = b => (b / 1073741824).toFixed(b < 10 * 1073741824 ? 1 : 0);
const plainWriteError = err => err && err.code === 'ENOSPC' ? 'the disk is full' : err && (err.code === 'EPERM' || err.code === 'EACCES') ? 'SanctuaryCue may not write to the recordings folder'
  : `could not write (${err && (err.code || err.message)})`;
let monitor = null, quitting = false;
const converting = new Map();   // MP4 file being written -> its FFmpeg

const closing = new Set();       // recordings being closed: SanctuaryCue waits for them when it closes
const recs = new Map();   // 'stream' | 'output' -> {file, out, bytes, since}
let lastRec = null;
const recWins = () => ({ stream: ctx.streamWin, output: ctx.outputWin });
const recKind = e => Object.entries(recWins()).find(([, w]) => w && !w.isDestroyed() && e.sender === w.webContents)?.[0] || null;
const recFolder = () => process.env.SANCTUARYCUE_REC_DIR || path.join(app.getPath('videos'), 'SanctuaryCue Recordings');   // the tests record into a folder of their own
const recState = () => recs.size ? { on: true, stalled: [...recs.values()].some(r => r.stalled), file: path.basename([...recs.values()][0].file), files: [...recs.values()].map(r => path.basename(r.file)),
  bytes: [...recs.values()].reduce((a, r) => a + r.bytes, 0), since: Math.min(...[...recs.values()].map(r => r.since)) } : { on: false, last: lastRec };
const recTell = () => ctx.toMain('rec-state', recState());
// Close one recording's file. Resolves once the file is finished (also after a write error).
function recClose(why, kind = 'stream'){
  const r = recs.get(kind); if (!r) return Promise.resolve(); recs.delete(kind);
  if (!recs.size) { clearInterval(monitor); monitor = null; }
  // the last recording from now on, not only once its file is closed (a slow drive takes a while): until 1.46.2 the one before
  // it was given meanwhile, without why this one ended
  const last = lastRec = { file: path.basename(r.file), bytes: r.bytes, secs: Math.round((Date.now() - r.since) / 1000), why: why || '' };
  const p = new Promise(res => {
    let done = false;
    const fin = () => { if (done) return; done = true;
      log('info', `recording saved: ${path.basename(r.file)} (${Math.round(r.bytes / MB)} MB, ${last.secs} s)${why ? ' · ' + why : ''}`); recTell();
      if (quitting && !/\.mp4$/i.test(r.file)) log('info', `recording kept as ${path.extname(r.file).slice(1).toUpperCase()} (SanctuaryCue was closing)`); else recToMp4(r.file);
      res(); };
    const whole = () => finishMp4(r.file).then(fin);
    if (r.out.destroyed || r.out.writableFinished) whole(); else { r.out.once('error', whole); r.out.end(whole); }
  });
  closing.add(p); p.then(() => closing.delete(p)); return p;
}
// Ask the recording windows to finish (they send their last piece, then rec-end); a window that can't is closed here.
async function recStopAll(why){
  for (const k of [...recs.keys()]) { const w = recWins()[k];
    try { const ok = await w.webContents.executeJavaScript(`recEnd(${JSON.stringify(why || '')})`, true); if (!ok) recClose(why, k); } catch { recClose(why, k); } }
}
// Closing SanctuaryCue while recording: the windows finish their files first (at most quitWaitMs), then it closes.
const idle = () => ending === 'done' || (!recs.size && !closing.size);
let ending = null;
function finishAll(){
  if (ending) return ending;
  quitting = true; log('info', 'closing: finishing the recording first'); const wait = ms => new Promise(r => setTimeout(r, ms)), end = Date.now() + LIMITS.quitWaitMs;
  return ending = (async () => {
    await Promise.race([recStopAll('SanctuaryCue was closed'), wait(LIMITS.quitWaitMs)]);
    while (recs.size && Date.now() < end) await wait(50);
    for (const k of [...recs.keys()]) recClose('SanctuaryCue was closed', k);
    await Promise.race([Promise.all(closing), wait(LIMITS.quitWaitMs)]);
  })().catch(() => {}).then(() => { ending = 'done'; app.quit(); });
}
function startMonitor(){
  if (monitor) return;
  monitor = setInterval(async () => {
    if (!recs.size) return;
    const free = await freeBytes(recFolder());
    if (free != null && free < LIMITS.stopFreeMB * MB) { log('warn', `recording stopped: only ${gb(free)} GB free`); recStopAll('the disk is nearly full'); return; }
    // a window that stops sending (its page is stuck): said once in the log and on the Record button
    for (const [k, r] of recs) if (Date.now() - (r.lastChunk || r.since) > LIMITS.stalledMs && !r.stalled) { r.stalled = true; log('warn', `recording ${k}: nothing received for ${Math.round(LIMITS.stalledMs / 1000)} s`); recTell(); }
  }, LIMITS.checkMs);
  monitor.unref();
}
// 1.46.2: recordings are MP4 from the start, in pieces; at the end they become ordinary MP4 files (mp4-finish.js). One that
// can't still plays: only its length may not be shown.
const finished = new Map();   // a write error and the end can both ask
function finishMp4(file){
  if (!/\.mp4$/i.test(file)) return Promise.resolve();
  if (!finished.has(file)) finished.set(file, mp4File.finish(file).then(r => { log('info', `recording finished as MP4: ${path.basename(file)} (${Math.round(r.secs)} s)`); }, err => { log('warn', `recording ${path.basename(file)} is an MP4 in pieces (it could not be finished: ${err.message})`); }));
  return finished.get(file);
}
// After a crash or a power cut: the last recordings are finished at the next start. Those that are whole already are not touched.
async function finishLeft(){
  try {
    const dir = recFolder(), names = (await fs.promises.readdir(dir)).filter(n => /^SanctuaryCue \d{4}-\d\d-\d\d \d\d-\d\d-\d\d( Output)?\.mp4$/.test(n)).sort().slice(-4);
    for (const n of names) { const file = path.join(dir, n); if (quitting || finished.has(file) || [...recs.values()].some(r => r.file === file) || !await mp4File.inPieces(file)) continue; await finishMp4(file); }
  } catch {}   // no folder yet
}
// Only for a computer that can't record MP4 (Windows N without the media pack), or recordings of earlier versions:
// with FFmpeg on this computer, the finished MKV is copied into an MP4 (no re-encoding: seconds, not minutes), which
// every editing program opens with its length known. The MKV is removed only once the MP4 is complete.
// 1.37.2: the copy needs about as much free space again as the MKV. On a nearly full disk (a recording stopped because
// the disk was nearly full, for one) it is not started: the MKV is kept, and the log says why. Started, it could fill the
// disk the library and the logs are written to, and fail anyway.
const canConvert = (size, free) => free == null || free >= size * 1.05 + LIMITS.minFreeMB * MB;
async function recToMp4(file){
  const ff = findFfmpeg(); if (!ff || !/\.mkv$/i.test(file)) return;
  const mp4 = file.replace(/\.mkv$/i, '.mp4');
  let size = 0; try { size = fs.statSync(file).size; } catch { return; }
  const free = await freeBytes(path.dirname(file));
  if (!canConvert(size, free)) { log('warn', `recording kept as MKV: copying it to MP4 needs about ${gb(size * 1.05 + LIMITS.minFreeMB * MB)} GB free, and ${gb(free)} GB is`); return; }
  if (quitting) return;
  const child = procs.execFile(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-c', 'copy', '-movflags', '+faststart', mp4], { windowsHide: true, timeout: 30 * 60000 }, err => {
    converting.delete(mp4);
    if (quitting) return;
    let ok = !err; try { ok = ok && fs.statSync(mp4).size > 1000; } catch { ok = false; }
    if (ok) { try { fs.unlinkSync(file); } catch {} if (lastRec && lastRec.file === path.basename(file)) lastRec = { ...lastRec, file: path.basename(mp4), mp4: true }; log('info', `recording copied to ${path.basename(mp4)}`); recTell(); }
    else { try { fs.unlinkSync(mp4); } catch {} log('warn', `recording kept as MKV (MP4 copy failed: ${err ? err.message.split('\n')[0] : 'empty'})`); }
  });
  if (child) converting.set(mp4, child);
}
// A recording window whose page crashes or reloads can't finish its file: close it here, keeping everything written so
// far (what is written as it goes plays up to that point), and say so. The window reloads by itself.
const watchedRec = new WeakSet();
function watchRecWin(wc) {
  if (watchedRec.has(wc)) return; watchedRec.add(wc);
  const kindOf = () => Object.entries(recWins()).find(([, w]) => w && !w.isDestroyed() && w.webContents === wc)?.[0];
  const stop = what => { const k = kindOf(); if (!k || !recs.has(k)) return;
    const why = `${k === 'output' ? 'the Output' : 'the Stream window'} ${what}: the recording up to then is saved`;
    log('warn', `recording ${k}: ${why}`); recClose(why, k); };
  wc.on('render-process-gone', (_e, d) => { if (d && d.reason !== 'clean-exit') stop('stopped unexpectedly'); });
  wc.on('did-start-navigation', d => { if (d && d.isMainFrame && !d.isSameDocument) stop('reloaded'); });
}
function register() {
  // One start at a time (1.46.2). Starting takes a moment; a second click on Record, or a remote, in that moment started a
  // second recorder in the same window, and both wrote into the same file, a second each in turn.
  let starting = null;
  ipc.handle('rec-start', 'main', (_e, what) => starting ||= startRec(what).finally(() => { starting = null; }));
  async function startRec(what) {
    if (recs.size) return { ok: true, ...recState() };
    const kinds = what === 'both' ? ['stream', 'output'] : what === 'output' ? ['output'] : ['stream'];
    const name = { stream: 'the Stream window', output: 'the Output' }, notes = [];
    try { fs.mkdirSync(recFolder(), { recursive: true }); } catch (err) { return { ok: false, error: 'Recording could not start: ' + plainWriteError(err) }; }
    const free = await freeBytes(recFolder());
    if (free != null && free < LIMITS.minFreeMB * MB) return { ok: false, error: `Recording could not start: only ${gb(free)} GB free on the recordings drive (it needs at least ${gb(LIMITS.minFreeMB * MB)} GB)` };
    const d = new Date(), p2 = n => String(n).padStart(2, '0'), stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}`;
    for (const k of kinds) {
      const w = recWins()[k];
      if (!w || w.isDestroyed()) { notes.push(`open ${name[k]} first`); continue; }
      let r;   // started from here so the window may capture itself (it counts as a click in that window)
      try { r = await w.webContents.executeJavaScript('recBegin()', true); } catch (err) { r = { ok: false, error: String(err && err.message || err) }; }
      if (!r || !r.ok) { log('warn', `recording ${k} could not start: ` + (r && r.error)); notes.push(`${name[k]}: ${(r && r.error) || 'could not start'}`); continue; }
      fs.mkdirSync(recFolder(), { recursive: true });
      const file = path.join(recFolder(), `SanctuaryCue ${stamp}${k === 'output' ? ' Output' : ''}.${['mp4', 'mkv'].includes(r.ext) ? r.ext : 'webm'}`);
      const rr = { file, out: fs.createWriteStream(file), bytes: 0, since: Date.now() }; recs.set(k, rr);
      rr.out.on('error', err => { const why = plainWriteError(err); log('error', `recording ${k}: ${why} (${err.message})`); recClose(why, k);
        try { w.webContents.executeJavaScript(`recEnd(${JSON.stringify(why)})`, true).catch(() => {}); } catch {} });
      log('info', `recording started: ${path.basename(file)} (${r.mime})`);
      watchRecWin(w.webContents);
    }
    recTell(); if (recs.size) startMonitor();
    if (!recs.size) return { ok: false, error: 'Recording could not start: ' + notes.join('; ') };
    return { ok: true, ...recState(), note: notes.join('; ') };
  }
  ipc.on('rec-chunk', recKind, (e, bytes) => { const r = recs.get(recKind(e)); if (!r || !(bytes instanceof Uint8Array)) return; r.out.write(Buffer.from(bytes)); r.bytes += bytes.length; r.lastChunk = Date.now(); if (r.stalled) { r.stalled = false; recTell(); }
    if (r.out.writableLength > LIMITS.queueBytes && !r.slow) { r.slow = true; const k = recKind(e), why = 'the recordings drive is too slow'; log('error', `recording ${k}: ${why}`); e.sender.executeJavaScript(`recEnd(${JSON.stringify(why)})`, true).catch(() => recClose(why, k)); } });
  ipc.on('rec-end', recKind, (e, why) => recClose(typeof why === 'string' ? why.slice(0, 200) : '', recKind(e)));
  ipc.handle('rec-stop', 'main', async () => { if (starting) await starting.catch(() => {}); if (recs.size) await recStopAll(''); return recState(); }, () => recState());
  // (The console finishes them before its window closes: windows.js. This is for every other way of quitting. It can be
  // asked more than once, and each time it waits until the files are finished.)
  app.on('before-quit', e => { if (idle()) { quitting = true; return; } e.preventDefault(); finishAll(); });
  // An MP4 copy still running when SanctuaryCue closes is stopped (procs.killAll) and its unfinished MP4 removed;
  // the MKV it was made from is complete and stays.
  app.on('will-quit', () => {
    if (!converting.size) return;
    for (const c of converting.values()) { try { c.kill(); } catch {} }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);   // let FFmpeg let go of the file
    for (const mp4 of converting.keys()) { try { fs.unlinkSync(mp4); log('info', `unfinished MP4 copy removed: ${path.basename(mp4)}`); } catch {} }
  });
  setTimeout(finishLeft, 15000).unref();
  ipc.handle('rec-state', 'main', () => recState());
  ipc.handle('rec-folder', 'main', () => { fs.mkdirSync(recFolder(), { recursive: true }); shell.openPath(recFolder()); });
}
module.exports = { register, finishLeft, finishAll, idle, recClose, recState, recFolder, LIMITS, canConvert, converting: () => converting.size };
