// How camera pictures go to one window, without Electron (tested in tests/unit/frame-gate.test.mjs).
//
// Each picture sent gets a number (seq), and the window acknowledges that number once it has drawn or skipped it.
// - Normally one picture is on its way at a time; newer pictures wait in a single slot (only the newest is kept).
// - If the window hasn't answered for `ackMs`, one more picture may go (a lost or slow answer can't stop the camera),
//   but never more than `maxOutstanding` unanswered pictures: a slow window's queue can't keep growing.
// - With `maxOutstanding` unanswered for `suspendMs`, the window is suspended: nothing more is sent and the waiting
//   picture is dropped. An answer to any picture still on its way resumes it. If none comes, a single probe picture is
//   sent every `probeMs`, at most `maxProbes` times per suspension, so even a window frozen for hours holds at most
//   maxOutstanding + maxProbes pictures.
// - Answers for numbers not on their way (never sent, already answered) are counted and ignored: they can't free a slot.
// - A window that subscribes again (reset) starts a new round, but pictures from earlier rounds still on their way keep
//   counting (1.35.3): every round together never has more than maxOutstanding + maxProbes unanswered, however often
//   the window subscribes. An earlier round's picture leaves the count when it is answered, or when a later picture is
//   answered (pictures arrive in order, so an earlier one was received and its answer lost). Its answer is 'stale': it
//   frees that slot only, and doesn't resume, time or otherwise affect the new round. A window that reloads or closes
//   gets a new gate (netcams.js), since nothing is on its way to it any more.
const DEFAULTS = { ackMs: 2000, maxOutstanding: 2, suspendMs: 10000, probeMs: 15000, maxProbes: 3 };

class FrameGate {
  constructor(opts = {}) {
    this.o = { ...DEFAULTS, ...opts };
    this.now = opts.now || Date.now;
    this.seq = 0;                 // last number sent
    this.out = new Map();         // seq -> time sent, for pictures not answered yet
    this.earlier = new Map();     // the same, for pictures sent before the window last subscribed again
    this.pending = null;          // the newest picture not sent yet
    this.suspended = false; this.suspendedAt = 0; this.probes = 0; this.lastProbe = 0;
    this.stats = { sent: 0, acked: 0, skipped: 0, timeouts: 0, suspensions: 0, resumes: 0, probes: 0, badAcks: 0, droppedWhileSuspended: 0,
      latencyMs: 0, latencyMaxMs: 0, staleAcks: 0, resubscribes: 0, peakInFlight: 0 };
  }
  // A new picture: returns {seq, frame} to send now, or null (it waits in the slot, replacing an older one).
  offer(frame) {
    if (this.pending !== null) this.stats.skipped++;
    if (this.suspended) { this.stats.droppedWhileSuspended++; this.pending = frame; return this.probe(); }
    this.pending = frame;
    return this.next();
  }
  // The window's answer for picture `seq`. Returns {ok, why, send}: send is a picture to send now, or null.
  ack(seq) {
    const t = this.now();
    if (Number.isSafeInteger(seq) && this.earlier.has(seq)) {
      for (const s of [...this.earlier.keys()]) if (s <= seq) this.earlier.delete(s);
      this.stats.staleAcks++;
      return { ok: false, why: 'from before the window subscribed again', stale: true, send: this.next() };
    }
    if (!Number.isSafeInteger(seq) || !this.out.has(seq)) {
      this.stats.badAcks++;
      return { ok: false, why: !Number.isSafeInteger(seq) ? 'no number' : seq > this.seq ? 'never sent' : 'already answered or dropped', send: null };
    }
    const lat = t - this.out.get(seq); this.out.delete(seq);
    this.earlier.clear();   // a picture of this round answered: anything from earlier rounds was received long ago
    this.stats.acked++;
    this.stats.latencyMs = this.stats.acked === 1 ? lat : Math.round(this.stats.latencyMs * 0.9 + lat * 0.1);   // smoothed
    this.stats.latencyMaxMs = Math.max(this.stats.latencyMaxMs, lat);
    let resumed = false;
    if (this.suspended) { this.suspended = false; this.probes = 0; this.stats.resumes++; resumed = true; }
    return { ok: true, why: '', resumed, latency: lat, send: this.next() };
  }
  // Called about once a second: suspends a window that stopped answering, sends a probe or a timed-out picture.
  // Returns {send, suspended} (suspended: true the moment the window is suspended).
  tick() {
    const t = this.now(), oldest = this.oldest();
    if (!this.suspended && this.out.size >= this.o.maxOutstanding && t - oldest >= this.o.suspendMs) {
      this.suspended = true; this.suspendedAt = t; this.lastProbe = t; this.probes = 0; this.stats.suspensions++;
      if (this.pending !== null) { this.pending = null; this.stats.droppedWhileSuspended++; }
      return { send: null, suspended: true };
    }
    return { send: this.suspended ? this.probe() : this.next(), suspended: false };
  }
  // The window subscribed again: a new round. What is still on its way keeps counting towards the limit (see above).
  reset() {
    for (const [s, at] of this.out) this.earlier.set(s, at);
    this.out.clear(); this.pending = null; this.stats.resubscribes++;
    if (this.suspended) { this.suspended = false; this.stats.resumes++; } this.probes = 0;
  }
  // Unanswered pictures of this round; inFlight(): of every round (what the window may still be holding).
  outstanding() { return this.out.size; }
  inFlight() { return this.out.size + this.earlier.size; }
  // Starts measuring the peak again from what is unanswered now (for a test or diagnostics measuring one period).
  resetPeak() { this.stats.peakInFlight = this.inFlight(); }
  cap() { return this.o.maxOutstanding + this.o.maxProbes; }
  oldest() { for (const at of this.out.values()) return at; return this.now(); }
  // internals
  next() {
    if (this.pending === null || this.suspended || this.inFlight() >= this.cap()) return null;
    if (this.out.size === 0) return this.send();
    if (this.out.size < this.o.maxOutstanding && this.now() - this.oldest() >= this.o.ackMs) { this.stats.timeouts++; return this.send(); }
    return null;
  }
  probe() {
    const t = this.now();
    if (this.pending === null || this.probes >= this.o.maxProbes || t - this.lastProbe < this.o.probeMs || this.inFlight() >= this.cap()) return null;
    this.probes++; this.lastProbe = t; this.stats.probes++;
    return this.send();
  }
  send() {
    const frame = this.pending; this.pending = null;
    const seq = ++this.seq; this.out.set(seq, this.now()); this.stats.sent++;
    // 1.37.2: the most pictures ever unanswered at once (the bound the gate keeps: never above cap())
    if (this.inFlight() > this.stats.peakInFlight) this.stats.peakInFlight = this.inFlight();
    return { seq, frame };
  }
}
module.exports = { FrameGate, DEFAULTS };
