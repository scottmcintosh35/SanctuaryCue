// Remote commands: only known commands, checked parameters, permissions, the privacy lock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { checkCommand, parseJsonObject, API_NAMES } = require('../../desktop/control-api.js');
const ALL = { perms: { production: true, privacy: true, record: true } };

test('every command 1.34 accepted is still accepted', () => {
  const old = ['next', 'prev', 'take', 'clear', 'clearText', 'clearBg', 'logo', 'bug', 'black', 'output', 'timer', 'notes', 'ticker', 'notesUp', 'notesDown', 'hideMsg', 'msg', 'goto', 'item',
    'audioPlay', 'audioStop', 'audioFade', 'nextItem', 'prevItem', 'altItem', 'altNext', 'altPrev', 'altMirror', 'lt', 'ltHide', 'camPreview', 'camCut', 'camAuto', 'camBlack', 'camFreeze',
    'camPrevious', 'camPreset', 'camScene', 'privacy', 'recStart', 'recStop'];
  const since141 = ['slt', 'sltHide', 'streamBlack', 'streamScreen', 'streamBrand', 'streamRef', 'obsScene', 'obsPreview', 'obsTake'];   // the livestream's own graphics and OBS
  assert.deepEqual([...API_NAMES].sort(), [...old, ...since141].sort());
  for (const c of since141) { assert.ok(checkCommand('api', c, {}, ALL).ok, c); assert.equal(checkCommand('api', c, {}, {}).status, 403, c + ' needs its permission'); }
  for (const c of old) assert.ok(checkCommand('api', c, {}, ALL).ok, c);
});

test('unknown commands and inherited names are refused', () => {
  for (const c of ['nothing', '__proto__', 'constructor', 'toString', '', undefined, 5]) assert.equal(checkCommand('api', c, {}, ALL).status, 404, String(c));
});

test('parameters are checked and converted; unknown ones are dropped', () => {
  assert.deepEqual(checkCommand('api', 'item', { n: '3', slide: '2', pin: '1234', evil: 'x' }, ALL).cmd, { cmd: 'item', n: 3, slide: 2 });
  assert.deepEqual(checkCommand('api', 'msg', { text: 'Car lights on', secs: '20' }, ALL).cmd, { cmd: 'msg', text: 'Car lights on', secs: 20 });
  assert.equal(checkCommand('api', 'msg', { text: 'x'.repeat(500) }, ALL).cmd.text.length, 200, 'long text is cut');
  assert.equal(checkCommand('api', 'msg', { text: 'x'.repeat(5000) }, ALL).status, 400, 'far too long text');
  assert.deepEqual(checkCommand('api', 'camScene', { n: 'Sermon', go: '1' }, ALL).cmd, { cmd: 'camScene', n: 'Sermon', go: true });
  assert.deepEqual(checkCommand('api', 'camBlack', {}, ALL).cmd, { cmd: 'camBlack' }, 'no on = toggle');
  assert.deepEqual(checkCommand('api', 'audioFade', { secs: '2.5' }, ALL).cmd, { cmd: 'audioFade', secs: 2.5 });
  for (const [c, p] of [['item', { n: '0' }], ['item', { n: '1e3' }], ['item', { n: 'abc' }], ['camBlack', { on: 'maybe' }], ['audioFade', { secs: '99' }], ['goto', { itemId: '../x' }], ['msg', { text: { a: 1 } }], ['lt', { secs: '-1' }]])
    assert.equal(checkCommand('api', c, p, ALL).status, 400, `${c} ${JSON.stringify(p)}`);
});

test('the phone remote can only do what its page offers', () => {
  for (const c of ['next', 'prev', 'black', 'goto', 'msg', 'notesDown']) assert.ok(checkCommand('phone', c, {}).ok, c);
  for (const c of ['privacy', 'recStart', 'recStop', 'camCut', 'audioPlay', 'take']) assert.equal(checkCommand('phone', c, {}).status, 403, c);
});

test('control links need permission for cameras, privacy and recording', () => {
  const none = { perms: { production: false, privacy: false, record: false } };
  for (const c of ['camCut', 'camScene', 'privacy', 'recStart', 'recStop']) assert.equal(checkCommand('api', c, {}, none).status, 403, c);
  for (const c of ['next', 'black', 'lt', 'audioStop']) assert.ok(checkCommand('api', c, {}, none).ok, c);
  assert.equal(checkCommand('api', 'privacy', {}, {}).status, 403, 'no permissions given at all');
});

test('a locked privacy can be turned on but not off or toggled from outside', () => {
  const o = { ...ALL, privacyLocked: true };
  assert.ok(checkCommand('api', 'privacy', { on: '1' }, o).ok);
  assert.equal(checkCommand('api', 'privacy', { on: '0' }, o).status, 423);
  assert.equal(checkCommand('api', 'privacy', {}, o).status, 423);
});

test('JSON bodies: plain objects only, size-limited, flat', () => {
  assert.deepEqual(parseJsonObject('{"cmd":"next"}'), { cmd: 'next' });
  for (const b of ['', 'null', '[1]', '"x"', '5', '{bad', '{"a":{"b":1}}', '{"a":[1]}', '{"a":"' + 'x'.repeat(5000) + '"}']) assert.equal(parseJsonObject(b), null, b.slice(0, 20));
});
