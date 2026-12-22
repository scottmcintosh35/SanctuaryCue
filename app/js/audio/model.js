"use strict";
/* --- The sound mixer's settings (1.42): what they are, their limits, and the checks on them. Pure (no page, no sound),
   loaded before the library, whose migrate() cleans the stored mix. The engine is video/sound.js (in the Stream
   window), the signal processing audio/dsp.js, the mixer window audio/mixer-window.js. --- */
const MIX_CH = [['st', 'Stereo'], ['mono', 'Mono (left and right together)'], ['l', 'Left channel only'], ['r', 'Right channel only']];
const MIX_EQ = [{f: 100, q: .7, type: 'lowshelf', n: 'Low'}, {f: 400, q: 1, type: 'peaking', n: 'Low mid'}, {f: 2500, q: 1, type: 'peaking', n: 'High mid'}, {f: 8000, q: .7, type: 'highshelf', n: 'High'}];
const MIX_EQ_PRESETS = {flat: ['Flat', 0, [0, 0, 0, 0]], speech: ['Speech', 90, [-2, -3, 3, 1]], singing: ['Singing', 90, [0, -2, 2, 3]], music: ['Music', 30, [2, -1, 0, 2]], boomy: ['Less boom', 120, [-4, -3, 0, 0]]};
const MIX_MAX = {sources: 32, presets: 50};
const mxNum = (v, lo, hi, d, step = 10) => { v = v === '' || v == null || typeof v === 'boolean' ? NaN : +v; return Number.isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v)) * step) / step : d; };
const mxStr = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const mxLim = l => { l = l && typeof l === 'object' ? l : {}; return {on: l.on === true, ceil: mxNum(l.ceil, -12, 0, -1)}; };
function mixCleanSource(s){
  if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !/^[\w-]{1,40}$/.test(s.id) || typeof s.deviceId !== 'string' || !s.deviceId) return null;
  const o = k => s[k] && typeof s[k] === 'object' ? s[k] : {}, eq = o('eq'), g = o('gate'), c = o('comp'), b = Array.isArray(eq.b) ? eq.b : [];
  return {id: s.id, deviceId: s.deviceId.slice(0, 300), label: mxStr(s.label, 200), name: mxStr(s.name, 40) || 'Sound', gain: mxNum(s.gain, -60, 12, 0), mute: !!s.mute, delay: mxNum(s.delay, 0, 2000, 0, 1), follow: mxStr(s.follow, 40),
    trim: mxNum(s.trim, -20, 40, 0), ch: MIX_CH.some(x => x[0] === s.ch) ? s.ch : 'st', pair: mxNum(s.pair, 1, 16, 1, 1), pan: mxNum(s.pan, -100, 100, 0, 1), cut: s.cut ? mxNum(s.cut, 20, 400, 0, 1) : 0,
    eq: {on: eq.on === true, b: MIX_EQ.map((d, i) => { const x = b[i] && typeof b[i] === 'object' ? b[i] : {}; return {f: mxNum(x.f, 20, 20000, d.f, 1), g: mxNum(x.g, -18, 18, 0), q: mxNum(x.q, .1, 10, d.q, 100)}; })},
    gate: {on: g.on === true, th: mxNum(g.th, -80, 0, -50), range: mxNum(g.range, -80, -3, -30), hold: mxNum(g.hold, 0, 2000, 200, 1), rel: mxNum(g.rel, 10, 3000, 250, 1)},
    comp: {on: c.on === true, th: mxNum(c.th, -60, 0, -20), ratio: mxNum(c.ratio, 1, 20, 3), atk: mxNum(c.atk, .1, 200, 10), rel: mxNum(c.rel, 10, 3000, 150, 1), make: mxNum(c.make, 0, 24, 0)},
    stream: s.stream !== false, room: s.room === true, sil: mxNum(s.sil, 0, 600, 20, 1)};
}
function mixClean(m){
  if (!m || typeof m !== 'object' || Array.isArray(m)) m = {}; const seen = new Set(), o = k => m[k] && typeof m[k] === 'object' ? m[k] : {}, M = o('master'), R = o('room'), H = o('mon');
  return {sources: (Array.isArray(m.sources) ? m.sources : []).slice(0, MIX_MAX.sources).map(mixCleanSource).filter(s => s && !seen.has(s.id) && seen.add(s.id)),
    master: {gain: mxNum(M.gain, -60, 12, 0), mute: !!M.mute, delay: mxNum(M.delay, 0, 2000, 0, 1), lim: mxLim(M.lim)}, sink: mxStr(m.sink, 300), sinkLabel: mxStr(m.sinkLabel, 200),
    room: {on: R.on === true, sink: mxStr(R.sink, 300), label: mxStr(R.label, 200), gain: mxNum(R.gain, -60, 12, 0), mute: !!R.mute, lim: mxLim(R.lim)},
    mon: {sink: mxStr(H.sink, 300), label: mxStr(H.label, 200), gain: mxNum(H.gain, -60, 12, -6), all: H.all === true}, preset: mxStr(m.preset, 40)};
}
function mixCleanPresets(l){ const seen = new Set(); return (Array.isArray(l) ? l : []).slice(0, MIX_MAX.presets).map(p => p && typeof p === 'object' && typeof p.id === 'string' && /^[\w-]{1,40}$/.test(p.id) && !seen.has(p.id) && seen.add(p.id) ? {id: p.id, name: mxStr(p.name, 60) || 'Preset', mix: mixClean(p.mix)} : null).filter(Boolean); }
/* --- the same sound twice: one device may give several sources (left = the pastor, right = the music), but the same
   channel of it only once: twice is louder, hollow and pumps the limiter. Returns the source it would double, or null. --- */
