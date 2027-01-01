"use strict";
/* --- Video sources: cameras the computer sees (USB webcams, capture cards, the Mevo in webcam mode, and NDI
   sources shown as a webcam by NDI Tools' Webcam Input). Every window keeps one feed per camera and shares it,
   reconnects by itself when a camera comes back, and lets go of a camera nobody is showing.
   See docs/LIVE_VIDEO_ARCHITECTURE.md. --- */
const CAM_RES = [['1280x720', '720p (1280 × 720)'], ['1920x1080', '1080p (1920 × 1080)'], ['3840x2160', '4K (3840 × 2160)']];
const CAM_FPS = [24, 25, 30, 50, 60];
const CAM_START_MS = 4000;   // how long a cut waits for a camera that is still starting
const CAM_WORDS_MS = 1200;   // and how long the words that change with it do (output/stage.js)
const camFeeds = new Map();   // key -> {key, stream, promise, error, since}
const camKey = d => [d.deviceId || '', d.w || '', d.h || '', d.fps || ''].join('|');
function camConstraints(d){
  const v = {};
  if (d.deviceId) v.deviceId = {exact: d.deviceId};
  if (+d.w) v.width = {ideal: +d.w}; if (+d.h) v.height = {ideal: +d.h}; if (+d.fps) v.frameRate = {ideal: +d.fps};
  return {video: Object.keys(v).length ? v : true, audio: false};   // camera sound comes later (audio mixer); the soundboard feed is used meanwhile
}
// one shared feed per camera and settings; resolves to a MediaStream, or null when the camera can't be opened right now
let camReleased = false;
function camFeed(d){
  if (camReleased) return Promise.resolve(null);
  if (/^net:/.test(d.deviceId || '')) return Promise.resolve(netFeed(d));
  const key = camKey(d); let f = camFeeds.get(key);
  if (f && f.stream && f.stream.getVideoTracks().some(t => t.readyState === 'live')) return Promise.resolve(f.stream);
  if (f && f.promise) return f.promise;
  f = {key, stream: null, error: '', since: Date.now()}; camFeeds.set(key, f);
  f.promise = (navigator.mediaDevices?.getUserMedia ? navigator.mediaDevices.getUserMedia(camConstraints(d)) : Promise.reject(new Error('no camera support')))
    .then(s => { f.stream = s; f.error = ''; f.promise = null;
      for (const t of s.getVideoTracks()) { t.addEventListener('ended', () => { if (camFeeds.get(key) === f) camFeeds.delete(key); camWake(); });
        t.addEventListener('mute', () => { f.muted = Date.now(); }); t.addEventListener('unmute', () => { f.muted = 0; }); }
      return s; })
    .catch(e => { f.error = camErrorText(e); camLastError.set(key, f.error); f.promise = null; camFeeds.delete(key); return null; });
  return f.promise;
}
function camErrorText(e){
  const n = e && e.name;
  return n === 'NotFoundError' || n === 'OverconstrainedError' ? 'not connected'
    : n === 'NotReadableError' || n === 'AbortError' ? 'in use by another program, or not responding'
    : n === 'NotAllowedError' || n === 'SecurityError' ? 'not allowed' : (e && e.message) || 'not available';
}
// cameras on this computer; names need camera permission, which a short look at the first camera gives
async function camDevices(){
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  let list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  if (list.length && list.every(d => !d.label)) {
    try { const s = await navigator.mediaDevices.getUserMedia({video: true, audio: false}); s.getTracks().forEach(t => t.stop()); } catch {}
    list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  }
  return list.map((d, i) => ({deviceId: d.deviceId, label: d.label || `Camera ${i + 1}`}));
}
// is this camera working in this window? 'live', 'opening', or 'off' (with the reason)
function camHealth(d){
  if (/^net:/.test(d.deviceId || '')) { const n = netFeeds.get(d.deviceId.slice(4)), st = netStates.get(d.deviceId.slice(4));
    if (st && st.state === 'error') return {state: 'off', error: st.error};
    if (n && Date.now() - n.last < 2000) return {state: 'live', muted: 0};
    if (n && n.last && st && st.state === 'live') return {state: 'live', muted: n.last};   // pictures stopped arriving: shown like a camera that went quiet
    return {state: n ? 'opening' : 'off', error: 'not connected'}; }
  const f = camFeeds.get(camKey(d));
  if (f && f.stream && f.stream.getVideoTracks().some(t => t.readyState === 'live')) return {state: 'live', muted: f.muted || 0};
  if (f && f.promise) return {state: 'opening'};
  return {state: 'off', error: (f && f.error) || camLastError.get(camKey(d)) || 'not connected'};
}
const camLastError = new Map();
// frames actually arriving at a picture: frames a second, and how long since the last one (a frozen camera stops sending)
function camMeter(v){
  const m = {fps: 0, last: 0, n: 0, t0: performance.now()};
  if (!v.requestVideoFrameCallback) return m;
  const tick = () => { m.n++; m.last = performance.now(); const dt = m.last - m.t0;
    if (dt >= 1000) { m.fps = Math.round(m.n * 1000 / dt); m.n = 0; m.t0 = m.last; }
    if (v.isConnected || !m.last) v.requestVideoFrameCallback(tick); };
  v.requestVideoFrameCallback(tick);
  return m;
}
// what a live feed is actually giving: size, frame rate and the sizes the camera offers
function camInfo(stream){
  const t = stream && stream.getVideoTracks()[0]; if (!t) return null;
  const s = t.getSettings ? t.getSettings() : {}, c = t.getCapabilities ? t.getCapabilities() : {};
  return {w: s.width || 0, h: s.height || 0, fps: s.frameRate ? Math.round(s.frameRate) : 0, maxW: c.width?.max || 0, maxH: c.height?.max || 0, maxFps: c.frameRate?.max || 0, label: t.label || ''};
}
/* Network cameras (RTSP / SRT): the main process runs FFmpeg and sends JPEG pictures here. Each picture is decoded and
   written as a frame of a video track of our own (MediaStreamTrackGenerator), which is an ordinary video feed, so
   everything that shows a USB camera shows these the same way. (A canvas with captureStream() lost about a third of
   the frames; it is kept only for a browser without the track generator.) */
