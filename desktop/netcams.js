/* Network cameras (RTSP, SRT, RTMP, HTTP): FFmpeg (the church's own copy) reads the stream and turns it into JPEG
   pictures of the chosen size, which go to the windows showing the camera through the app's own messaging (no network
   port is opened). One FFmpeg per camera, started when a window shows it, stopped a few seconds after none does,
   restarted when the connection drops. Passwords: see secrets.js.
   Backpressure, end to end: FFmpeg's output is split into pictures keeping only the newest (mjpeg.js); each window
   gets numbered pictures and answers each number once drawn or skipped (netcam-ack). frame-gate.js decides per
   window: one picture on its way normally, never more than two, only the newest waiting, a window that stops
   answering suspended (and probed a few times), so a busy or frozen window never builds a queue in either process. */
const { app } = require('electron');
const ctx = require('./context');
const ipc = require('./ipc');
const { log } = require('./log');
const { findFfmpeg } = require('./ffmpeg');
const { rtspTimeout } = require('./ffmpeg-options');
const { getSecret, hasSecret, setSecret, redact } = require('./secrets');
const procs = require('./procs');
const { FrameSplitter } = require('./mjpeg');
const { FrameGate } = require('./frame-gate');

// stallMs: a camera that was sending and stops for this long is restarted (it may stay connected and send nothing).
// connectMs: one that has not sent a picture this long after starting is tried again. maxBuf: see mjpeg.js.
// ackMs, maxOutstanding, suspendMs, probeMs, maxProbes: how pictures go to each window (frame-gate.js).
const LIMITS = { stallMs: 8000, connectMs: 20000, maxBuf: 8 * 1024 * 1024, ackMs: 2000, maxOutstanding: 2, suspendMs: 10000, probeMs: 15000, maxProbes: 3 };

const netcams = new Map();   // id -> {cfg, proc, subs: Set<webContents>, out: Map<webContents, FrameGate>, state, error, retry, tries, stopT, frames}
let netcamCfg = {};
const watched = new WeakSet();   // windows that already have their 'destroyed' listener          // id -> {url, user, w, h, fps, transport} from the main window (no passwords)

function netcamUrl(id){
  const c = netcamCfg[id]; if (!c) return null;
  const u = new URL(c.url), pass = getSecret(id);
  if (u.protocol === 'srt:') { if (pass) u.searchParams.set('passphrase', pass); if (!u.searchParams.has('mode')) u.searchParams.set('mode', 'caller'); }
  else if (c.user || pass) { u.username = encodeURIComponent(c.user || ''); u.password = encodeURIComponent(pass); }
  return u.toString();
}
function netcamTell(n){ const msg = { id: n.id, state: n.state, error: n.error };
  for (const wc of [...n.subs, ctx.mainWin && ctx.mainWin.webContents].filter(Boolean)) if (!wc.isDestroyed()) wc.send('netcam-state', msg); }
