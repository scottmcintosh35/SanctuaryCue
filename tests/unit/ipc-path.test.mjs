// Which pages count as SanctuaryCue's own (desktop/app-page.js), and the IPC argument schemas (desktop/ipc-schema.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { appPageCheck } = require('../../desktop/app-page.js');
const { SCHEMAS, checkArgs } = require('../../desktop/ipc-schema.js');

test('Windows paths: the app page in any spelling of its path, nothing else', () => {
  const ok = appPageCheck('C:\\Program Files\\SanctuaryCue\\resources\\app.asar\\app\\index.html', { windows: true });
  for (const u of ['file:///C:/Program%20Files/SanctuaryCue/resources/app.asar/app/index.html',
    'file:///c:/program files/sanctuarycue/resources/app.asar/app/index.html',              // drive letter and case
    'file:///C:/Program%20Files/SanctuaryCue/resources/app.asar/app/index.html?view=output#x',
    'file:///C:/Program%20Files/SanctuaryCue/resources/app.asar/app/../app/./index.html'])   // dot segments
    assert.equal(ok(u), true, u);
  for (const u of ['file:///C:/Program%20Files/SanctuaryCue/resources/app.asar/app/remote.html',
    'file:///C:/Users/me/Downloads/app/index.html', 'file:///D:/Program%20Files/SanctuaryCue/resources/app.asar/app/index.html',
    'file:///C:/Program%20Files/SanctuaryCue/resources/app.asar/app/index.html.evil',
    'file:///C:/Program%20Files/SanctuaryCue/resources/app.asar/app/index.html%00.txt',
    'file:///C:/Program%20Files/SanctuaryCue/resources/app.asar/app%5Cindex.html',             // encoded separators: refused by fileURLToPath
    'file:///C:/Program%20Files/SanctuaryCue/resources/app.asar/app%2Findex.html',
    'file:///C:/Program%20Files/SanctuaryCue/resources/app.asar/app/%2e%2e/app/index.html/..',
    'file://evil-server/C$/Program%20Files/SanctuaryCue/resources/app.asar/app/index.html',    // a UNC path on another computer
    'https://example.com/app/index.html', 'http://127.0.0.1:18080/', 'devtools://devtools/bundled/x.html', 'about:blank',
    'file:', 'file://', 'not a url', '', 'file:///C:/Program%20Files/SanctuaryCue/resources/app.asar/app/index%2.html']) assert.equal(ok(u), false, u);
  for (const v of [null, undefined, 42, {}, 'file:///' + 'a/'.repeat(20000)]) assert.equal(ok(v), false, String(v).slice(0, 30));
});

test('UNC install folders work on Windows', () => {
  const ok = appPageCheck('\\\\server\\apps\\SanctuaryCue\\app\\index.html', { windows: true });
  assert.equal(ok('file://server/apps/SanctuaryCue/app/index.html'), true);
  assert.equal(ok('file://other/apps/SanctuaryCue/app/index.html'), false);
});

test('POSIX paths: exact case, encoded characters decoded, no backslash tricks', () => {
  const ok = appPageCheck('/opt/Sanctuary Cue/app/index.html', { windows: false });
  assert.equal(ok('file:///opt/Sanctuary%20Cue/app/index.html'), true);
  assert.equal(ok('file:///opt/Sanctuary%20Cue/app/index.html?view=stream'), true);
  assert.equal(ok('file:///opt/Sanctuary%20Cue/app/sub/../index.html'), true);
  assert.equal(ok('file:///opt/sanctuary%20cue/app/index.html'), false, 'case matters');
  assert.equal(ok('file:///opt/Sanctuary%20Cue/app%2Findex.html'), false, 'an encoded / is refused by fileURLToPath');
  assert.equal(ok('file://host/opt/Sanctuary%20Cue/app/index.html'), false, 'no hosts');
});

test('every IPC channel the shell registers has a schema', () => {
  const src = fs.readdirSync(new URL('../../desktop/', import.meta.url)).filter(f => f.endsWith('.js'))
    .map(f => fs.readFileSync(new URL('../../desktop/' + f, import.meta.url), 'utf8')).join('\n');
  const used = [...src.matchAll(/ipc\.(?:handle|on)\('([a-z0-9-]+)'/g)].map(m => m[1]);
  assert.ok(used.length > 50, 'found the channels: ' + used.length);
  assert.deepEqual(used.filter(c => !SCHEMAS[c]), [], 'channels without a schema');
});

test('arguments are checked against the schema, with a reason', () => {
  assert.equal(checkArgs('backup-get', ['D:\\Backup', 'media', 'a.jpg']), '');
  assert.match(checkArgs('backup-get', ['D:\\Backup', 'media', 5]), /argument 3 is not str/);
  assert.match(checkArgs('backup-get', ['D:\\Backup', 'media', 'a', 'extra']), /4 arguments, expected at most 3/);
  assert.equal(checkArgs('remote-enable', [true]), '', 'optional argument left out');
  assert.match(checkArgs('remote-enable', ['yes', 'api']), /argument 1 is not bool/);
  assert.equal(checkArgs('rec-start', ['stream']), ''); assert.equal(checkArgs('rec-start', []), '', 'what to record is optional');
  assert.match(checkArgs('rec-start', [{ stream: true }]), /argument 1 is not str/);
  assert.equal(checkArgs('obs-live', ['{"slide":null}']), '', 'the OBS state goes as JSON text');
  assert.equal(checkArgs('save-file', ['a.png', new Uint8Array(3), 'png']), '');
  assert.match(checkArgs('remote-set', [Object.create({ evil: 1 })]), /not obj/, 'objects with a prototype other than Object');
  assert.match(checkArgs('netcam-ack', ['cam1', -1]), /argument 2 is not int/);
  assert.match(checkArgs('no-such-channel', []), /no schema/);
});