const netFeeds = new Map(), netStates = new Map();   // id -> {stream, write, last, frames, busy, since}; id -> {state, error}
function netFeed(d){
  const id = d.deviceId.slice(4); let n = netFeeds.get(id);
  if (n) return n.stream;
  if (!host || !host.netcamSub) { netStates.set(id, {state: 'error', error: 'network cameras work in the SanctuaryCue app only'}); return null; }
  n = {id, last: 0, frames: 0, busy: false, since: Date.now()};
  if (typeof MediaStreamTrackGenerator === 'function' && typeof VideoFrame === 'function') {
    const gen = new MediaStreamTrackGenerator({kind: 'video'}), w = gen.writable.getWriter();
    n.stream = new MediaStream([gen]);
    n.write = async b => { const f = new VideoFrame(b, {timestamp: Math.round(performance.now() * 1000)}); try { await w.write(f); } finally { f.close(); } };
  } else {
    const canvas = document.createElement('canvas'); canvas.width = +d.w || 1280; canvas.height = +d.h || 720;
    const ctx = canvas.getContext('2d'); n.stream = canvas.captureStream(Math.max(5, +d.fps || 30));
    n.write = async b => { const w = b.displayWidth || b.width, h = b.displayHeight || b.height; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } ctx.drawImage(b, 0, 0); };
  }
  netFeeds.set(id, n); host.netcamSub(id, true);
  return n.stream;
}
// A camera's JPEG as a picture. Decoded straight from memory (1.46): as a Blob, each picture waited for Electron's
// background thread, and every camera stopped for half a second while a big library was being stored.
async function netPicture(bytes){
  if (typeof ImageDecoder !== 'function') return createImageBitmap(new Blob([bytes], {type: 'image/jpeg'}));
  const d = new ImageDecoder({data: bytes, type: 'image/jpeg'}); try { return (await d.decode()).image; } finally { d.close(); }
}
if (host && host.onNetcamFrame) {
  // Each picture is acknowledged once drawn (or skipped), so the main process sends the next one only then: no queue
  // of old pictures can build up here (see netcams.js).
  const ack = (id, seq) => host.netcamAck && host.netcamAck(id, seq);
  host.onNetcamFrame(async (id, bytes, seq) => {
    const n = netFeeds.get(id); if (!n) return ack(id, seq);
    if (n.busy) { n.skipped = (n.skipped || 0) + 1; return ack(id, seq); }   // still drawing (a lost reply): skip rather than fall behind
    n.busy = true;
    try { const b = await netPicture(bytes);
      try { await n.write(b); } finally { b.close(); } const first = !n.last; n.last = Date.now(); n.frames++; if (first || (netStates.get(id) || {}).state !== 'live') { netStates.set(id, {id, state: 'live', error: ''}); if (first) camWake(); } } catch { n.errors = (n.errors || 0) + 1; }
    n.busy = false; ack(id, seq);
  });
  host.onNetcamState(s => { netStates.set(s.id, s); camWake(); });
}
// Cameras a screen will need next (1.46.3): kept running in a tiny hidden picture, so a cut to one of them is immediate.
// One no longer wanted is let go of a few seconds later, when the picture that took over has long been drawn.
const camWarmed = new Map();   // camKey -> {el, drop}
function camWarm(list){
  const want = new Map((list || []).map(d => [camKey(d), d]));
  for (const [k, d] of want) { const w = camWarmed.get(k); if (w) { clearTimeout(w.drop); w.drop = 0; continue; }
    const el = camPicture(d, {label: false}); el.classList.add('camwarm'); el.style.cssText = 'position:fixed;left:-50px;top:0;width:16px;height:9px;opacity:0;pointer-events:none';
    document.body.appendChild(el); camWarmed.set(k, {el, drop: 0}); }
  for (const [k, w] of camWarmed) if (!want.has(k) && !w.drop) w.drop = setTimeout(() => { camWarmed.delete(k); w.el.remove(); w.el.letGo(); }, 3000);
}
// screens and previews redraw cameras that were waiting when something changes (a camera plugged in or back)
const camWaiters = new Set();
function camWake(){ for (const fn of [...camWaiters]) fn(); }
/* A picture taken off the screen lets go of everything (1.36). Each cut makes a new picture and drops the old one; the
   old one's waiter stayed in camWaiters while its camera was working (it only left when it was woken, after a camera
   problem), and with it the box, its <video> and the live feed it was still playing: about 16,000 DOM nodes a minute
   of cuts in the stress test, and the window's memory growing by gigabytes an hour. A picture is let go once it has
   been on the page and is no longer, or if it was never put on the page within 15 s (a cut replaced before it showed). */