function netcamStart(n, rtspOpt){   // rtspOpt: FFmpeg's answer to rtspTimeout, when it has been asked
  clearTimeout(n.retry); n.retry = null; n.asking = null;
  const ff = findFfmpeg(), c = netcamCfg[n.id];
  if (!ff) { n.state = 'error'; n.error = 'needs FFmpeg (see the Cameras window)'; return netcamTell(n); }
  if (!c) { n.state = 'error'; n.error = 'unknown camera'; return netcamTell(n); }
  let url; try { url = netcamUrl(n.id); } catch { n.state = 'error'; n.error = 'the address is not valid'; return netcamTell(n); }
  const w = Math.max(160, Math.min(3840, +c.w || 1280)), h = Math.max(90, Math.min(2160, +c.h || 720)), fps = Math.max(5, Math.min(60, +c.fps || 30));
  const rtsp = /^rtsps?:/i.test(url);
  if (rtsp && !rtspOpt) { const ask = n.asking = {}; n.state = 'connecting'; n.error = '';
    return rtspTimeout(ff, opt => { if (n.asking !== ask) return; n.asking = null; if (n.subs.size) netcamStart(n, opt); else n.state = 'off'; }); }
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', ...(rtsp ? ['-rtsp_transport', c.transport === 'udp' ? 'udp' : 'tcp', rtspOpt, '5000000'] : ['-rw_timeout', '5000000']),
    '-fflags', 'nobuffer', '-flags', 'low_delay', '-threads', '2', '-i', url, '-an', '-filter_threads', '1', '-threads', '1',
    // two decoding threads and one picture-encoding thread: by default FFmpeg starts one encoder thread per core, which
    // took about 200 MB a camera on a 24-core PC; one thread takes about 45 MB and keeps up with 1080p at 30 fps
    '-vf', `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,fps=${fps}`, '-q:v', '5', '-f', 'mjpeg', 'pipe:1'];
  n.state = 'connecting'; n.error = ''; n.stall = ''; n.starts = (n.starts || 0) + 1; n.startedAt = Date.now(); netcamTell(n);
  log('info', `network camera ${c.name || n.id}: connecting to ${redact(c.url, n.id)}`);
  const split = new FrameSplitter(LIMITS.maxBuf);
  let errText = '';
  // one ending for every way FFmpeg can stop: could not start, the connection failed or dropped, or it was stopped
  const p = n.proc = procs.spawn(ff, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }, (err, code) => {
    if (n.proc !== p) return; n.proc = null;
    if (!n.subs.size) { n.state = 'off'; return; }
    const why = err ? `${err.code || ''} ${err.message}`.trim() : redact(errText.trim().split(/\r?\n/).pop() || `stopped (${code})`, n.id), was = n.state;
    n.state = 'error';
    n.error = err && code == null ? 'FFmpeg could not start: check FFmpeg in the Cameras window'
      : n.stall ? n.stall
      : /401|Unauthorized/i.test(why) ? 'the user name or password was refused'
      : /404|Not Found/i.test(why) ? 'the camera has no stream at that address (check the path after the port)'
      : was === 'live' ? 'the connection dropped: reconnecting'
      : /refused|timed out|Network is unreachable|No route|I\/O error|Connection setup/i.test(why) ? (/^srt:/i.test(c.url) ? 'no picture: the camera isn\'t sending, or the address or passphrase is wrong' : 'cannot reach the camera at that address')
      : /Invalid data|could not find codec|Unsupported/i.test(why) ? 'the camera sends a format FFmpeg can\'t read' : why.slice(0, 160);
    netcamTell(n); log('warn', `network camera ${c.name || n.id}: ${n.error} (${why.slice(0, 200)})`);
    n.tries = (n.tries || 0) + 1; n.retry = setTimeout(() => n.subs.size && netcamStart(n), Math.min(10000, 1500 * n.tries));
  });
  if (!p) return;
  p.stderr.on('data', d => { errText = (errText + d).slice(-600); });
  p.stdout.on('data', d => {
    const { frame, count } = split.push(d);
    if (split.dropped && !n.dropLogged) { n.dropLogged = true; log('warn', `network camera ${c.name || n.id}: picture data without picture ends; dropped`); }
    if (!frame) return;
    n.lastFrame = Date.now(); n.frames = (n.frames || 0) + count;
    if (n.state !== 'live') { n.state = 'live'; n.error = ''; n.tries = 0; netcamTell(n); log('info', `network camera ${c.name || n.id}: receiving`); }
    const bytes = new Uint8Array(frame);   // only the newest picture goes out
    for (const wc of n.subs) if (!wc.isDestroyed()) offer(n, wc, bytes);
  });
  n.split = split;
}
// Pictures to each window go through its FrameGate (numbered, answered, never piling up).
const gateFor = (n, wc) => { let g = n.out.get(wc); if (!g) n.out.set(wc, g = new FrameGate(LIMITS)); return g; };
const ended = new Map();   // camera id -> totals from windows that let go, so diagnostics keep counting
function deliver(n, wc, s) { if (s && !wc.isDestroyed()) wc.send('netcam-frame', n.id, s.frame, s.seq); }
function offer(n, wc, bytes) { deliver(n, wc, gateFor(n, wc).offer(bytes)); }
function acked(n, wc, seq) {
  const g = n.out.get(wc); if (!g) return;
  const r = g.ack(seq);
  if (r.resumed) log('info', `network camera ${(netcamCfg[n.id] || {}).name || n.id}: a window answering again (resumed)`);
  if (n.subs.has(wc)) deliver(n, wc, r.send);
}
function keepTotals(n, g) { const t = ended.get(n.id) || {}; for (const [k, v] of Object.entries(g.stats)) if (!/latency/.test(k)) t[k] = (t[k] || 0) + v; ended.set(n.id, t); }
// A window that goes away, reloads or crashes lets go of its cameras (a reloaded page asks again for what it shows).
function release(wc, why) {
  for (const x of netcams.values()) { const g = x.out.get(wc); if (g) { keepTotals(x, g); x.out.delete(wc); } if (x.subs.delete(wc)) { netcamIdle(x); if (why) log('info', `network camera ${(netcamCfg[x.id] || {}).name || x.id}: released by a window (${why})`); } }
}
// A camera that stays connected but stops sending, or never starts: stop FFmpeg; its ending restarts it.
function netcamWatch(n) {
  if (!n.proc || n.stall) return;
  const t = Date.now(), name = (netcamCfg[n.id] || {}).name || n.id;
  if (n.state === 'live' && t - (n.lastFrame || t) > LIMITS.stallMs) n.stall = 'the picture stopped: reconnecting';
  else if (n.state === 'connecting' && t - (n.startedAt || t) > LIMITS.connectMs) n.stall = 'no picture yet: trying again';
  else return;
  log('warn', `network camera ${name}: ${n.stall}`);
  try { n.proc.kill(); } catch {}
}
function netcamStop(n){ clearTimeout(n.retry); n.retry = null; n.asking = null; if (n.proc) { const p = n.proc; n.proc = null; try { p.kill(); } catch {} } n.state = 'off'; }
function netcamIdle(n){ clearTimeout(n.stopT); if (!n.subs.size) n.stopT = setTimeout(() => { if (!n.subs.size) { netcamStop(n); log('info', `network camera ${(netcamCfg[n.id] || {}).name || n.id}: stopped (not shown)`); } }, 5000); }
function stopAll() { for (const n of netcams.values()) { n.subs.clear(); netcamStop(n); } }
// For diagnostics
const running = () => [...netcams.values()].filter(n => n.proc).length;
// Per camera: its FFmpeg, and the pictures to its windows (totals include windows that have let go).
const summary = () => [...netcams.values()].map(n => {
  const gates = [...n.out.values()], tot = k => gates.reduce((s, g) => s + g.stats[k], 0) + ((ended.get(n.id) || {})[k] || 0);
  const lat = gates.filter(g => g.stats.acked);
  return { id: n.id, state: n.state, error: n.error, fps: n.state === 'live' ? n.fps || 0 : 0, restarts: Math.max(0, (n.starts || 1) - 1), reconnectTries: n.tries || 0,
    shownIn: n.subs.size, gates: n.out.size, pid: n.proc ? n.proc.pid : null, process: n.proc ? 'running' : n.retry ? 'waiting to reconnect' : 'stopped',
    received: n.frames || 0, sent: tot('sent'), acked: tot('acked'), peakInFlight: gates.reduce((m, g) => Math.max(m, g.stats.peakInFlight), 0), skipped: tot('skipped'), timeouts: tot('timeouts'), badAcks: tot('badAcks'), probes: tot('probes'),
    suspensions: tot('suspensions'), suspendedNow: gates.filter(g => g.suspended).length, droppedWhileSuspended: tot('droppedWhileSuspended'),
    waiting: gates.filter(g => g.pending !== null).length, onTheirWay: gates.reduce((s, g) => s + g.inFlight(), 0), staleAcks: tot('staleAcks'), resubscribes: tot('resubscribes'),
    ackMs: lat.length ? Math.round(lat.reduce((s, g) => s + g.stats.latencyMs, 0) / lat.length) : null, ackMaxMs: lat.length ? Math.max(...lat.map(g => g.stats.latencyMaxMs)) : null,
    pendingBytes: n.split && n.proc ? n.split.pending : 0, splitDropped: n.split ? n.split.dropped : 0 };
});

