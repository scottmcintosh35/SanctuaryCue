// Remote credentials: secure generation, separate scopes, upgrade compatibility, bounded failure tracking.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const auth = require('../../desktop/auth.js');
const q = s => new URLSearchParams(s);

test('PINs and keys come from the secure generator, in the right shape, and differ', () => {
  const pins = new Set(Array.from({ length: 200 }, () => auth.newPin()));
  for (const p of pins) assert.match(p, /^[1-9]\d{5}$/);
  assert.ok(pins.size > 190, 'PINs repeat too often');
  const keys = new Set(Array.from({ length: 200 }, () => auth.newKey()));
  for (const k of keys) assert.match(k, /^[\w-]{24}$/);
  assert.equal(keys.size, 200);
  const src = require('node:fs').readFileSync(new URL('../../desktop/auth.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random\s*\(/.test(src), 'auth.js must not use Math.random');
});

test('safeEqual compares exactly', () => {
  assert.ok(auth.safeEqual('123456', '123456'));
  for (const [a, b] of [['123456', '123457'], ['12345', '123456'], ['', ''], [undefined, '1'], ['1', null], [123456, '123456']]) assert.ok(!auth.safeEqual(a, b), `${a} vs ${b}`);
});

test('a new install: 6-digit PIN, own keys, no old PIN addresses, privacy and recording off for control links', () => {
  const c = auth.migrateCfg(null);
  assert.match(c.pin, /^\d{6}$/); assert.match(c.obsKey, /^[\w-]{24}$/); assert.match(c.apiKey, /^[\w-]{24}$/); assert.notEqual(c.obsKey, c.apiKey);
  assert.deepEqual([c.enabled, c.obs, c.api, c.port, c.bind, c.legacyPin, c.ver], [false, false, false, 18080, 'all', false, 2]);
  assert.deepEqual(c.perms, { production: true, privacy: false, record: false });
});

test('an upgrade from 1.34 keeps its PIN, switches and port, and its old addresses keep working', () => {
  const c = auth.migrateCfg({ enabled: true, obs: true, api: true, port: 18555, pin: '4821', ffmpeg: 'C:\\ff\\ffmpeg.exe' });
  assert.deepEqual([c.enabled, c.obs, c.api, c.port, c.pin, c.legacyPin, c.ffmpeg], [true, true, true, 18555, '4821', true, 'C:\\ff\\ffmpeg.exe']);
  assert.deepEqual(c.perms, { production: true, privacy: true, record: true });
  assert.ok(auth.credentialOk('api', c, q('pin=4821'), {}), 'old control link');
  assert.ok(auth.credentialOk('obs', c, q('pin=4821'), {}), 'old OBS address');
  // and once saved as version 2, its choices stay
  const again = auth.migrateCfg({ ...c, legacyPin: false, perms: { production: false, privacy: true, record: false } });
  assert.deepEqual([again.pin, again.obsKey, again.apiKey, again.legacyPin], [c.pin, c.obsKey, c.apiKey, false]);
  assert.deepEqual(again.perms, { production: false, privacy: true, record: false });
});

test('bad saved values are replaced, not trusted', () => {
  const c = auth.migrateCfg({ ver: 2, port: 80, pin: 'abc', obsKey: 'short', apiKey: 5, bind: '0.0.0.0; rm', perms: { privacy: 'yes' } });
  assert.equal(c.port, 18080); assert.match(c.pin, /^\d{6}$/); assert.match(c.obsKey, /^[\w-]{24}$/); assert.match(c.apiKey, /^[\w-]{24}$/);
  assert.equal(c.bind, 'all'); assert.equal(c.perms.privacy, false);
  assert.equal(auth.migrateCfg({ ver: 2, bind: '192.168.1.20' }).bind, '192.168.1.20');
  assert.equal(auth.migrateCfg({ ver: 2, bind: 'local' }).bind, 'local');
});

test('each kind of client needs its own credential', () => {
  const c = auth.migrateCfg(null);
  assert.ok(auth.credentialOk('phone', c, q(''), { 'x-pin': c.pin }));
  assert.ok(auth.credentialOk('phone', c, q('pin=' + c.pin), {}));
  assert.ok(!auth.credentialOk('phone', c, q('key=' + c.apiKey), {}), 'a key is not the phone PIN');
  assert.ok(auth.credentialOk('obs', c, q('key=' + c.obsKey), {}));
  assert.ok(!auth.credentialOk('obs', c, q('key=' + c.apiKey), {}), 'control-link key opened OBS');
  assert.ok(!auth.credentialOk('obs', c, q('pin=' + c.pin), {}), 'PIN opened OBS on a new install');
  assert.ok(auth.credentialOk('api', c, q(''), { 'x-key': c.apiKey }));
  assert.ok(!auth.credentialOk('api', c, q('key=' + c.obsKey), {}), 'OBS key drove control links');
  assert.ok(!auth.credentialOk('api', c, q('pin=' + c.pin), {}), 'PIN drove control links on a new install');
  assert.ok(!auth.credentialOk('api', { ...c, legacyPin: true }, q('pin=' + c.pin + '&key=wrongwrongwrongwrong'), {}), 'a wrong key with a right PIN');
  assert.ok(!auth.credentialOk('other', c, q('pin=' + c.pin), {}));
});

test('wrong tries lock an address for a while, and the list stays bounded', () => {
  let t = 1e6; const f = new auth.FailureTracker({ limit: 3, lockMs: 1000, max: 50, now: () => t });
  f.fail('a'); f.fail('a'); assert.ok(!f.locked('a')); f.fail('a'); assert.ok(f.locked('a'));
  t += 1001; assert.ok(!f.locked('a'));
  f.ok('a'); assert.equal(f.size, 0);
  for (let i = 0; i < 5000; i++) f.fail('10.0.' + (i >> 8) + '.' + (i & 255));
  assert.equal(f.size, 50);
  f.fail('b'); f.fail('b'); t += 16 * 60000; assert.equal(f.fail('b'), 1, 'old failures are forgotten');
});
