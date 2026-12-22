"use strict";
/* --- Gate, compressor and limiter (1.42). Plain classes working on blocks of samples, so they can be tested without
   sound. The engine puts their own text into an AudioWorklet (audio thread); they are made only for a source that has
   the gate or compressor on, or a mix with the limiter on. --- */
// Gate and compressor of one stereo source, linked (both sides move together, so the picture doesn't wander).
class ScDyn {
  constructor(rate){ this.rate = rate; this.env = 0; this.open = false; this.held = 0; this.gg = 1; this.gr = 0; this.last = 1; this.min = 0; this.set({}); }
  set(p){ const c = p.comp || {}, g = p.gate || {}, k = ms => 1 - Math.exp(-8 / (this.rate * Math.max(.05, ms) / 1000)); this.c = c.on ? {th: c.th, r: 1 - 1 / Math.max(1, c.ratio), a: k(c.atk), rl: k(c.rel), mk: c.make || 0} : null;
    this.g = g.on ? {th: Math.pow(10, g.th / 20), lo: Math.pow(10, (g.th - 4) / 20), fl: Math.pow(10, g.range / 20), hold: g.hold / 1000 * this.rate, a: k(2), rl: k(g.rel)} : null; if (!this.g) { this.gg = 1; this.open = true; } }
  // L and R (may be the same array) are changed in place. The gain is worked out every 8 samples and drawn between.
  run(L, R, n = L.length){
    const c = this.c, g = this.g, dec = Math.exp(-8 / (this.rate * .02));   // the level falls over 20 ms, so a low note doesn't modulate the gain
    for (let i = 0; i < n; i += 8) { const e = Math.min(n, i + 8); let p = 0; for (let j = i; j < e; j++) { const a = Math.abs(L[j]), b = Math.abs(R[j]); if (a > p) p = a; if (b > p) p = b; }
      this.env = p > this.env ? p : Math.max(p, this.env * dec); let k = 1;
      if (g) { if (this.env >= g.th) { this.open = true; this.held = 0; } else if (this.env < g.lo) { this.held += 8; if (this.held > g.hold) this.open = false; } const to = this.open ? 1 : g.fl; this.gg += (to - this.gg) * (to > this.gg ? g.a : g.rl); k = this.gg; }
      if (c) { const over = (this.env > 1e-6 ? 20 * Math.log10(this.env) : -120) - c.th, w = 6, red = over <= -w / 2 ? 0 : over >= w / 2 ? over * c.r : (over + w / 2) * (over + w / 2) / (2 * w) * c.r;   // a 6 dB soft knee
        this.gr += (red - this.gr) * (red > this.gr ? c.a : c.rl); if (this.gr > this.min) this.min = this.gr; k *= Math.pow(10, (c.mk - this.gr) / 20); }
      const d = (k - this.last) / (e - i); let v = this.last; for (let j = i; j < e; j++) { v += d; L[j] *= v; if (R !== L) R[j] *= v; } this.last = k; }
  }
  meter(){ const m = this.min; this.min = this.gr; return Math.round(m * 10) / 10; }
}
// A limiter that looks 5 ms ahead: nothing leaves it above the ceiling, not even the first sample of a bang.
class ScLimit {
  constructor(rate){ this.rate = rate; const n = this.n = Math.max(8, Math.round(rate * .005)); this.dl = new Float32Array(n); this.dr = new Float32Array(n); this.box = new Float32Array(n).fill(1); this.sum = n; this.at = 0; this.t = 0;
    this.qv = new Float64Array(n + 1); this.qt = new Float64Array(n + 1); this.h = 0; this.c = 0; this.r = 1; this.min = 1; this.k = 1 - Math.exp(-1 / (rate * .12)); this.set({ceil: -1}); }
  set(p){ this.ceil = Math.pow(10, (p.ceil == null ? -1 : p.ceil) / 20) * .9999; }
  run(L, R, len = L.length){ const n = this.n, m = n + 1;
    for (let i = 0; i < len; i++) { const l = L[i], r = R[i], a = Math.max(Math.abs(l), Math.abs(r)), g = a > this.ceil ? this.ceil / a : 1;
      // the smallest gain needed by any of the last n samples (a queue kept in rising order)
      while (this.c && this.qv[(this.h + this.c - 1) % m] >= g) this.c--; const e = (this.h + this.c) % m; this.qv[e] = g; this.qt[e] = this.t; this.c++; if (this.qt[this.h] <= this.t - n) { this.h = (this.h + 1) % m; this.c--; } this.t++;
      const w = this.qv[this.h]; this.r = w < this.r ? w : this.r + (w - this.r) * this.k;                   // down at once, back up over 120 ms
      this.sum += this.r - this.box[this.at]; this.box[this.at] = this.r; const v = Math.min(this.r > .999999 ? 1 : 2, this.sum / n); if (v < this.min) this.min = v;   // …and drawn over the 5 ms
      const nx = (this.at + 1) % n; this.dl[this.at] = l; this.dr[this.at] = r; L[i] = this.dl[nx] * v; if (R !== L) R[i] = this.dr[nx] * v; this.at = nx; }
    if (this.t % (n * 200) < len) { let s = 0; for (const x of this.box) s += x; this.sum = s; } }   // no rounding builds up over hours
  meter(){ const m = this.min; this.min = 1; return Math.round(-20 * Math.log10(Math.min(1, m)) * 10) / 10 || 0; }
}
// What runs in the audio thread. It says ten times a second how much it turns down; `stop` lets go of it.
const SC_WORKLET = () => `${ScDyn}\n${ScLimit}\nclass ScNode extends AudioWorkletProcessor {
  constructor(o){ super(); const p = o.processorOptions; this.d = p.limit ? new ScLimit(sampleRate) : new ScDyn(sampleRate); this.d.set(p.set); this.on = true; this.n = 0; this.port.onmessage = e => { if (e.data.stop) this.on = false; else this.d.set(e.data); }; }
  process(ins, outs){ const o = outs[0], i = ins[0]; if (i.length) { o[0].set(i[0]); if (o[1]) o[1].set(i[1] || i[0]); } this.d.run(o[0], o[1] || o[0]); if ((this.n += o[0].length) >= sampleRate / 10) { this.n = 0; this.port.postMessage(this.d.meter()); } return this.on; }
}\nregisterProcessor('sc-node', ScNode);`;