function register() {
  ipc.on('netcam-config', 'main', (_e, list) => {
    if (!Array.isArray(list)) return;
    const next = {}, prev = netcamCfg;
    for (const c of list.slice(0, 32)) if (c && typeof c.id === 'string' && /^(rtsps?|srt|rtmps?|https?|udp|rtp):\/\//i.test(String(c.url || '')))
      next[c.id] = { url: String(c.url).slice(0, 500), user: String(c.user || '').slice(0, 100), name: String(c.name || '').slice(0, 60), w: +c.w || 1280, h: +c.h || 720, fps: +c.fps || 30, transport: c.transport === 'udp' ? 'udp' : 'tcp' };
    netcamCfg = next;
    for (const [id, n] of netcams) if (JSON.stringify(prev[id]) !== JSON.stringify(next[id]) && n.subs.size) { netcamStop(n); netcamStart(n); }
  });
  ipc.handle('netcam-pass', 'main', (_e, id, pass) => {
    if (typeof id !== 'string') return false;
    if (!setSecret(id, pass)) return false;
    const n = netcams.get(id); if (n && (n.proc || n.retry || n.asking)) { netcamStop(n); if (n.subs.size) netcamStart(n); }
    return true;
  }, false);
  ipc.handle('netcam-has-pass', 'main', (_e, id) => typeof id === 'string' && hasSecret(id), false);
  ipc.on('netcam-sub', 'app', (e, id, on) => {
    if (typeof id !== 'string' || id.length > 64) return;
    let n = netcams.get(id); if (!n) { n = { id, subs: new Set(), out: new Map(), state: 'off', error: '' }; netcams.set(id, n); }
    const wc = e.sender;
    // one 'destroyed' listener per window, however often it shows and hides cameras
    if (on && !watched.has(wc)) { watched.add(wc);
      wc.once('destroyed', () => release(wc));
      wc.on('render-process-gone', () => release(wc, 'its page stopped'));
      wc.on('did-start-navigation', d => { if (d && d.isMainFrame && !d.isSameDocument) release(wc, 'reloaded'); });
    }
    // asking again: a new round for this window, but pictures still on their way to it keep counting (frame-gate.js)
    if (on) { n.subs.add(wc); const g = n.out.get(wc); if (g) g.reset();
      clearTimeout(n.stopT); if (!n.proc && !n.retry && !n.asking) netcamStart(n); else wc.send('netcam-state', { id, state: n.state, error: n.error }); }
    // letting go: the gate is kept while pictures are still on their way to the window, so hiding and showing a camera
    // again can't be used to send more; it goes when the window reloads or closes (release), or with nothing on its way
    else { n.subs.delete(wc); const g = n.out.get(wc); if (g) { g.pending = null; if (!g.inFlight()) { keepTotals(n, g); n.out.delete(wc); } } netcamIdle(n); }
  });
  ipc.on('netcam-ack', 'app', (e, id, seq) => { const n = netcams.get(id); if (n) acked(n, e.sender, seq); });
  app.on('before-quit', stopAll);
  setInterval(() => { for (const n of netcams.values()) {
    n.fps = (n.frames || 0) - (n.f0 || 0); n.f0 = n.frames || 0; netcamWatch(n);
    for (const [wc, g] of n.out) {
      if (wc.isDestroyed()) { keepTotals(n, g); n.out.delete(wc); continue; }
      const r = g.tick();
      if (r.suspended) log('warn', `network camera ${(netcamCfg[n.id] || {}).name || n.id}: a window stopped answering for ${Math.round(LIMITS.suspendMs / 1000)} s; pictures paused for it`);
      deliver(n, wc, r.send);
    }
  } }, 1000).unref();
}
// The peak of unanswered pictures is measured again from now, for one camera (tests: one period at a time).
const resetPeaks = id => { const n = netcams.get(id); if (n) for (const g of n.out.values()) g.resetPeak(); return !!n; };
module.exports = { register, running, summary, stopAll, LIMITS, resetPeaks };
