"use strict";
/* --- The stream's sound, and recording (they run in the Stream window, the picture that is streamed and recorded).
   Sound sources are audio inputs: a soundboard feed through a USB interface, a camera's microphone, anything
   Windows lists. Each has a level (dB), mute, a delay to line it up with the picture (lip sync) and can follow a
   camera: it is only heard while that camera is on the stream. The mix goes into recordings and, if chosen, to an
   audio output (e.g. a virtual cable into OBS). Meters are sent to the Production window ten times a second.
   The mix settings arrive with each live message (live.mix, made in the control window by mixPayload()). --- */
const SND = {ctx: null, master: null, an: null, dest: null, src: new Map(), sink: '', mix: null, meterT: 0};
const dbLin = db => db <= -60 ? 0 : Math.pow(10, db / 20);
function sndCtx(){
  if (SND.ctx) return SND.ctx;
  const c = SND.ctx = new AudioContext({latencyHint: 'playback', sampleRate: 48000});
  SND.master = c.createGain(); SND.an = c.createAnalyser(); SND.an.fftSize = 1024; SND.dest = c.createMediaStreamDestination();
  SND.master.connect(SND.an); SND.master.connect(SND.dest);
  // the mix is only played out loud when an output is chosen (otherwise it would echo in the room)
  c.setSinkId && c.setSinkId({type: 'none'}).catch(() => {});
  SND.master.connect(c.destination);
  navigator.mediaDevices.addEventListener('devicechange', () => SND.mix && soundEngine(SND.mix, true));
  SND.meterT = setInterval(sndMeters, 100);
  return c;
}
async function sndOpen(s){
  const e = {id: s.id, deviceId: s.deviceId, state: 'opening', error: ''};
  SND.src.set(s.id, e);
  try {
    const st = await navigator.mediaDevices.getUserMedia({audio: {deviceId: {exact: s.deviceId}, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2}, video: false});
    if (SND.src.get(s.id) !== e) { st.getTracks().forEach(t => t.stop()); return; }
    const c = sndCtx();
    e.stream = st; e.node = c.createMediaStreamSource(st); e.delay = c.createDelay(2); e.gain = c.createGain(); e.an = c.createAnalyser(); e.an.fftSize = 1024;
    e.gain.gain.value = 0;
    e.node.connect(e.delay); e.delay.connect(e.gain); e.gain.connect(e.an); e.gain.connect(SND.master);
    st.getAudioTracks().forEach(t => t.addEventListener('ended', () => { if (SND.src.get(s.id) === e) { sndDrop(s.id); e.retry = setTimeout(() => SND.mix && soundEngine(SND.mix, true), 3000); } }));
    e.state = 'ok'; sndApply();
  } catch (err) { e.state = 'error'; e.error = err.name === 'NotFoundError' || err.name === 'OverconstrainedError' ? 'not connected' : err.name === 'NotReadableError' ? 'in use by another program' : err.message;
    e.retry = setTimeout(() => { if (SND.src.get(s.id) === e) { SND.src.delete(s.id); SND.mix && soundEngine(SND.mix); } }, 4000); }
}
function sndDrop(id){ const e = SND.src.get(id); if (!e) return; clearTimeout(e.retry);
  try { e.gain && e.gain.disconnect(); e.node && e.node.disconnect(); } catch {}
  e.stream && e.stream.getTracks().forEach(t => t.stop()); SND.src.delete(id); }