function camSweep(){
  for (const fn of [...camWaiters]) { const b = fn.box; if (!b) continue;
    if (b.isConnected) { b.camSeen = true; continue; }
    if (b.camSeen || Date.now() - b.camMade > 15000) fn.release(); }
}
if (navigator.mediaDevices?.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => setTimeout(camWake, 600));
// let go of cameras no picture uses (the camera light goes off); a feed shown again is reopened
setInterval(() => {
  camSweep();
  const used = new Set([...document.querySelectorAll('video')].map(v => v.srcObject).filter(Boolean));
  for (const [k, f] of camFeeds) if (f.stream && !used.has(f.stream) && Date.now() - f.since > 8000) { f.stream.getTracks().forEach(t => t.stop()); camFeeds.delete(k); }
  for (const [id, n] of netFeeds) if (!used.has(n.stream) && Date.now() - n.since > 8000) { n.stream.getTracks().forEach(t => t.stop()); netFeeds.delete(id); host.netcamSub(id, false); }
}, 4000);

// Digital framing (pan, tilt and zoom on the picture itself): z = zoom (1 = whole picture), x / y = -1…1 across what the zoom leaves
function camFrameCss(fr){
  const z = Math.max(1, Math.min(4, +(fr && fr.z) || 1)), x = Math.max(-1, Math.min(1, +(fr && fr.x) || 0)), y = Math.max(-1, Math.min(1, +(fr && fr.y) || 0));
  const m = (z - 1) / 2 * 100 / z;   // translate is applied before the scale, so in the picture's own size
  return `scale(${z}) translate(${(-x * m).toFixed(3)}%, ${(-y * m).toFixed(3)}%)`;
}
// a live camera picture, for the screens and the operator's previews; keeps trying while it is on screen
function camPicture(d, {frame, label = true, hold = false, onInfo} = {}){
  const box = document.createElement('div'); box.className = 'bgfill campic' + (hold ? ' hold' : ''); box.dataset.cam = camKey(d);
  const v = document.createElement('video'); Object.assign(v, {muted: true, autoplay: true, playsInline: true}); v.muted = true;
  const note = document.createElement('div'); note.className = 'camnote';
  box.append(v, note);
  if (frame) v.style.transform = camFrameCss(frame);
  let tries = 0, timer = 0, gone = false, failed = false; const waiting = new Set(), answer = () => { for (const fn of [...waiting]) fn(); };
  const attach = async () => {
    clearTimeout(timer); if (gone) return;
    if (tries && !box.isConnected && box.camSeen) { attach.release(); return; }
    tries++;
    const s = await camFeed(d); if (gone) return;   // let go while the feed was opening
    const net = s && /^net:/.test(d.deviceId || '') ? camHealth(d) : null;   // a network camera's feed exists while it connects: say how it is doing
    failed = !s || !!(net && net.state === 'off'); if (failed) answer();
    if (net && net.state !== 'live') { if (v.srcObject !== s) { v.srcObject = s; v.play().catch(() => {}); } box.classList.add('off');
      note.textContent = label ? `📡 ${d.name || 'Camera'}: ${net.state === 'opening' ? 'connecting…' : net.error + ' · trying again…'}` : ''; onInfo && onInfo(null); }
    else if (s) { if (v.srcObject !== s) { v.srcObject = s; v.play().catch(() => {}); } note.textContent = ''; box.classList.remove('off'); onInfo && onInfo(camInfo(s)); }
    else { box.classList.add('off'); note.textContent = label ? `📷 ${d.name || 'Camera'}: ${camFeeds.get(camKey(d))?.error || 'not connected'} · trying again…` : '';
      onInfo && onInfo(null); timer = setTimeout(attach, Math.min(10000, 2000 + tries * 1000)); }
  };
  attach.box = box; box.camMade = Date.now();
  attach.release = () => { gone = true; clearTimeout(timer); camWaiters.delete(attach); v.pause(); v.srcObject = null; answer(); };
  box.letGo = attach.release;
  camWaiters.add(attach); attach();
  box.setFrame = fr => { v.style.transform = camFrameCss(fr); };
  box.setFreeze = on => { if (on) v.pause(); else if (v.paused && v.srcObject) v.play().catch(() => {}); };
  box.video = v;
  // Resolves once the picture shows a frame, so a cut never shows black while the camera starts: the picture before stays
  // until then. At once when the camera can't be opened, and after CAM_START_MS at the latest. (Until 1.46.2 it was 1.2 s,
  // which many USB cameras need longer than.)
  box.ready = (ms = CAM_START_MS) => new Promise(r => { if (v.readyState >= 2 || failed || gone) return r();
    const done = () => { clearTimeout(t); waiting.delete(done); v.removeEventListener('loadeddata', done); r(); }, t = setTimeout(done, ms); waiting.add(done); v.addEventListener('loadeddata', done); });
  return box;
}
// The page is about to close (an output in its own process, 1.37): its cameras are stopped first and none opened again.
// Called by the main process just before it closes the window (windows.js closeGently).
function camReleaseAll(){
  camReleased = true;
  for (const f of camFeeds.values()) if (f.stream) f.stream.getTracks().forEach(t => t.stop());
  camFeeds.clear();
  return true;
}
