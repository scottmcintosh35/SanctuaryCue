// IPC argument checks (desktop/payload.js): size in real bytes, nesting, counts, allowed types, cycles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { sizeOver, checkPayload } = require('../../desktop/payload.js');

test('small arguments pass; big strings, bytes and nested objects do not', () => {
  assert.equal(sizeOver(['info', 'hello', 3, null, true], 1024), false);
  assert.equal(sizeOver(['x'.repeat(1100)], 1024), true);
  assert.equal(sizeOver(['x'.repeat(900)], 1024), false, 'ASCII counts one byte a character');
  assert.equal(sizeOver(['é'.repeat(600)], 1024), true, 'other characters count their UTF-8 bytes');
  assert.equal(sizeOver([new Uint8Array(2000)], 1024), true);
  assert.equal(sizeOver([new Uint8Array(1000)], 1024), false);
  assert.equal(sizeOver([{ a: [{ b: 'y'.repeat(600) }, { c: 'z'.repeat(600) }] }], 1024), true, 'nested');
  assert.equal(sizeOver([Array.from({ length: 200 }, () => 1)], 1024), true, 'many small items');
});

test('Maps, Sets, Dates, typed arrays and ArrayBuffers are counted; other kinds are refused', () => {
  assert.equal(checkPayload([new Map([['a', 'x'.repeat(2000)]])], 1024), 'too large', 'a Map is counted, not skipped');
  assert.equal(checkPayload([new Set(['x'.repeat(2000)])], 1024), 'too large');
  assert.equal(checkPayload([new Map([['a', 1]]), new Set([1, 2]), new Date(), new ArrayBuffer(10), new DataView(new ArrayBuffer(4)), new Float32Array(3), 10n, null, undefined], 1024), '');
  assert.equal(checkPayload([Object.create(null)], 1024), '', 'an object with no prototype is plain');
  class Thing {} assert.match(checkPayload([new Thing()], 1024), /a Thing can't be sent/);
  assert.match(checkPayload([/x/], 1024), /a RegExp can't be sent/);
  assert.match(checkPayload([new Error('x')], 1024), /an? Error can't be sent/);
  assert.match(checkPayload([() => 1], 1024), /a function can't be sent/);
  assert.match(checkPayload([Symbol('s')], 1024), /a symbol can't be sent/);
});

test('cycles, deep nesting and too many values are refused quickly', () => {
  const o = { a: 1 }; o.self = o;
  assert.equal(checkPayload([o], 1024), 'an object that contains itself');
  const m = new Map(); m.set('m', m); assert.equal(checkPayload([m], 1024), 'an object that contains itself');
  const shared = { s: 1 }; assert.equal(checkPayload([{ a: shared, b: shared }, [shared, shared]], 1024), '', 'the same object twice is not a cycle');
  let deep = {}; for (let i = 0; i < 40; i++) deep = { d: deep };
  assert.equal(checkPayload([deep], 1e6), 'nested more than 32 deep');
  assert.equal(checkPayload([deep], 1e6, { maxDepth: 64 }), '');
  assert.equal(checkPayload([Array.from({ length: 300 }, () => 0)], 1e6, { maxItems: 100 }), 'more than 100 values');
  const big = Array.from({ length: 1e6 }, (_, i) => ({ i }));
  const t = performance.now(); assert.equal(sizeOver([big], 4096), true); assert.ok(performance.now() - t < 50, 'stops early');
  const t2 = performance.now(); assert.equal(sizeOver(['x'.repeat(5e7)], 4096), true); assert.ok(performance.now() - t2 < 50, 'a huge string is refused without counting it');
});
