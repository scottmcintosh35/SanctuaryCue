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

const recs = new Map();   // 'stream' | 'output' -> {file, out, bytes, since}
let lastRec = null;
const recWins = () => ({ stream: ctx.streamWin, output: ctx.outputWin });
const recKind = e => Object.entries(recWins()).find(([, w]) => w && !w.isDestroyed() && e.sender === w.webContents)?.[0] || null;
const recFolder = () => process.env.SANCTUARYCUE_REC_DIR || path.join(app.getPath('videos'), 'SanctuaryCue Recordings');   // the tests record into a folder of their own
const recState = () => recs.size ? { on: true, file: path.basename([...recs.values()][0].file), files: [...recs.values()].map(r => path.basename(r.file)),
  bytes: [...recs.values()].reduce((a, r) => a + r.bytes, 0), since: Math.min(...[...recs.values()].map(r => r.since)) } : { on: false, last: lastRec };
const recTell = () => ctx.toMain('rec-state', recState());
function recClose(why, kind = 'stream'){
  const r = recs.get(kind); if (!r) return; recs.delete(kind);
  r.out.end(() => { lastRec = { file: path.basename(r.file), bytes: r.bytes, secs: Math.round((Date.now() - r.since) / 1000), why: why || '' };
    log('info', `recording saved: ${path.basename(r.file)} (${Math.round(r.bytes / 1048576)} MB, ${lastRec.secs} s)${why ? ' · ' + why : ''}`); recTell();
    recToMp4(r.file); });
}
// With FFmpeg on this computer, the finished MKV is copied into an MP4 (no re-encoding: seconds, not minutes), which
// every editing program opens with its length known. The MKV is removed only once the MP4 is complete.
function recToMp4(file){
  const ff = findFfmpeg(); if (!ff || !/\.mkv$/i.test(file)) return;
  const mp4 = file.replace(/\.mkv$/i, '.mp4');
  require('child_process').execFile(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-c', 'copy', '-movflags', '+faststart', mp4], { windowsHide: true, timeout: 30 * 60000 }, err => {
    let ok = !err; try { ok = ok && fs.statSync(mp4).size > 1000; } catch { ok = false; }
    if (ok) { try { fs.unlinkSync(file); } catch {} if (lastRec && lastRec.file === path.basename(file)) lastRec = { ...lastRec, file: path.basename(mp4), mp4: true }; log('info', `recording copied to ${path.basename(mp4)}`); recTell(); }
    else { try { fs.unlinkSync(mp4); } catch {} log('warn', `recording kept as MKV (MP4 copy failed: ${err ? err.message.split('\n')[0] : 'empty'})`); }
  });
}
function register() {
  ipc.handle('rec-start', 'main', async (_e, what) => {
    if (recs.size) return { ok: true, ...recState() };
    const kinds = what === 'both' ? ['stream', 'output'] : what === 'output' ? ['output'] : ['stream'];
    const name = { stream: 'the Stream window', output: 'the Output' }, notes = [];
    const d = new Date(), p2 = n => String(n).padStart(2, '0'), stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}`;
    for (const k of kinds) {
      const w = recWins()[k];
      if (!w || w.isDestroyed()) { notes.push(`open ${name[k]} first`); continue; }
      let r;   // started from here so the window may capture itself (it counts as a click in that window)
      try { r = await w.webContents.executeJavaScript('recBegin()', true); } catch (err) { r = { ok: false, error: String(err && err.message || err) }; }
      if (!r || !r.ok) { log('warn', `recording ${k} could not start: ` + (r && r.error)); notes.push(`${name[k]}: ${(r && r.error) || 'could not start'}`); continue; }
      fs.mkdirSync(recFolder(), { recursive: true });
      const file = path.join(recFolder(), `SanctuaryCue ${stamp}${k === 'output' ? ' Output' : ''}.${r.ext === 'mkv' ? 'mkv' : 'webm'}`);
      const rr = { file, out: fs.createWriteStream(file), bytes: 0, since: Date.now() }; recs.set(k, rr);
      rr.out.on('error', err => { log('error', 'recording: ' + err.message); recClose('could not write: ' + err.message, k); });
      log('info', `recording started: ${path.basename(file)} (${r.mime})`);
    }
    recTell();
    if (!recs.size) return { ok: false, error: 'Recording could not start: ' + notes.join('; ') };
    return { ok: true, ...recState(), note: notes.join('; ') };
  });
  ipc.on('rec-chunk', recKind, (e, bytes) => { const r = recs.get(recKind(e)); if (!r || !(bytes instanceof Uint8Array)) return; r.out.write(Buffer.from(bytes)); r.bytes += bytes.length; });
  ipc.on('rec-end', recKind, (e, why) => recClose(typeof why === 'string' ? why.slice(0, 200) : '', recKind(e)));
  ipc.handle('rec-stop', 'main', async () => {
    if (!recs.size) return recState();
    for (const k of [...recs.keys()]) { const w = recWins()[k];
      try { await w.webContents.executeJavaScript('recEnd()', true); } catch { recClose('', k); } }
    return recState();
  }, () => recState());
  ipc.handle('rec-state', 'main', () => recState());
  ipc.handle('rec-folder', 'main', () => { fs.mkdirSync(recFolder(), { recursive: true }); shell.openPath(recFolder()); });
}
module.exports = { register, recClose, recState, recFolder };
