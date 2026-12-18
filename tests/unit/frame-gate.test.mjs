// Camera pictures to one window (desktop/frame-gate.js): numbered, answered, never piling up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { FrameGate } = require('../../desktop/frame-gate.js');
const clock = () => { const c = { t: 1000 }; c.now = () => c.t; return c; };

test('a quick window gets every picture, numbered in order', () => {
  const c = clock(), g = new FrameGate({ now: c.now });
  for (let i = 1; i <= 5; i++) { const s = g.offer('f' + i); assert.deepEqual(s, { seq: i, frame: 'f' + i }); c.t += 10; assert.equal(g.ack(i).ok, true); }
  assert.equal(g.stats.sent, 5); assert.equal(g.stats.skipped, 0); assert.equal(g.stats.latencyMaxMs, 10);
});

test('a slow window: only the newest picture waits, and goes when it answers', () => {
  const c = clock(), g = new FrameGate({ now: c.now });
  assert.equal(g.offer('a').seq, 1);
  for (const f of ['b', 'c', 'd']) { c.t += 100; assert.equal(g.offer(f), null); }
  assert.equal(g.stats.skipped, 2, 'b and c were replaced'); assert.equal(g.outstanding(), 1);
  c.t += 500; const r = g.ack(1); assert.equal(r.ok, true); assert.deepEqual(r.send, { seq: 2, frame: 'd' }); assert.equal(r.latency, 800);
});

test('a missing answer: after ackMs one more picture goes, never more than maxOutstanding', () => {
  const c = clock(), g = new FrameGate({ now: c.now, ackMs: 2000, maxOutstanding: 2, suspendMs: 1e9 });
  g.offer('a');
  let sent = 1;
  for (let i = 0; i < 600; i++) { c.t += 100; if (g.offer('f' + i)) sent++; if (g.tick().send) sent++; }   // a minute of pictures, no answers
  assert.equal(sent, 2, 'one timed-out extra, then nothing'); assert.equal(g.outstanding(), 2); assert.equal(g.stats.timeouts, 1);
});

test('a late answer still counts; duplicate, stale and invented answers do not free a slot', () => {
  const c = clock(), g = new FrameGate({ now: c.now, ackMs: 2000 });
  g.offer('a'); c.t += 2500; g.offer('b');                       // 1 timed out, 2 sent
  assert.equal(g.outstanding(), 2);
  c.t += 100; assert.equal(g.ack(1).ok, true, 'the late answer for 1');
  assert.deepEqual([g.ack(1).ok, g.ack(1).why], [false, 'already answered or dropped'], 'a duplicate');
  assert.deepEqual([g.ack(99).ok, g.ack(99).why], [false, 'never sent']);
  assert.deepEqual([g.ack('2').ok, g.ack(undefined).ok], [false, false], 'not a number');
  assert.equal(g.outstanding(), 1, 'picture 2 is still on its way');
  assert.equal(g.offer('c'), null, 'so the next one waits');
  assert.equal(g.stats.badAcks, 6, 'each refused answer is counted');
  assert.deepEqual(g.ack(2).send, { seq: 3, frame: 'c' });
});

test('answers in a different order (a skipped picture answered first) are fine', () => {
  const c = clock(), g = new FrameGate({ now: c.now, ackMs: 100 });
  g.offer('a'); c.t += 150; g.offer('b');
  assert.equal(g.ack(2).ok, true); assert.equal(g.ack(1).ok, true); assert.equal(g.stats.badAcks, 0);
});

test('a frozen window is suspended, probed a few times at most, and resumes when it answers', () => {
  const c = clock(), g = new FrameGate({ now: c.now, ackMs: 2000, maxOutstanding: 2, suspendMs: 10000, probeMs: 15000, maxProbes: 3 });
  let sent = 0, suspendedAt = -1;
  for (let i = 0; i < 36000; i++) {                               // an hour at 10 pictures a second, no answers
    c.t += 100; if (g.offer(i)) sent++;
    if (i % 10 === 0) { const r = g.tick(); if (r.send) sent++; if (r.suspended) suspendedAt = c.t; }
  }
  assert.ok(g.suspended && suspendedAt > 0, 'suspended'); assert.equal(g.stats.suspensions, 1);
  assert.equal(sent, 1 + 1 + 3, 'one, one timed out, then three probes in an hour');
  assert.equal(g.outstanding(), 5, 'the window holds at most maxOutstanding + maxProbes');
  const r = g.ack(1); assert.equal(r.ok, true); assert.equal(r.resumed, true); assert.equal(g.suspended, false);
  assert.ok(r.send || g.outstanding() >= 2, 'sending again as slots free');
  for (const s of [2, 3, 4, 5]) g.ack(s);
  assert.equal(g.outstanding() <= 1, true); assert.equal(g.stats.resumes, 1);
});

test('a window that subscribes again starts afresh', () => {
  const c = clock(), g = new FrameGate({ now: c.now });
  g.offer('a'); c.t += 3000; g.offer('b'); c.t += 11000; g.tick();
  assert.equal(g.suspended, true); g.reset();
  assert.equal(g.suspended, false); assert.equal(g.outstanding(), 0); assert.deepEqual(g.offer('c'), { seq: 3, frame: 'c' });
  assert.equal(g.ack(1).ok, false, 'answers from before the reset are ignored');
});

