"use strict";
/* --- Video sources: cameras the computer sees (USB webcams, capture cards, the Mevo in webcam mode, and NDI
   sources shown as a webcam by NDI Tools' Webcam Input). Every window keeps one feed per camera and shares it,
   reconnects by itself when a camera comes back, and lets go of a camera nobody is showing.
   See docs/LIVE_VIDEO_ARCHITECTURE.md. --- */
const CAM_RES = [['1280x720', '720p (1280 × 720)'], ['1920x1080', '1080p (1920 × 1080)'], ['3840x2160', '4K (3840 × 2160)']];
const CAM_FPS = [24, 25, 30, 50, 60];
const camFeeds = new Map();   // key -> {key, stream, promise, error, since}
const camKey = d => [d.deviceId || '', d.w || '', d.h || '', d.fps || ''].join('|');
function camConstraints(d){
  const v = {};
  if (d.deviceId) v.deviceId = {exact: d.deviceId};
  if (+d.w) v.width = {ideal: +d.w}; if (+d.h) v.height = {ideal: +d.h}; if (+d.fps) v.frameRate = {ideal: +d.fps};
  return {video: Object.keys(v).length ? v : true, audio: false};   // camera sound comes later (audio mixer); the soundboard feed is used meanwhile
}
// one shared feed per camera and settings; resolves to a MediaStream, or null when the camera can't be opened right now
function camFeed(d){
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
// screens and previews redraw cameras that were waiting when something changes (a camera plugged in or back)
const camWaiters = new Set();
function camWake(){ for (const fn of [...camWaiters]) fn(); }
if (navigator.mediaDevices?.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => setTimeout(camWake, 600));
// let go of cameras no picture uses (the camera light goes off); a feed shown again is reopened
setInterval(() => {
  const used = new Set([...document.querySelectorAll('video')].map(v => v.srcObject).filter(Boolean));
  for (const [k, f] of camFeeds) if (f.stream && !used.has(f.stream) && Date.now() - f.since > 8000) { f.stream.getTracks().forEach(t => t.stop()); camFeeds.delete(k); }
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
  let tries = 0, timer = 0;
  const attach = async () => {
    clearTimeout(timer); if (tries && !box.isConnected) { camWaiters.delete(attach); return; }
    tries++;
    const s = await camFeed(d);
    if (s) { if (v.srcObject !== s) { v.srcObject = s; v.play().catch(() => {}); } note.textContent = ''; box.classList.remove('off'); onInfo && onInfo(camInfo(s)); }
    else { box.classList.add('off'); note.textContent = label ? `📷 ${d.name || 'Camera'}: ${camFeeds.get(camKey(d))?.error || 'not connected'} · trying again…` : '';
      onInfo && onInfo(null); timer = setTimeout(attach, Math.min(10000, 2000 + tries * 1000)); }
  };
  camWaiters.add(attach); attach();
  box.setFrame = fr => { v.style.transform = camFrameCss(fr); };
  box.setFreeze = on => { if (on) v.pause(); else if (v.paused && v.srcObject) v.play().catch(() => {}); };
  box.video = v;
  // resolves once the picture shows a frame (or after ms), so a cut never shows black while the camera starts
  box.ready = (ms = 1200) => new Promise(r => { if (v.readyState >= 2) return r(); const t = setTimeout(r, ms); v.addEventListener('loadeddata', () => { clearTimeout(t); r(); }, {once: true}); });
  return box;
}
