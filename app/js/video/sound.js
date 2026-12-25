"use strict";
/* --- The stream's sound, and recording (they run in the Stream window, the picture that is streamed and recorded).
   Sound sources are audio inputs: a soundboard feed through a USB interface, a camera's microphone, anything
   Windows lists. Each device is opened once, however many sources use it (left = the pastor, right = the music).
   A source goes: its channels → input gain → [low cut] → [equalizer] → [gate, compressor] → pan → delay → level, and
   from there to the stream mix and, if chosen, the room mix; the headphones hear sources switched to solo, before their
   level. What is in [ ] exists only while it is switched on (1.42), so a plain source costs what it did before.
   A source can follow a camera: it is only heard while that camera is on the stream. The stream mix goes into
   recordings and, if chosen, to an audio output (e.g. a virtual cable into OBS). Privacy mutes the stream mix only.
   Meters are sent ten times a second. The settings arrive with each live message (live.mix, made in the control window
   by mixPayload(); audio/model.js says what is in them). --- */
const SND = {ctx: null, master: null, dest: null, cap: new Map(), src: new Map(), out: {}, sink: '', mix: null, meterT: 0, wk: null, buf: null};
const dbLin = db => db <= -60 ? 0 : Math.pow(10, db / 20), SND_QUIET = -55;
function sndCtx(){
  if (SND.ctx) return SND.ctx;
  const c = SND.ctx = new AudioContext({latencyHint: 'playback', sampleRate: 48000});
  SND.master = c.createGain(); SND.dest = c.createMediaStreamDestination(); SND.end = c.createDelay(2); SND.tap = sndTap(SND.end);
  SND.master.connect(SND.end); SND.end.connect(SND.dest);
  // the mix is only played out loud when an output is chosen (otherwise it would echo in the room)
  c.setSinkId && c.setSinkId({type: 'none'}).catch(() => {});
  SND.end.connect(c.destination);
  navigator.mediaDevices.addEventListener('devicechange', () => { clearTimeout(SND.dcT); SND.dcT = setTimeout(() => SND.mix && soundEngine(SND.mix, true), 400); });
  c.addEventListener('statechange', () => { if (c.state !== 'running' && c.state !== 'closed') setTimeout(() => c.resume().catch(() => {}), 500); });   // Windows took the sound device away for a moment
  SND.meterT = setInterval(sndMeters, 100);
  // Windows' sound was away for longer than that one try (1.46.1): asked again until it runs
  setInterval(() => { if (SND.mix && c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => {}); }, 3000);
  return c;
}
// Levels of both sides: the last 170 ms, so nothing between two readings is missed. One buffer serves all of them.
function sndTap(node){ const c = SND.ctx, sp = c.createChannelSplitter(2), a = [0, 1].map(i => { const an = c.createAnalyser(); an.fftSize = 8192; sp.connect(an, i); return an; }); node.connect(sp); return {a, sp, node}; }
function sndLevel(t){ if (!t) return {p: -60, l: -60, r: -60, rms: -60}; const b = SND.buf ||= new Float32Array(8192), pk = [0, 0]; let sq = 0;
  t.a.forEach((an, i) => { an.getFloatTimeDomainData(b); let p = 0, s = 0; for (let k = 0; k < 8192; k++) { const v = b[k], a = v < 0 ? -v : v; if (a > p) p = a; s += v * v; } pk[i] = p; sq = Math.max(sq, s / 8192); });
  const d = v => v > .001 ? Math.round(200 * Math.log10(v)) / 10 : -60; return {p: d(Math.max(pk[0], pk[1])), l: d(pk[0]), r: d(pk[1]), rms: d(Math.sqrt(sq)), clip: Math.max(pk[0], pk[1]) >= .9995}; }