const mixSides = s => s.ch === 'l' ? ['l'] : s.ch === 'r' ? ['r'] : ['l', 'r'];
function mixDup(sources, s){ return sources.find(x => x.id !== s.id && x.deviceId === s.deviceId && (x.pair || 1) === (s.pair || 1) && mixSides(x).some(k => mixSides(s).includes(k))) || null; }
// the sources the engine leaves out because an earlier one already brings that sound
const mixDups = sources => new Set(sources.filter((s, i) => mixDup(sources.slice(0, i), s)).map(s => s.id));
/* --- devices: what a name tells, and finding one again after it was plugged into another socket --- */
const MIX_KINDS = [[/x32|m32|xr1[268]|x-?usb|x-?live|behringer|midas/i, 'desk', 'Sound desk'], [/ssl ?2|solid state logic/i, 'iface', 'Audio interface'], [/cable|voicemeeter|virtual|vb-audio|blackhole|loopback/i, 'virtual', 'Virtual cable'], [/stereo ?mix|what u hear|wave out mix/i, 'loop', 'What this computer plays'],
  [/focusrite|scarlett|steinberg|presonus|audiobox|motu|m-?audio|behringer|tascam|zoom|yamaha|mackie|allen|qu-|soundcraft|audio codec|line in|usb audio/i, 'iface', 'Audio interface'], [/cam|webcam|mevo|logitech|brio|c9[23]\d|capture|hdmi|elgato|video|facecam/i, 'camera', 'Camera or capture device'], [/mic|headset|array|airpods|buds/i, 'mic', 'Microphone']];
const mixKind = label => { const k = MIX_KINDS.find(x => x[0].test(label || '')); return k ? {k: k[1], n: k[2]} : {k: 'other', n: 'Sound input'}; };
const mixLabel = l => String(l || '').replace(/^(Default|Communications) - /, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim();
// Windows puts a number before a device that was seen before ("2- USB AUDIO  CODEC")
const mixBase = l => mixLabel(l).replace(/(^|\()\d+- ?/, '$1').replace(/\s+/g, ' ').toLowerCase();
function mixFind(devs, id, label, kind = 'audioinput'){
  const l = devs.filter(d => d.kind === kind && d.deviceId !== 'default' && d.deviceId !== 'communications'); const d = l.find(x => x.deviceId === id); if (d || !label) return d || null;
  const same = l.filter(x => mixLabel(x.label) === mixLabel(label)), near = same.length ? same : l.filter(x => mixBase(x.label) === mixBase(label)); return near.length === 1 ? near[0] : null; }   // two alike: not guessed
/* --- what could go round in a circle. devs: navigator.mediaDevices.enumerateDevices(). Returns [{lvl, text}]. --- */
function mixLoops(m, devs){
  const out = [], sinks = [m.sink && ['the stream mix', m.sink, m.sinkLabel, s => s.stream], m.room.on && ['the room', m.room.sink, m.room.label, s => s.room], m.mon.sink && ['headphones', m.mon.sink, m.mon.label, () => true]].filter(Boolean);
  for (const s of m.sources) { const d = mixFind(devs, s.deviceId, s.label), k = mixKind(s.label || (d && d.label)).k;
    if (k === 'loop' && sinks.some(x => x[3](s))) out.push({lvl: 'bad', text: `“${s.name}” is what this computer plays, and the mix is played on this computer: it goes round and round. Take one of the two away.`});
    for (const [n, id, label, uses] of sinks) { if (!uses(s) || !d) continue; const o = mixFind(devs, id, label, 'audiooutput'); if (!o) continue;
      if (k === 'virtual' && (o.groupId && o.groupId === d.groupId || (mixKind(o.label).k === 'virtual' && mixBase(o.label).replace(/input|output/g, '') === mixBase(d.label).replace(/input|output/g, '')))) out.push({lvl: 'bad', text: `“${s.name}” listens to the same virtual cable that ${n} is played into: a loop. Choose another cable for one of them.`}); }
    if (m.room.on && s.room && !s.mute && ['mic', 'camera'].includes(k)) out.push({lvl: 'warn', text: `“${s.name}” is a microphone that is also played in the room: it can start to howl. Leave live microphones to the sound desk.`}); }
  return out; }
/* --- how a level reads: for the wizard and the warnings (dBFS peaks) --- */
const mixAdvice = p => p == null || p <= -59 ? {lvl: 'bad', t: 'No signal'} : p < -30 ? {lvl: 'warn', t: 'Very quiet: turn it up at the desk or interface'} : p < -18 ? {lvl: 'ok', t: 'A little quiet, fine for speech'} : p <= -6 ? {lvl: 'ok', t: 'Good level'} : p < -1 ? {lvl: 'warn', t: 'Loud: leave some room for louder moments'} : {lvl: 'bad', t: 'Too loud: it is clipping. Turn it down at the desk or interface'};
