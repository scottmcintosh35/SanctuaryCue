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