const sndUntap = t => { if (t) try { t.node.disconnect(t.sp); t.sp.disconnect(); } catch {} };
// gate, compressor and limiter live in the audio thread; its code is loaded once, when the first of them is switched on
const sndWorklet = () => SND.wk ||= (async () => { const u = URL.createObjectURL(new Blob([SC_WORKLET()], {type: 'text/javascript'})); try { await SND.ctx.audioWorklet.addModule(u); return true; } catch (e) { host && host.log && host.log('error', 'sound processing could not start: ' + e.message);
  setTimeout(() => { SND.wk = null; SND.wkOk = SND.wkBad = false; if (SND.mix) soundEngine(SND.mix); }, 30000); return false; }   // 1.46.1: tried again; before, one failure lasted until the window was opened again
  finally { URL.revokeObjectURL(u); } })();
function sndNode(o, onGr){ const n = new AudioWorkletNode(SND.ctx, 'sc-node', {numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', processorOptions: o}); n.port.onmessage = e => onGr(e.data); return n; }
const sndStop = n => { if (n) try { n.port.postMessage({stop: true}); n.port.onmessage = null; n.disconnect(); } catch {} };

/* --- devices --- */
// 1.46.1: a driver that never answers (seen with USB devices taken out while they are being opened) counts as not
// connected after 15 s and is tried again; if it does answer later, that sound is let go of.
const sndSoon = (p, ms = 15000) => new Promise((ok, no) => { const t = setTimeout(() => { p.then(st => st.getTracks().forEach(x => x.stop()), () => {}); no(new Error('the device does not answer')); }, ms); p.then(st => { clearTimeout(t); ok(st); }, e => { clearTimeout(t); no(e); }); });
async function sndCapture(dev, label, need){
  const k = {dev, label, need, state: 'opening', error: '', ch: 0, max: 0, moved: false}; SND.cap.set(dev, k);
  try {
    const devs = await navigator.mediaDevices.enumerateDevices(), d = mixFind(devs, dev, label); if (SND.cap.get(dev) !== k) return;
    k.moved = !!(d && d.deviceId !== dev);   // the same device in another USB socket has another number: found by its name
    const st = await sndSoon(navigator.mediaDevices.getUserMedia({audio: {deviceId: {exact: d ? d.deviceId : dev}, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: need > 2 ? {ideal: need} : 2}, video: false}));
    if (SND.cap.get(dev) !== k) { st.getTracks().forEach(t => t.stop()); return; }
    const c = sndCtx(), t = st.getAudioTracks()[0]; k.stream = st; k.node = c.createMediaStreamSource(st); k.ch = (t.getSettings && t.getSettings().channelCount) || 2; k.max = (t.getCapabilities && t.getCapabilities().channelCount && t.getCapabilities().channelCount.max) || k.ch; k.at = Date.now();
    if (k.ch > 2) k.node.channelInterpretation = 'discrete';
    t.addEventListener('ended', () => { if (SND.cap.get(dev) !== k) return; host && host.log && host.log('warn', `sound: “${label}” stopped`); sndClose(dev); SND.lost ||= new Map(); SND.lost.set(dev, Date.now()); setTimeout(() => SND.mix && soundEngine(SND.mix, true), 1500); });
    if (SND.lost && SND.lost.delete(dev)) host && host.log && host.log('info', `sound: “${label}” is back${k.moved ? ' in another socket' : ''}`);
    k.state = 'ok'; soundEngine(SND.mix);
  } catch (err) { k.state = 'error'; k.error = err.name === 'NotFoundError' || err.name === 'OverconstrainedError' ? 'not connected' : err.name === 'NotReadableError' ? 'in use by another program' : err.name === 'NotAllowedError' ? 'Windows blocks the microphone (Settings → Privacy → Microphone)' : err.message;
    k.retry = setTimeout(() => { if (SND.cap.get(dev) === k) { SND.cap.delete(dev); SND.mix && soundEngine(SND.mix); } }, 4000); }
}
function sndClose(dev){ const k = SND.cap.get(dev); if (!k) return; clearTimeout(k.retry); SND.cap.delete(dev);
  for (const [id, e] of SND.src) if (e.dev === dev) sndDrop(id);
  try { k.node && k.node.disconnect(); } catch {} k.stream && k.stream.getTracks().forEach(t => t.stop()); }

/* --- one source --- */
const sndShape = (s, k, solo) => JSON.stringify([s.ch, s.pair, k.ch, s.pan !== 0, s.cut > 0, s.eq.on ? s.eq.b.map(b => b.g !== 0) : 0, s.gate.on || s.comp.on, s.stream, s.room && !!SND.out.room, solo && !!SND.out.mon]);
function sndBuild(s, k, solo){
  const c = SND.ctx, e = {all: [], gr: 0}, add = n => { e.all.push(n); return n; }, two = k.ch <= 2 && (s.pair || 1) === 1, at = (s.pair - 1) * 2; let n = k.node;
  if (s.ch === 'st' && two) { n = add(c.createGain()); k.node.connect(n); }
  else { const sp = add(c.createChannelSplitter(Math.max(2, k.ch))); k.node.connect(sp, 0); e.sp = sp;
    if (k.ch === 1) { n = add(c.createGain()); sp.connect(n, 0); }   // a one-channel microphone: there is no left or right
    else if (s.ch === 'st') { n = add(c.createChannelMerger(2)); sp.connect(n, Math.min(at, k.ch - 1), 0); sp.connect(n, Math.min(at + 1, k.ch - 1), 1); }
    else if (s.ch === 'mono') { n = add(c.createGain()); n.channelCount = 1; n.channelCountMode = 'explicit'; n.gain.value = .5; sp.connect(n, Math.min(at, k.ch - 1)); sp.connect(n, Math.min(at + 1, k.ch - 1)); }
    else { n = add(c.createGain()); sp.connect(n, Math.min(at + (s.ch === 'r' ? 1 : 0), k.ch - 1)); } }
  const go = x => { n.connect(x); n = add(x); return x; };
  e.trim = go(c.createGain()); e.trim.channelCount = 2; e.trim.channelCountMode = 'explicit'; e.in = sndTap(n);
  if (s.cut > 0) { e.cut = go(c.createBiquadFilter()); e.cut.type = 'highpass'; e.cut.Q.value = -3; }   // (this filter's Q is in dB: −3 is flat, without a bump above the cut)
  if (s.eq.on) e.eq = s.eq.b.map((b, i) => { if (!b.g) return null; const f = go(c.createBiquadFilter()); f.type = MIX_EQ[i].type; return f; });
  if (s.gate.on || s.comp.on) { e.dyn = sndNode({set: {gate: s.gate, comp: s.comp}}, v => { e.gr = v; }); n.connect(e.dyn); n = e.dyn; e.set = JSON.stringify([s.gate, s.comp]); }
  if (s.pan) e.pan = go(c.createStereoPanner());
  e.delay = go(c.createDelay(2)); e.delay.delayTime.value = Math.min(2, (+s.delay || 0) / 1000);
  if (solo && SND.out.mon) n.connect(SND.out.mon.gain);
  e.gain = go(c.createGain()); e.gain.gain.value = 0; e.an = sndTap(n);
  if (s.stream) n.connect(SND.master); if (s.room && SND.out.room) n.connect(SND.out.room.gain);
  e.from = k.node; e.first = e.all[0]; return e;
}
function sndUnbuild(e){ if (!e) return; sndUntap(e.in); sndUntap(e.an); sndStop(e.dyn); try { e.from.disconnect(e.first); } catch {} for (const n of e.all) try { n.disconnect(); } catch {} }
function sndDrop(id){ const e = SND.src.get(id); if (!e) return; SND.src.delete(id); sndUnbuild(e.c); clearTimeout(e.t); sndUnbuild(e.old); }

/* --- the outputs: the stream mix, the room and the headphones --- */
function sndBus(name, want){   // room or mon: their own output device, so they need an element of their own to play them
  const o = SND.out[name]; if (!want) { if (o) { delete SND.out[name]; if (o.all) try { SND.end.disconnect(o.gain); } catch {} o.el.pause(); o.el.srcObject = null; sndUntap(o.tap); sndStop(o.lim); for (const n of [o.gain, o.end, o.dest]) n.disconnect(); o.dest.stream.getTracks().forEach(t => t.stop()); } return null; }
  if (o) return o; const c = SND.ctx, b = SND.out[name] = {gain: c.createGain(), end: c.createGain(), dest: c.createMediaStreamDestination(), el: new Audio(), sink: null, state: ''};
  b.gain.gain.value = 0; b.gain.connect(b.end); b.end.connect(b.dest); b.tap = sndTap(b.end); b.el.srcObject = b.dest.stream; return b; }
async function sndSink(b, id, label, force){ if (!b || (b.sink === id && b.state === 'ok' && !force)) return; b.sink = id; const again = b.n = (b.n || 0) + 1;
  try { const d = id ? mixFind(await navigator.mediaDevices.enumerateDevices(), id, label, 'audiooutput') : null; if (b.n !== again) return; if (id && !d) throw new Error('not connected'); await b.el.setSinkId(d ? d.deviceId : ''); await b.el.play(); if (b.n === again) b.state = 'ok'; }
  catch (e) { if (b.n === again) { b.state = e.message === 'not connected' || e.name === 'NotFoundError' ? 'not connected' : e.message; b.el.pause(); } } }   // never on another device instead: it could be the room's loudspeakers
function sndLimiter(b, from, to, lim){   // b.lim between the two, only while it is on
  if (!!b.lim === !!lim.on) { if (b.lim && b.limC !== lim.ceil) b.lim.port.postMessage({ceil: b.limC = lim.ceil}); return; }
  from.disconnect(b.lim || to); if (b.lim) { sndStop(b.lim); b.lim = null; b.gr = 0; from.connect(to); } else { b.lim = sndNode({limit: true, set: {ceil: b.limC = lim.ceil}}, v => { b.gr = v; }); from.connect(b.lim); b.lim.connect(to); } }
const sndHas = m => m.sources.some(s => s.gate.on || s.comp.on) || m.master.lim.on || (m.room.on && m.room.lim.on);

function soundEngine(mix, force){
  if (mix) mix = {...mixClean(mix), onAir: mix.onAir || [], muted: !!mix.muted, solo: Array.isArray(mix.solo) ? mix.solo : []};
  SND.mix = mix;
  if (!mix) { for (const d of [...SND.cap.keys()]) sndClose(d); if (SND.ctx) { sndBus('room'); sndBus('mon'); } return; }
  if (!mix.sources.length && !SND.ctx) return;
  sndCtx();
  if (SND.ctx.state === 'suspended') SND.ctx.resume().catch(() => {});
  if (sndHas(mix) && !SND.wkOk) return void sndWorklet().then(ok => { SND.wkOk = true; SND.wkBad = !ok; soundEngine(SND.mix, force); });
  if (SND.wkBad) { mix = structuredClone(mix); for (const s of mix.sources) s.gate.on = s.comp.on = false; mix.master.lim.on = mix.room.lim.on = false; }   // sound first: without the processing rather than not at all (in a copy: SND.mix keeps what was asked for, for the next try)
  // the outputs
  const solo = new Set(mix.solo.filter(id => mix.sources.some(s => s.id === id))), hear = !!mix.mon.sink && (solo.size > 0 || mix.mon.all);
  const room = sndBus('room', mix.room.on), mon = sndBus('mon', hear); SND.all = mon && mix.mon.all && !solo.size;
  if (mon && !!mon.all !== !!SND.all) { SND.all ? SND.end.connect(mon.gain) : SND.end.disconnect(mon.gain); mon.all = SND.all; }
  sndLimiter(SND, SND.master, SND.end, mix.master.lim); if (room) { sndLimiter(room, room.gain, room.end, mix.room.lim); sndSink(room, mix.room.sink, mix.room.label, force); } if (mon) sndSink(mon, mix.mon.sink, mix.mon.label, force);
  if (SND.ctx.setSinkId && ((mix.sink || '') !== SND.sink || (force && SND.sinkBad))) { const id = SND.sink = mix.sink || ''; SND.sinkBad = false;
    (async () => { try { const d = id ? mixFind(await navigator.mediaDevices.enumerateDevices(), id, mix.sinkLabel, 'audiooutput') : null; if (SND.sink === id) await SND.ctx.setSinkId(d ? d.deviceId : id ? id : {type: 'none'}); } catch { if (SND.sink === id) { SND.sinkBad = true; SND.ctx.setSinkId({type: 'none'}).catch(() => {}); } } })(); }
  // the devices: one capture each, with as many channels as its sources need
  const dups = mixDups(mix.sources), need = new Map(), lab = new Map(); for (const s of mix.sources) { need.set(s.deviceId, Math.max(need.get(s.deviceId) || 2, s.pair * 2)); lab.set(s.deviceId, s.label); }
  for (const [d, k] of [...SND.cap]) if (!need.has(d) || (k.state === 'ok' && need.get(d) > k.need && k.max > k.need) || (force && k.state === 'error')) sndClose(d);
  for (const [id] of [...SND.src]) if (!mix.sources.some(s => s.id === id && s.deviceId === SND.src.get(id).dev) || dups.has(id)) sndDrop(id);
  for (const [d, n] of need) if (!SND.cap.has(d)) sndCapture(d, lab.get(d), n);
  // the sources: a changed chain is made beside the old one, which fades out under it, so nothing clicks
  for (const s of mix.sources) { const k = SND.cap.get(s.deviceId); if (!k || k.state !== 'ok' || dups.has(s.id)) continue; let e = SND.src.get(s.id); if (!e) SND.src.set(s.id, e = {dev: s.deviceId, since: Date.now(), sig: 0, clips: 0, clipAt: 0});
    const sh = sndShape(s, k, solo.has(s.id)) + (mon ? 1 : 0) + (room ? 1 : 0); if (e.sh === sh) continue; clearTimeout(e.t); sndUnbuild(e.old); e.old = e.c || null; e.sh = sh; e.c = sndBuild(s, k, solo.has(s.id));
    if (e.old) { e.old.gain.gain.setTargetAtTime(0, SND.ctx.currentTime, .02); const o = e.old; e.t = setTimeout(() => { if (e.old === o) { e.old = null; sndUnbuild(o); } }, 250); } }
  sndApply();
}
// levels, mutes, delays, filters and audio-follows-video; changes glide over 50 ms so they never click
function sndApply(){
  const m = SND.mix; if (!m || !SND.ctx) return; const t = SND.ctx.currentTime, to = (p, v, k = .05) => p.setTargetAtTime(v, t, k);
  for (const s of m.sources) { const e = SND.src.get(s.id), c = e && e.c; if (!c) continue;
    const away = s.follow && !m.onAir.includes(s.follow);
    to(c.gain.gain, s.mute || away ? 0 : dbLin(s.gain), away ? .25 : .05); to(c.trim.gain, Math.pow(10, s.trim / 20)); to(c.delay.delayTime, s.delay / 1000);
    if (c.pan) to(c.pan.pan, s.pan / 100); if (c.cut) to(c.cut.frequency, s.cut);
    if (c.eq) c.eq.forEach((f, i) => { if (f) { const b = s.eq.b[i]; to(f.frequency, b.f); to(f.gain, b.g); if (f.type === 'peaking') to(f.Q, b.q); } });
    if (c.dyn) { const k = JSON.stringify([s.gate, s.comp]); if (k !== c.set) { c.set = k; c.dyn.port.postMessage({gate: s.gate, comp: s.comp}); } } }
  to(SND.master.gain, m.master.mute || m.muted ? 0 : dbLin(m.master.gain)); to(SND.end.delayTime, m.master.delay / 1000);
  if (SND.out.room) to(SND.out.room.gain.gain, m.room.mute ? 0 : dbLin(m.room.gain)); if (SND.out.mon) to(SND.out.mon.gain.gain, dbLin(m.mon.gain));
}
/* What the meters say. lv: peak after the level (as before 1.42), st: 'ok', 'opening' or what is wrong. In `s`, for each
   source: the peak of each side and the average before its level, whether it clipped in the last 3 s, how often, seconds
   without a signal (none yet: since it was opened), how much is turned down, and its device. */
function sndMeters(){
  const m = SND.mix, now = Date.now(), M = sndLevel(SND.tap), lv = {master: M.p}, st = {}, s = {}, dups = m ? mixDups(m.sources) : new Set(), hot = o => { if (o.clip) { SND.clipM = now; } return now - (SND.clipM || 0) < 3000; };
  for (const x of m ? m.sources : []) { const k = SND.cap.get(x.deviceId), e = SND.src.get(x.id); st[x.id] = dups.has(x.id) ? 'the same sound as another source' : !k ? 'opening' : k.state === 'error' ? k.error : k.state === 'ok' && e ? 'ok' : 'opening';
    if (!e || !e.c) { lv[x.id] = -60; continue; }
    const i = sndLevel(e.c.in), o = sndLevel(e.c.an); lv[x.id] = o.p; if (i.p > SND_QUIET) { e.sig = now; } if (i.clip) { if (now - e.clipAt > 300) e.clips++; e.clipAt = now; }
    s[x.id] = {l: i.l, r: i.r, a: i.rms, oa: o.rms, clip: now - e.clipAt < 3000 && e.clips > 0, clips: e.clips, sil: Math.round((now - (e.sig || e.since)) / 1000), any: e.sig > 0, gr: e.c.dyn ? e.c.gr : 0, ch: k.ch, max: k.max, moved: k.moved}; }
  const bus = {stream: {l: M.l, r: M.r, a: M.rms, clip: hot(M), gr: SND.lim ? SND.gr || 0 : 0, st: SND.sinkBad ? 'not connected' : 'ok'}}; for (const n of ['room', 'mon']) { const b = SND.out[n]; if (b) { const v = sndLevel(b.tap); bus[n] = {l: v.l, r: v.r, a: v.rms, gr: b.gr || 0, st: b.state || 'opening'}; } }
  rsend({type: 'meters', lv, st, s, bus, rate: SND.ctx.sampleRate, rec: REC ? {mime: REC.mime} : null});
}
// a few seconds of the finished stream mix, sent back to the mixer window to listen to (1.42)
function sndTest(secs){ if (!SND.ctx || SND.testing) return; SND.testing = true; const mr = new MediaRecorder(SND.dest.stream, {mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000}), out = []; mr.ondataavailable = e => { if (e.data.size) out.push(e.data); };
  mr.onstop = () => { SND.testing = false; rsend({type: 'mixTest', blob: new Blob(out, {type: 'audio/webm'})}); }; mr.start(); setTimeout(() => mr.state !== 'inactive' && mr.stop(), Math.max(1, Math.min(20, +secs || 8)) * 1000); }

/* --- recording: the main process starts it (so this window may capture itself) and writes the file --- */
const REC_MP4 = 'video/mp4;codecs=avc1,mp4a.40.2';
let REC = null;
let recStarting = null;
const recBegin = () => recStarting ||= recBegin1().finally(() => { recStarting = null; });   // called by the main process; never two at once (1.46.2)
async function recBegin1(){
  if (REC) return {ok: true, mime: REC.mime, ext: REC.ext};
  try {
    const vs = await navigator.mediaDevices.getDisplayMedia({video: {frameRate: 30}, audio: false});
    const vt = recScaled(vs.getVideoTracks()[0], SND.recSize || '1080');
    sndCtx(); if (SND.ctx.state === 'suspended') await SND.ctx.resume();
    // MP4 with H.264 and AAC (1.46.2), in pieces of a second (one key picture each): a crash or power cut keeps all but the
    // last second. desktop/mp4-finish.js makes it an ordinary MP4 when it ends. A Windows without AAC (the N editions)
    // records MKV, as before.
    const mime = [REC_MP4, 'video/x-matroska;codecs=avc1,opus', 'video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const mp4 = mime === REC_MP4, at = mp4 ? recSound(SND.dest.stream.getAudioTracks()[0], SND.ctx.sampleRate) : SND.dest.stream.getAudioTracks()[0];
    // both must be running before it starts: in an MP4 each begins at 0, so what is late at the start would stay early
    if (mp4) await Promise.race([Promise.all([vt.flowing, at.flowing]), new Promise(r => setTimeout(r, 3000))]);
    const mr = new MediaRecorder(new MediaStream([vt, at]), {mimeType: mime, videoBitsPerSecond: 8000000, audioBitsPerSecond: 192000, ...(mp4 ? {videoKeyFrameIntervalDuration: 1000} : {})});
    mr.onerror = e => { host.log && host.log('error', 'recording: ' + (e.error && e.error.message || 'the encoder stopped')); recEnd('the picture or sound could not be encoded'); };
    let chain = Promise.resolve();   // pieces go to the file in order
    mr.ondataavailable = e => { if (e.data.size) chain = chain.then(() => e.data.arrayBuffer()).then(b => host.recChunk(new Uint8Array(b))).catch(err => { host.log && host.log('warn', 'recording: a piece could not be handed over: ' + (err && err.message || err)); }); };   // (1.46.1: one lost piece doesn't lose the rest, nor keep the recording from ending)
    mr.onstop = () => chain.then(() => { host.recEnd(REC && REC.why || ''); vs.getTracks().forEach(t => t.stop()); vt.stop(); if (mp4) at.stop(); REC = null; });
    vs.getVideoTracks()[0].addEventListener('ended', () => recEnd('the picture stopped'));
    REC = {mr, mime, ext: mp4 ? 'mp4' : mime.includes('matroska') ? 'mkv' : 'webm'};
    mr.start(1000);
    return {ok: true, mime, ext: REC.ext};
  } catch (e) { return {ok: false, error: e.message || String(e)}; }
}
// The recording's sound for an MP4 (1.46.2). An MP4 has no times for its sound, only lengths: a gap of 3 s (Windows' sound
// away, a device changed) would make everything after it 3 s early. So the sound is written without gaps: silence where there
// is none, and a sound clock that runs a little faster or slower than the picture's is followed one sample at a time (0.2 %,
// not heard), so that it is still in step after hours.
function recSound(track, rate){
  if (typeof MediaStreamTrackProcessor !== 'function' || typeof MediaStreamTrackGenerator !== 'function') return track;
  const reader = new MediaStreamTrackProcessor({track, maxBufferSize: 1500}).readable.getReader(), gen = new MediaStreamTrackGenerator({kind: 'audio'}), writer = gen.writable.getWriter();
  const t0 = performance.now(), due = () => (performance.now() - t0) / 1000 * rate;   // where the sound should be, in samples
  let written = 0, clock = null, lag = 0, fix = 0, seen = 0, idle = 0, last = t0, stop = false, flow; gen.flowing = new Promise(r => { flow = r; });
  const put = data => { const n = data.length / 2; writer.write(new AudioData({format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((t0 * 1000) + written / rate * 1e6), data})).catch(() => {}); written += n; flow(); };
  const silence = n => { for (n = Math.floor(n); n > 0 && !stop; n -= rate / 10) put(new Float32Array(2 * Math.max(1, Math.min(n, Math.round(rate / 10))))); };
  (async () => {
    for (;;) {
      const {value: f, done} = await reader.read(); if (done || stop) { f && f.close(); break; }
      seen++; const now = performance.now() * 1000; if (clock === null || now - f.timestamp < clock) clock = now - f.timestamp;   // the capture's clock against this one
      const n = f.numberOfFrames, ch = [0, Math.min(1, f.numberOfChannels - 1)].map(planeIndex => { const a = new Float32Array(n); f.copyTo(a, {planeIndex, format: 'f32-planar'}); return a; });
      const off = ((f.timestamp + clock) / 1000 - t0) / 1000 * rate - written; f.close();   // > 0: something is missing before this
      if (off > rate / 20) { silence(off); lag = 0; } else if (off < -rate / 20) continue; else lag += (off - lag) / 200;
      const ms = rate / 1000; fix = Math.abs(lag) > 15 * ms ? Math.sign(lag) : Math.abs(lag) < 3 * ms ? 0 : fix;
      const m = n + fix, out = new Float32Array(2 * m); lag -= fix;
      for (const c of [0, 1]) if (!fix) out.set(ch[c], c * m); else for (let i = 0; i < m; i++) { const x = i * (n - 1) / (m - 1), k = Math.floor(x), a = ch[c][k]; out[c * m + i] = a + ((ch[c][k + 1] ?? a) - a) * (x - k); }
      put(out);
    }
    stop = true;
  })().catch(() => {});
  // nothing arrives: silence, as it goes. (After the page was busy, what waits is read first: a late tick doesn't count.)
  let was = 0; const tick = setInterval(() => { if (stop) { clearInterval(tick); return; }
    const now = performance.now(); idle = seen === was && now - last < 400 ? idle + 1 : 0; was = seen; last = now; if (idle > 4) silence(due() - written - rate / 10); }, 200);
  const end = gen.stop.bind(gen); gen.stop = () => { stop = true; clearInterval(tick); reader.cancel().catch(() => {}); end(); };
  return gen;
}
// The recording's picture: every captured frame is drawn into a frame of the chosen size (1920 × 1080 or 1280 × 720,
// scaled to fit with black edges; 'window' keeps the captured size), and a steady 30 frames a second are written from it.
// Chromium's window capture only sends a frame when something on screen changes, so a still slide or standby picture
// would otherwise give a recording with almost no frames, which editing programs handle badly.
function recScaled(track, size){
  if (typeof MediaStreamTrackProcessor !== 'function' || typeof MediaStreamTrackGenerator !== 'function') return track;
  const fixed = size === '720' ? [1280, 720] : size === 'window' ? null : [1920, 1080];
  const reader = new MediaStreamTrackProcessor({track}).readable.getReader(), gen = new MediaStreamTrackGenerator({kind: 'video'}), writer = gen.writable.getWriter();
  const cv = new OffscreenCanvas(fixed ? fixed[0] : 16, fixed ? fixed[1] : 16), ctx = cv.getContext('2d');
  let got = false, busy = false, stop = false, flow; gen.flowing = new Promise(r => { flow = r; });
  (async () => {
    for (;;) {
      const {value: f, done} = await reader.read(); if (done) break;
      try {
        if (!fixed && !got) { cv.width = f.displayWidth & ~1; cv.height = f.displayHeight & ~1; }   // (1.46.2: kept: an MP4 has one size)
        const k = Math.min(cv.width / f.displayWidth, cv.height / f.displayHeight), w = Math.round(f.displayWidth * k), h = Math.round(f.displayHeight * k);
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(f, (cv.width - w) / 2, (cv.height - h) / 2, w, h); got = true;
      } catch {} finally { f.close(); }
    }
    stop = true;
  })();
  const t0 = performance.now(), tick = setInterval(async () => {
    if (stop) { clearInterval(tick); try { await writer.close(); } catch {} return; }
    if (!got || busy) return;   // nothing captured yet, or the last frame is still being written
    busy = true;
    const o = new VideoFrame(cv, {timestamp: Math.round((performance.now() - t0) * 1000)});
    try { await writer.write(o); flow(); } catch {} finally { o.close(); busy = false; }
  }, 1000 / 30);
  track.addEventListener('ended', () => { stop = true; gen.stop(); });
  return gen;
}
function recEnd(why){ if (!REC) return false; REC.why = why || ''; if (REC.mr.state !== 'inactive') REC.mr.stop(); return true; }
