// Pictures and videos for the full-service OBS page (desktop/obs-media.js), and finding OBS (desktop/obs-detect.js), 1.41.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createObsMedia, mediaIds, byteRange, PIECE } = require('../../desktop/obs-media.js');
const { obsLocal } = require('../../desktop/obs-detect.js');

test('ids come from the live state, however deep, and only real ones', () => {
  assert.deepEqual([...mediaIds({ bg: { mediaId: 'a1' }, slide: { vis: { elements: [{ bind: { mediaId: 'b2' } }] } }, sg: { screen: { bg: { mediaId: 'c3' } } }, logo: { mediaId: '' }, x: { mediaId: '../../secret' } })], ['a1', 'b2', 'c3']);
});
test('byte ranges', () => {
  assert.deepEqual(byteRange('bytes=0-9', 100), [0, 9]); assert.deepEqual(byteRange('bytes=90-', 100), [90, 99]); assert.deepEqual(byteRange('bytes=-10', 100), [90, 99]); assert.deepEqual(byteRange('bytes=0-999', 100), [0, 99]);
  assert.equal(byteRange('bytes=100-', 100), false); assert.equal(byteRange(undefined, 100), null); assert.equal(byteRange('items=1-2', 100), null); assert.equal(byteRange('bytes=-', 100), null);
});
async function rig(fn, { type = 'video/mp4', size = 3 * 1024 * 1024 + 7, lie } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-obsm-')), data = Buffer.alloc(size, 0).map((_, i) => i % 251); let asked = [], t = 1e6;
  const M = createObsMedia({ dir: path.join(dir, 'x'), now: () => t, ask: id => { asked.push(id); if (lie === 'silent') return; setImmediate(() => { for (let a = 0, n = 0; a < size; a += 1048576, n++) if (!M.piece(id, n, type, new Uint8Array(data.subarray(a, a + 1048576)), a + 1048576 >= size)) return; }); } });
  const srv = http.createServer((q, r) => M.serve(q, r, decodeURIComponent(q.url.slice(1)))); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const get = (id, headers = {}) => new Promise((res, rej) => http.get({ port: srv.address().port, path: '/' + encodeURIComponent(id), headers }, r => { const b = []; r.on('data', d => b.push(d)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(b) })); r.on('error', rej); }).on('error', rej));
  try { await fn({ M, get, data, asked, tick: ms => { t += ms; }, dir }); } finally { M.clear(); srv.closeAllConnections(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
test('only what the livestream shows is served; it is asked for once; ranges work', () => rig(async ({ M, get, data, asked }) => {
  assert.equal((await get('v1')).status, 404, 'nothing is live'); M.setLive({ bg: { mediaId: 'v1' } });
  const [a, b] = await Promise.all([get('v1'), get('v1', { Range: 'bytes=5-14' })]); assert.equal(a.status, 200); assert.ok(a.body.equals(data)); assert.equal(b.status, 206); assert.ok(b.body.equals(data.subarray(5, 15))); assert.equal(b.headers['content-range'], `bytes 5-14/${data.length}`);
  assert.equal(a.headers['content-type'], 'video/mp4'); assert.equal(a.headers['cache-control'], 'no-store'); assert.match(a.headers['content-security-policy'], /default-src 'none'.*sandbox/); assert.deepEqual(asked, ['v1']);
  assert.equal((await get('v2')).status, 404); assert.equal((await get('../../package.json')).status, 404); assert.equal((await get('v1', { Range: `bytes=${data.length}-` })).status, 416); assert.deepEqual(asked, ['v1'], 'nothing else was asked of the console');
}));
test('privacy: nothing is served from that moment, also not what was already here; a changed slide keeps its picture a few seconds', () => rig(async ({ M, get, tick }) => {
  M.setLive({ bg: { mediaId: 'v1' } }); assert.equal((await get('v1')).status, 200);
  M.setLive({ privacy: {}, bg: { mediaId: 'v1' } }); assert.equal((await get('v1')).status, 404);
  M.setLive({ bg: { mediaId: 'v1' } }); M.setLive({ bg: { mediaId: 'v3' } }); assert.equal((await get('v1')).status, 200, 'while it fades out'); tick(4500); assert.equal((await get('v1')).status, 404);
}));
test('privacy coming on while a file is being fetched: the waiting request gets nothing', () => rig(async ({ M, get }) => {
  M.setLive({ bg: { mediaId: 'v1' } }); const p = get('v1'); await new Promise(r => setTimeout(r, 60)); M.setLive({ privacy: {} }); assert.equal(M.piece('v1', 0, 'video/mp4', new Uint8Array(3), true), false); assert.equal((await p).status, 404);
}, { lie: 'silent' }));
test('only pictures and videos; pieces in order; big pieces refused; the folder goes', async () => {
  await rig(async ({ M, get }) => { M.setLive({ bg: { mediaId: 'h' } }); assert.equal((await get('h')).status, 404); }, { type: 'text/html' });
  await rig(async ({ M, get, dir }) => { M.setLive({ bg: { mediaId: 'a' } });
    let p = get('a'); await new Promise(r => setTimeout(r, 40)); assert.equal(M.piece('a', 1, 'image/png', new Uint8Array(1), true), false, 'out of order'); assert.equal((await p).status, 404);
    p = get('a'); await new Promise(r => setTimeout(r, 40)); assert.equal(M.piece('a', 0, 'image/png', new Uint8Array(PIECE + 1), true), false); assert.equal((await p).status, 404); assert.equal(M.piece('zz', 0, 'image/png', new Uint8Array(1), true), false, 'never asked for');
    M.clear(); assert.ok(!fs.existsSync(path.join(dir, 'x'))); }, { lie: 'silent' });
});
test('finding OBS: whether its server is on, and never its password', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-obsd-')); try {
    assert.deepEqual(obsLocal(d), { installed: false, server: null, port: 4455, auth: null }); assert.equal(obsLocal('').installed, false);
    const c = path.join(d, 'obs-studio', 'plugin_config', 'obs-websocket'); fs.mkdirSync(c, { recursive: true }); assert.deepEqual(obsLocal(d), { installed: true, server: null, port: 4455, auth: null });
    fs.writeFileSync(path.join(c, 'config.json'), JSON.stringify({ server_enabled: true, server_port: 4460, auth_required: true, server_password: 'TOPSECRET' })); const r = obsLocal(d); assert.deepEqual(r, { installed: true, server: true, port: 4460, auth: true }); assert.ok(!JSON.stringify(r).includes('TOPSECRET'));
    fs.writeFileSync(path.join(c, 'config.json'), '{broken'); assert.equal(obsLocal(d).server, null);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
