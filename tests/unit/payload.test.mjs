// IPC argument sizes: counted cheaply, stopping as soon as the limit is passed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { sizeOver } = require('../../desktop/payload.js');

test('small arguments pass; big strings, bytes and nested objects do not', () => {
  assert.equal(sizeOver(['info', 'hello', 3, null, true], 1024), false);
  assert.equal(sizeOver(['x'.repeat(600)], 1024), true, 'a string counts 2 bytes a character');
  assert.equal(sizeOver([new Uint8Array(2000)], 1024), true);
  assert.equal(sizeOver([new Uint8Array(1000)], 1024), false);
  assert.equal(sizeOver([{ a: [{ b: 'y'.repeat(300) }, { c: 'z'.repeat(300) }] }], 1024), true, 'nested');
  assert.equal(sizeOver([Array.from({ length: 200 }, () => 1)], 1024), true, 'many small items');
});
test('cycles and huge payloads cost little', () => {
  const o = { a: 1 }; o.self = o;
  assert.equal(sizeOver([o], 1024), false);
  const big = Array.from({ length: 1e6 }, (_, i) => ({ i }));
  const t = performance.now(); assert.equal(sizeOver([big], 4096), true); assert.ok(performance.now() - t < 50, 'stops early');
});