// ---- 1.35.3 ----
test('subscribing again and again cannot get past the limit: a stalled window holds at most maxOutstanding + maxProbes', () => {
  const c = clock(), g = new FrameGate({ now: c.now, ackMs: 2000, maxOutstanding: 2, suspendMs: 10000, probeMs: 15000, maxProbes: 3 });
  let sent = 0;
  for (let i = 0; i < 3000; i++) {                 // five minutes at 10 pictures a second; it subscribes again every second; no answers
    c.t += 100; if (g.offer(i)) sent++;
    if (i % 10 === 0) { g.reset(); const r = g.tick(); if (r.send) sent++; }
  }
  assert.equal(sent, 5, 'five pictures in all, never more'); assert.equal(g.inFlight(), 5); assert.ok(g.stats.resubscribes >= 299);
});

test('numbers stay unique across rounds, and a stale answer frees only its own round\'s slot', () => {
  const c = clock(), g = new FrameGate({ now: c.now });
  const seqs = [];
  for (let round = 0; round < 4; round++) { const s = g.offer('r' + round); seqs.push(s.seq); g.reset(); }
  assert.deepEqual(seqs, [1, 2, 3, 4], 'every picture its own number');
  assert.equal(g.inFlight(), 4); assert.equal(g.offer('x').seq, 5); assert.equal(g.inFlight(), 5, 'the cap: 2 + 3');
  assert.equal(g.offer('y'), null, 'full: waits');
  // an answer from an earlier round: stale, frees it (and the rounds before it), doesn't resume, time or answer this round
  const st = g.ack(2);
  assert.deepEqual([st.ok, st.stale], [false, true]); assert.equal(g.inFlight(), 3, 'pictures 1 and 2 left the count');
  assert.equal(g.stats.acked, 0); assert.equal(g.stats.latencyMaxMs, 0); assert.equal(g.outstanding(), 1, 'this round still waits for 5');
  assert.equal(g.ack(2).ok, false, 'answering it twice does nothing');
  // an answer for this round clears whatever is left of earlier rounds
  c.t += 50; const r = g.ack(5); assert.equal(r.ok, true); assert.equal(g.inFlight(), r.send ? 1 : 0); assert.equal(g.stats.latencyMaxMs, 50);
});

test('a reloaded window answering nothing from before still gets pictures straight away (within the cap)', () => {
  const c = clock(), g = new FrameGate({ now: c.now });
  g.offer('a'); c.t += 2500; g.offer('b');         // 2 unanswered
  g.reset();                                          // the page subscribed again
  const s = g.offer('c'); assert.equal(s.seq, 3, 'sent at once'); c.t += 20; assert.equal(g.ack(3).ok, true);
  assert.equal(g.inFlight(), 0, 'its answer shows the old pictures are gone');
});

// 1.37.2: the e2e back-pressure test once counted 6 pictures sent where the bound is 5. That run had one picture still
// sent, and answered normally, just before the page froze; the gate's bound is on pictures *unanswered* at once. This
// reproduces that order of events and checks both: one answered picture before the storm, then a stalled window that
// subscribes again and again: 6 sent in all, but never more than 5 unanswered (peakInFlight), as the gate promises.
test('a picture answered just before a stall is not one of the stall\'s pictures: the bound is on unanswered pictures', () => {
  const c = clock(), g = new FrameGate({ now: c.now, ackMs: 2000, maxOutstanding: 2, suspendMs: 10000, probeMs: 15000, maxProbes: 3 });
  const first = g.offer('before'); c.t += 30; assert.equal(g.ack(first.seq).ok, true, 'answered normally');
  g.resetPeak();
  let sent = 1;
  for (let i = 0; i < 600; i++) { c.t += 100; if (g.offer(i)) sent++; if (i % 10 === 0) { g.reset(); const r = g.tick(); if (r.send) sent++; } }
  assert.equal(sent, 6, 'six pictures went out in all: one answered before the stall, five during it');
  assert.equal(g.stats.peakInFlight, 5, 'never more than maxOutstanding + maxProbes unanswered at once');
  assert.ok(g.inFlight() <= g.cap());
});

test('the peak of unanswered pictures never passes the cap, whatever order offers, answers, ticks and resets come in', () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let run = 0; run < 50; run++) {
    const c = clock(), g = new FrameGate({ now: c.now, ackMs: 300, maxOutstanding: 2, suspendMs: 1500, probeMs: 700, maxProbes: 3 });
    const sentSeqs = [];
    for (let i = 0; i < 2000; i++) {
      c.t += Math.floor(rnd() * 80);
      const x = rnd();
      if (x < 0.5) { const s = g.offer(i); if (s) sentSeqs.push(s.seq); }
      else if (x < 0.7 && sentSeqs.length) g.ack(sentSeqs.splice(Math.floor(rnd() * sentSeqs.length), 1)[0]);
      else if (x < 0.9) { const r = g.tick(); if (r.send) sentSeqs.push(r.send.seq); }
      else if (x < 0.95) g.reset();
      else g.ack(Math.floor(rnd() * 3000));
      assert.ok(g.inFlight() <= g.cap(), `run ${run}, step ${i}: ${g.inFlight()} unanswered`);
    }
    assert.ok(g.stats.peakInFlight <= g.cap(), `run ${run}: peak ${g.stats.peakInFlight}`);
  }
});
