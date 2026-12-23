// The mixer's settings (app/js/audio/model.js) and signal processing (app/js/audio/dsp.js), 1.42. No sound device is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src = f => fs.readFileSync(new URL('../../app/js/audio/' + f, import.meta.url), 'utf8'), ctx = vm.createContext({ Float32Array, Float64Array, Math });
vm.runInContext(src('model.js') + src('dsp.js') + ';globalThis.T = {mixClean, mixCleanPresets, mixDup, mixDups, mixKind, mixFind, mixLoops, mixAdvice, ScDyn, ScLimit, SC_WORKLET}', ctx);
const T = ctx.T, plain = v => JSON.parse(JSON.stringify(v)), RATE = 48000, dB = x => 20 * Math.log10(x), lin = d => Math.pow(10, d / 20);
const tone = (secs, d, f = 1000) => Float32Array.from({ length: Math.round(secs * RATE) }, (_, i) => lin(d) * Math.sin(2 * Math.PI * f * i / RATE)), peak = (a, from = 0, to = a.length) => { let p = 0; for (let i = from; i < to; i++) p = Math.max(p, Math.abs(a[i])); return p; };
const run = (d, L, R = L) => { for (let i = 0; i < L.length; i += 128) { const l = L.subarray(i, i + 128); d.run(l, R === L ? l : R.subarray(i, i + 128)); } return L; };   // in the audio thread's blocks

