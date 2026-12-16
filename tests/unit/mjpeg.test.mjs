// Network camera pictures: whole pictures only, the newest one, and memory that stays bounded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { FrameSplitter } = require('../../desktop/mjpeg.js');
const jpeg = (n, size = 100) => Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(size, n), Buffer.from([0xff, 0xd9])]);

test('pictures split across pieces come out whole', () => {
  const s = new FrameSplitter(), f = jpeg(7, 1000);
  assert.equal(s.push(f.subarray(0, 300)).frame, null);
  assert.equal(s.push(f.subarray(300, 900)).frame, null);
  const r = s.push(f.subarray(900)); assert.deepEqual(r.frame, f); assert.equal(r.count, 1); assert.equal(s.pending, 0);
});

test('only the newest of several pictures in one piece is kept (no queue of old pictures)', () => {
  const s = new FrameSplitter(), r = s.push(Buffer.concat([jpeg(1), jpeg(2), jpeg(3), jpeg(4).subarray(0, 50)]));
  assert.deepEqual(r.frame, jpeg(3)); assert.equal(r.count, 3); assert.equal(s.pending, 50);
});

test('data without a picture end never grows past the limit', () => {
  const s = new FrameSplitter(10000);
  s.push(Buffer.from([0xff, 0xd8]));
  for (let i = 0; i < 100; i++) s.push(Buffer.alloc(1000, 1));
  assert.ok(s.pending <= 10000, 'pending ' + s.pending); assert.ok(s.dropped >= 1);
  assert.deepEqual(s.push(jpeg(9)).frame, jpeg(9), 'pictures come through again afterwards');
});

test('junk before a picture is skipped, and the unfinished part is a copy', () => {
  const s = new FrameSplitter(), big = Buffer.concat([Buffer.alloc(500, 0x11), jpeg(5), Buffer.from([0xff, 0xd8, 1, 2, 3])]);
  assert.deepEqual(s.push(big).frame, jpeg(5));
  big.fill(0); assert.equal(s.pending, 5); assert.deepEqual(s.push(Buffer.from([0xff, 0xd9])).frame, Buffer.from([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]));
});
