// RTSP cameras: the option that gives up on a camera that doesn't answer has another name in FFmpeg 4 than in 5 and later.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { rtspTimeoutOption, rtspTimeout } = require('../../desktop/ffmpeg-options.js');

// what each prints for: ffmpeg -h demuxer=rtsp (4.4.1 and 6.1.1)
const V4 = `  -listen_timeout    <int>        .D......... set maximum timeout (in seconds) to wait for incoming connections (-1 is infinite, imply flag listen) (from INT_MIN to INT_MAX) (default -1)
  -timeout           <int>        .D........P set maximum timeout (in seconds) to wait for incoming connections (-1 is infinite, imply flag listen) (deprecated, use listen_timeout) (from INT_MIN to INT_MAX) (default -1)
  -stimeout          <int>        .D......... set timeout (in microseconds) of socket TCP I/O operations (from INT_MIN to INT_MAX) (default 0)`;
const V6 = `  -listen_timeout    <int>        .D......... set maximum timeout (in seconds) to wait for incoming connections (-1 is infinite, imply flag listen) (from INT_MIN to INT_MAX) (default -1)
  -timeout           <int64>      .D......... set timeout (in microseconds) of socket I/O operations (from INT_MIN to I64_MAX) (default 0)`;

test('FFmpeg 4 gets -stimeout, FFmpeg 5 and later -timeout', () => {
  assert.equal(rtspTimeoutOption(V4), '-stimeout');
  assert.equal(rtspTimeoutOption(V6), '-timeout');
  assert.equal(rtspTimeoutOption(V4.replace(/\n/g, '\r\n')), '-stimeout');
});

test('no answer: the option of today', () => { for (const x of ['', null, undefined, 'Unknown format']) assert.equal(rtspTimeoutOption(x), '-timeout'); });

test('a program that cannot be asked still gives an answer, once', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-ffopt-')), f = path.join(dir, 'not-ffmpeg.exe'); fs.writeFileSync(f, 'just text');
  try { for (const file of [f, path.join(dir, 'missing.exe')]) { const got = []; await new Promise(r => rtspTimeout(file, o => { got.push(o); setTimeout(r, 200); })); assert.deepEqual(got, ['-timeout']); } }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