test('a 1.41 mix keeps every value, nothing is switched on, and clean twice is the same', () => {
  const old = { sources: [{ id: 'a', deviceId: 'dev', label: 'X32', name: 'Desk', gain: -6, mute: true, delay: 80, follow: 'c1' }], master: { gain: 2, mute: false }, sink: 'cable' }, c = plain(T.mixClean(old)), s = c.sources[0];
  for (const k of Object.keys(old.sources[0])) assert.equal(s[k], old.sources[0][k], k); assert.deepEqual([c.master.gain, c.master.mute, c.sink], [2, false, 'cable']);
  assert.deepEqual([s.trim, s.ch, s.pair, s.pan, s.cut, s.eq.on, s.gate.on, s.comp.on, s.stream, s.room, c.master.lim.on, c.room.on, c.mon.sink], [0, 'st', 1, 0, 0, false, false, false, true, false, false, false, '']); assert.deepEqual(plain(T.mixClean(c)), c);
});
test('whatever is in the file, only sane values come out', () => {
  const c = plain(T.mixClean({ sources: [{ id: 'a', deviceId: 'd', gain: 'x', trim: 1e9, pan: -500, pair: 99, cut: 5000, ch: '<b>', evil: 1, eq: { on: 1, b: [{ f: -1, g: 99, q: 0 }] }, comp: { on: true, ratio: Infinity, th: null } }, { id: 'a', deviceId: 'twice' }, { id: '"', deviceId: 'x' }, { id: 'b' }, null, 5], master: 'x', room: [], mon: 3 }));
  assert.equal(c.sources.length, 1); const s = c.sources[0]; assert.deepEqual([s.gain, s.trim, s.pan, s.pair, s.cut, s.ch, s.eq.on, s.eq.b.length, s.eq.b[0].f, s.eq.b[0].g, s.eq.b[0].q, s.comp.ratio, s.comp.th], [0, 40, -100, 16, 400, 'st', false, 4, 20, 18, .1, 3, -20]); assert.ok(!('evil' in s));
  for (const x of [null, undefined, [], 'x', 4]) assert.deepEqual(plain(T.mixClean(x)).sources, []); assert.equal(T.mixClean({ sources: Array.from({ length: 99 }, (_, i) => ({ id: 's' + i, deviceId: 'd' })) }).sources.length, 32);
  assert.equal(T.mixCleanPresets([{ id: 'p', name: 'Sunday', mix: {} }, { id: 'p' }, null, {}]).length, 1);
});
test('the same sound twice is found; left and right of one device are two different sources', () => {
  const s = (id, ch, pair = 1, deviceId = 'd') => ({ id, ch, pair, deviceId }); assert.equal(T.mixDup([s('a', 'l')], s('b', 'r')), null); assert.equal(T.mixDup([s('a', 'st')], s('b', 'r')).id, 'a'); assert.equal(T.mixDup([s('a', 'mono')], s('b', 'st')).id, 'a'); assert.equal(T.mixDup([s('a', 'st')], s('b', 'st', 2)), null); assert.equal(T.mixDup([s('a', 'st')], s('b', 'st', 1, 'e')), null); assert.equal(T.mixDup([s('a', 'st')], s('a', 'st')), null);
  assert.deepEqual([...T.mixDups([s('a', 'st'), s('b', 'st'), s('c', 'st', 2)])], ['b']);
});
test('a device is found again after it was plugged in elsewhere, but two alike are not guessed', () => {
  const d = (deviceId, label, kind = 'audioinput') => ({ deviceId, label, kind }), l = [d('default', 'Default - Line (2- USB AUDIO  CODEC)'), d('new', 'Line (2- USB AUDIO  CODEC) (08bb:2902)'), d('ssl', 'SSL 2 (31e9:0001)'), d('out', 'SSL 2 (31e9:0001)', 'audiooutput')];
  assert.equal(T.mixFind(l, 'old', 'Line (USB AUDIO CODEC)').deviceId, 'new'); assert.equal(T.mixFind(l, 'ssl', '').deviceId, 'ssl'); assert.equal(T.mixFind(l, 'x', 'Gone'), null); assert.equal(T.mixFind(l, 'x', 'SSL 2', 'audiooutput').deviceId, 'out'); assert.equal(T.mixFind([...l, d('n2', 'Line (3- USB AUDIO  CODEC)')], 'old', 'Line (USB AUDIO CODEC)'), null);
  assert.deepEqual(['X-USB (Behringer X32)', 'SSL 2', 'CABLE Output (VB-Audio Virtual Cable)', 'Stereo Mix (Realtek)', 'Microphone (HD Pro Webcam C920)', 'Line'].map(x => T.mixKind(x).k), ['desk', 'iface', 'virtual', 'loop', 'camera', 'other']);
});
test('loops and howling are warned about', () => {
  const devs = [{ kind: 'audioinput', deviceId: 'ci', label: 'CABLE Output (VB-Audio Virtual Cable)', groupId: 'g1' }, { kind: 'audiooutput', deviceId: 'co', label: 'CABLE Input (VB-Audio Virtual Cable)', groupId: 'g1' }, { kind: 'audioinput', deviceId: 'm', label: 'Microphone (Webcam)', groupId: 'g2' }, { kind: 'audiooutput', deviceId: 'sp', label: 'Speakers', groupId: 'g3' }];
  const go = m => Array.from(T.mixLoops(T.mixClean(m), devs), x => x.lvl), src = (id, deviceId, label, o) => ({ id, deviceId, label, name: id, ...o });
  assert.deepEqual(go({ sources: [src('a', 'ci', 'CABLE Output (VB-Audio Virtual Cable)')], sink: 'co' }), ['bad']); assert.deepEqual(go({ sources: [src('a', 'ci', 'CABLE Output (VB-Audio Virtual Cable)')], sink: 'sp' }), []); assert.deepEqual(go({ sources: [src('a', 'ci', 'CABLE Output (VB-Audio Virtual Cable)', { stream: false })], sink: 'co' }), []);
  assert.deepEqual(go({ sources: [src('a', 'x', 'Stereo Mix')], sink: 'sp' }), ['bad']); assert.deepEqual(go({ sources: [src('m', 'm', 'Microphone (Webcam)', { room: true })], room: { on: true, sink: 'sp' } }), ['warn']); assert.deepEqual(go({ sources: [src('m', 'm', 'Microphone (Webcam)')], sink: 'co' }), []);
  assert.deepEqual([-60, -40, -20, -10, -3, 0].map(p => T.mixAdvice(p).lvl), ['bad', 'warn', 'ok', 'ok', 'warn', 'bad']);
});
test('compressor: below the threshold nothing changes, above it the ratio holds, makeup is added, both sides move together', () => {
  const set = { comp: { on: true, th: -20, ratio: 4, atk: 5, rel: 100, make: 0 } }, go = (d, o = {}) => { const x = new T.ScDyn(RATE); x.set({ comp: { ...set.comp, ...o } }); const a = run(x, tone(.6, d)); return dB(peak(a, RATE * .4)); };
  assert.ok(Math.abs(go(-30) + 30) < .1, 'below'); assert.ok(Math.abs(go(-8) - (-20 + 12 / 4)) < .4, 'above: ' + go(-8)); assert.ok(Math.abs(go(-30, { make: 6 }) + 24) < .1, 'makeup');
  const x = new T.ScDyn(RATE); x.set(set); const L = tone(.5, -4), R = tone(.5, -30); run(x, L, R); assert.ok(Math.abs(dB(peak(L, RATE * .3)) - dB(peak(R, RATE * .3)) - 26) < .05, 'linked'); assert.ok(x.meter() > 10); const y = new T.ScDyn(RATE); y.set({}); const z = run(y, tone(.1, -3)); assert.deepEqual(z, tone(.1, -3), 'off: untouched');
});
test('gate: noise under the threshold goes down by the range after the hold, speech opens it within a few ms', () => {
  const x = new T.ScDyn(RATE); x.set({ gate: { on: true, th: -40, range: -30, hold: 100, rel: 50 } }); const a = new Float32Array([...tone(.8, -55), ...tone(.5, -15), ...tone(1, -55)]); run(x, a);
  assert.ok(Math.abs(dB(peak(a, RATE * .7, RATE * .8)) + 85) < 1.5, 'closed'); assert.ok(dB(peak(a, RATE * .81, RATE * .83)) > -16, 'open after 10 ms'); assert.ok(dB(peak(a, RATE * 1.31, RATE * 1.38)) > -56.5, 'still open during the hold'); assert.ok(dB(peak(a, RATE * 2.1)) < -82, 'closed again');
});
test('limiter: nothing above the ceiling, not even a click; quiet sound is only 5 ms later; it recovers', () => {
  for (const c of [-1, -6]) { const x = new T.ScLimit(RATE); x.set({ ceil: c }); let s = 7; const a = Float32Array.from({ length: RATE }, (_, i) => { s = (s * 16807) % 2147483647; return i % 9000 === 0 ? 4 : i % 24000 < 12000 ? (s / 2147483647 - .5) * 6 : .1 * Math.sin(i / 7); }); run(x, a); assert.ok(peak(a) <= lin(c), `ceiling ${c}: ${dB(peak(a))}`); assert.ok(peak(a) > lin(c - .5)); assert.ok(a.every(Number.isFinite)); assert.ok(x.meter() > 0); }
  const x = new T.ScLimit(RATE), q = tone(.2, -12), a = run(x, tone(.2, -12)), n = x.n - 1; for (let i = n; i < a.length; i += 97) assert.ok(Math.abs(a[i] - q[i - n]) < 1e-6, 'unchanged'); assert.equal(x.meter(), 0);
  const y = new T.ScLimit(RATE), b = new Float32Array([...tone(.1, 12), ...tone(1, -12)]); run(y, b); assert.ok(Math.abs(dB(peak(b, RATE)) + 12) < .1, 'back to normal within a second');
});
test('what is sent to the audio thread is complete, and quick enough for a small computer', () => {
  const g = { sampleRate: RATE, AudioWorkletProcessor: class { constructor() { this.port = { postMessage: m => g.msgs.push(m) }; } }, registerProcessor: (n, c) => { g.P = c; g.n = n; }, msgs: [], Float32Array, Float64Array, Math }; vm.runInContext(T.SC_WORKLET(), vm.createContext(g)); assert.equal(g.n, 'sc-node');
  const p = new g.P({ processorOptions: { set: { comp: { on: true, th: -20, ratio: 4, atk: 5, rel: 100, make: 0 }, gate: { on: true, th: -50, range: -30, hold: 100, rel: 100 } } } }), l = new g.P({ processorOptions: { limit: true, set: { ceil: -1 } } }), i = tone(.01, -6).subarray(0, 128), o = [new Float32Array(128), new Float32Array(128)], blocks = RATE * 10 / 128;
  const t = performance.now(); for (let k = 0; k < blocks; k++) { assert.equal(p.process([[i]], [o]), true); l.process([o], [[new Float32Array(128), new Float32Array(128)]]); } const ms = performance.now() - t; assert.ok(ms < 2500, `10 s of sound took ${ms.toFixed(0)} ms`); assert.ok(g.msgs.length > 150);
  assert.equal(p.process([[]], [o]), true, 'no input'); p.port.onmessage({ data: { stop: true } }); assert.equal(p.process([[]], [o]), false, 'let go');
});