function soundEngine(mix, force){
  SND.mix = mix;
  if (!mix) { for (const id of [...SND.src.keys()]) sndDrop(id); return; }
  if (!mix.sources.length && !SND.ctx) return;
  sndCtx();
  if (SND.ctx.state === 'suspended') SND.ctx.resume().catch(() => {});
  for (const id of [...SND.src.keys()]) { const s = mix.sources.find(x => x.id === id); if (!s || s.deviceId !== SND.src.get(id).deviceId || (force && SND.src.get(id).state === 'error')) sndDrop(id); }
  for (const s of mix.sources) if (!SND.src.has(s.id)) sndOpen(s);
  if ((mix.sink || '') !== SND.sink && SND.ctx.setSinkId) { SND.sink = mix.sink || '';
    SND.ctx.setSinkId(SND.sink ? SND.sink : {type: 'none'}).catch(() => { SND.sink = ''; }); }
  sndApply();
}
// levels, mutes, delays and audio-follows-video; changes glide over 50 ms so they never click
function sndApply(){
  const m = SND.mix; if (!m || !SND.ctx) return; const t = SND.ctx.currentTime;
  for (const s of m.sources) { const e = SND.src.get(s.id); if (!e || !e.gain) continue;
    const away = s.follow && !m.onAir.includes(s.follow);
    e.gain.gain.setTargetAtTime(s.mute || away ? 0 : dbLin(+s.gain || 0), t, away ? .25 : .05);
    e.delay.delayTime.setTargetAtTime(Math.max(0, Math.min(2, (+s.delay || 0) / 1000)), t, .05); }
  SND.master.gain.setTargetAtTime(m.master.mute || m.muted ? 0 : dbLin(+m.master.gain || 0), t, .05);
}
function sndPeak(an){ if (!an) return -60; const a = new Float32Array(an.fftSize); an.getFloatTimeDomainData(a); let p = 0; for (const v of a) p = Math.max(p, Math.abs(v)); return p > 0 ? Math.max(-60, Math.round(20 * Math.log10(p) * 10) / 10) : -60; }
function sndMeters(){
  const lv = {master: sndPeak(SND.an)}, st = {};
  for (const [id, e] of SND.src) { lv[id] = sndPeak(e.an); st[id] = e.state === 'error' ? e.error : e.state; }
  rsend({type: 'meters', lv, st, rec: REC ? {mime: REC.mime} : null});
}

/* --- recording: the main process starts it (so this window may capture itself) and writes the file --- */
let REC = null;
async function recBegin(){   // called by the main process
  if (REC) return {ok: true, mime: REC.mime, ext: REC.ext};
  try {
    const vs = await navigator.mediaDevices.getDisplayMedia({video: {frameRate: 30, width: {ideal: 1920}, height: {ideal: 1080}, resizeMode: 'crop-and-scale'}, audio: false});
    sndCtx(); if (SND.ctx.state === 'suspended') await SND.ctx.resume();
    // MKV with H.264 (like OBS's default): written every second, so a crash or power cut keeps all but the last second.
    // (Chromium's MP4 recorder keeps everything in memory until it stops, so it isn't used.)
    const mime = ['video/x-matroska;codecs=avc1,opus', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const mr = new MediaRecorder(new MediaStream([...vs.getVideoTracks(), ...SND.dest.stream.getAudioTracks()]), {mimeType: mime, videoBitsPerSecond: 8000000, audioBitsPerSecond: 192000});
    let chain = Promise.resolve();   // pieces go to the file in order
    mr.ondataavailable = e => { if (e.data.size) chain = chain.then(() => e.data.arrayBuffer()).then(b => host.recChunk(new Uint8Array(b))); };
    mr.onstop = () => chain.then(() => { host.recEnd(REC && REC.why || ''); vs.getTracks().forEach(t => t.stop()); REC = null; });
    vs.getVideoTracks()[0].addEventListener('ended', () => recEnd('the picture stopped'));
    REC = {mr, mime, ext: mime.includes('matroska') ? 'mkv' : 'webm'};
    mr.start(1000);
    return {ok: true, mime, ext: REC.ext};
  } catch (e) { return {ok: false, error: e.message || String(e)}; }
}
function recEnd(why){ if (!REC) return false; REC.why = why || ''; if (REC.mr.state !== 'inactive') REC.mr.stop(); return true; }
