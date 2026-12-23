// Pictures and videos for the full-service OBS page (desktop/obs-media.js), and finding OBS (desktop/obs-detect.js), 1.41.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createObsMedia, mediaIds, byteRange, sweep, PIECE } = require('../../desktop/obs-media.js');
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
    M.clear(); assert.deepEqual(fs.readdirSync(dir), []); }, { lie: 'silent' });
});
// 1.46.1: limits
const wait = ms => new Promise(r => setTimeout(r, ms));
async function lim(fn, limits, { free, size = {} } = {}) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-obsl-')), asked = [], said = []; let t = 1e6;
  const M = createObsMedia({ dir: path.join(dir, 'x'), now: () => t, limits, free, ask: (id, token) => asked.push([id, token]), problem: p => said.push(p.code) });
  const send = async (id, n, { type = 'image/png', cut = 1000, total = n, token } = {}) => { const k = token ?? asked.filter(a => a[0] === id).at(-1)[1]; for (let a = 0, i = 0; a < n || !i; a += cut, i++) { const r = M.piece(id, i, type, new Uint8Array(Math.min(cut, n - a)).fill(i + 1), a + cut >= n, k, total); if (r === false || !await r) return false; } return true; };
  const srv = http.createServer((q, r) => M.serve(q, r, q.url.slice(1))); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const get = id => new Promise((res, rej) => http.get({ port: srv.address().port, path: '/' + id, agent: false }, r => { let n = 0; r.on('data', d => { n += d.length; }); r.on('end', () => res([r.statusCode, n])); r.on('error', () => res(['cut', n])); }).on('error', rej));
  const load = async (id, n) => { const p = get(id); await wait(30); await send(id, n); return p; }, show = (...ids) => M.setLive({ l: ids.map(mediaId => ({ mediaId })) });
  try { await fn({ M, get, send, load, show, asked, said, tick: ms => { t += ms; }, dir, port: srv.address().port, size }); } finally { M.clear(); srv.closeAllConnections(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); } }
test('limits: all files together, also those on the livestream and on their way; what is shown is never thrown out', () => lim(async ({ M, get, load, show, said, tick }) => {
  show('a', 'b'); assert.deepEqual(await load('a', 4000), [200, 4000]); assert.deepEqual(await load('b', 4000), [200, 4000]); show('a', 'b', 'c'); assert.equal((await load('c', 4000))[0], 404); assert.deepEqual(said, ['cache']); assert.ok(M.stats().bytes <= 10000);
  assert.deepEqual(await get('a'), [200, 4000], 'what was there still plays'); show('b', 'c'); tick(5000); assert.deepEqual(await load('c', 4000), [200, 4000], 'one no longer shown makes room'); await wait(30); assert.ok(M.stats().bytes <= 10000); assert.equal(M.stats().evicted, 1); assert.equal((await get('b'))[0], 200);
}, { cacheBytes: 10000 }));
test('limits: one file, by the size it says and the size it has; the disk stays partly free', async () => {
  await lim(async ({ load, show, said, M, get, send }) => { show('a', 'b'); assert.equal((await load('a', 6000))[0], 404); const p = get('b'); await wait(30); assert.equal(await send('b', 6000, { total: 10 }), false); assert.equal((await p)[0], 404); assert.deepEqual(said, ['big', 'big']); await wait(50); assert.equal(M.stats().bytes, 0, 'nothing is left of it'); }, { fileBytes: 5000 });
  let left = 20000; await lim(async ({ load, show, said }) => { show('a', 'b'); assert.equal((await load('a', 5000))[0], 200); left = 12000; assert.equal((await load('b', 5000))[0], 404); assert.deepEqual(said, ['disk']); }, { freeBytes: 10000 }, { free: () => left });
});
test('limits: how many come at once, how many wait, how many ask for one', () => lim(async ({ M, get, send, show, asked, said }) => {
  show('a', 'b', 'c', 'd'); const p = []; for (const id of ['a', 'b', 'c']) { p.push(get(id)); await wait(30); } assert.deepEqual(asked.map(x => x[0]), ['a', 'b'], 'two at once'); assert.equal((await get('d'))[0], 404); assert.deepEqual(said, ['busy']); const more = [get('a'), get('a')]; await wait(30); assert.equal(M.stats().refused >= 2, true);
  await send('a', 10); await wait(20); assert.deepEqual(asked.map(x => x[0]), ['a', 'b', 'c'], 'then the next'); await send('b', 10); await send('c', 10); assert.deepEqual((await Promise.all(p)).map(x => x[0]), [200, 200, 200]); assert.deepEqual((await Promise.all(more)).map(x => x[0]).sort(), [200, 404]);
}, { coming: 2, waiting: 1, asking: 2 }));
test('no longer wanted, or replaced: the transfer stops, and the rest of an old answer is not taken for the new one', () => lim(async ({ M, get, send, show, asked, dir }) => {
  show('a'); let p = get('a'); await wait(30); const old = asked[0][1]; assert.equal(await M.piece('a', 0, 'image/png', new Uint8Array(1000), false, old, 3000), true); show('b'); assert.equal((await p)[0], 404); assert.equal(M.piece('a', 1, 'image/png', new Uint8Array(1000), false, old, 3000), false); await wait(60); assert.equal(M.stats().bytes, 0); assert.deepEqual(fs.readdirSync(path.join(dir, fs.readdirSync(dir)[0])), [], 'the part that came is gone');
  show('a'); p = get('a'); await wait(30); M.piece('a', 0, 'image/png', new Uint8Array(1000), false, asked[1][1], 2000); M.forget('a'); assert.equal((await p)[0], 404); p = get('a'); await wait(30); assert.equal(M.piece('a', 0, 'image/png', new Uint8Array(5), true, asked[1][1], 5), false, 'an earlier answer'); assert.equal(await send('a', 777), true); assert.deepEqual(await p, [200, 777]);
}, {}));
test('limits: a console that says nothing, a transfer without end, a page that stops reading, too many downloads', async () => {
  await lim(async ({ get, show, said, M, tick, asked }) => { show('a', 'b'); assert.equal((await get('a'))[0], 404); assert.deepEqual(said, ['silent']); const p = get('b'); await wait(20); assert.equal(await M.piece('b', 0, 'image/png', new Uint8Array(5), false, asked[1][1], 50), true); tick(70000); assert.equal(M.piece('b', 1, 'image/png', new Uint8Array(5), false, asked[1][1], 50), false); assert.equal((await p)[0], 404); assert.deepEqual(said, ['silent', 'slow']); }, { waitMs: 80, comingMs: 60000 });
  await lim(async ({ M, load, get, show, port }) => { show('a'); assert.deepEqual(await load('a', 30e6), [200, 30e6]); const s = net.connect(port, '127.0.0.1', () => s.write('GET /a HTTP/1.1\r\nHost: x\r\n\r\n')); s.on('error', () => {}); s.pause(); await wait(60); assert.equal(M.stats().open, 1); assert.equal((await get('a'))[0], 503, 'one place, and it is taken'); await wait(500); assert.equal(M.stats().open, 0, 'let go of'); assert.deepEqual(await get('a'), [200, 30e6]); s.destroy(); }, { open: 1, stallMs: 200 });
});
test('privacy cuts a download that is going on', () => lim(async ({ M, load, show, port }) => { show('a'); await load('a', 30e6); let got = 0, closed = false; const s = net.connect(port, '127.0.0.1', () => s.write('GET /a HTTP/1.1\r\nHost: x\r\n\r\n')); s.on('error', () => {}); s.on('close', () => { closed = true; }); s.once('data', d => { got += d.length; s.pause(); M.setLive({ privacy: {} }); setTimeout(() => { s.on('data', d => { got += d.length; }); s.resume(); }, 50); }); await wait(300); assert.ok(closed && got < 20e6, `${closed} ${got}`); assert.equal(M.stats().open, 0); }, {}));
test('folders left by a crash go at the next start; those of a SanctuaryCue that is running, and anything else, stay', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-obss-')); try { for (const n of ['sanctuarycue-obs-4242-AbC123', 'sanctuarycue-obs-77-AbC123', 'sanctuarycue-obs-99-AbC123', 'sanctuarycue-obs-4242-AbC123.txt', 'sanctuarycue-obs-notes', 'other-4242-AbC123']) { fs.mkdirSync(path.join(d, n)); fs.writeFileSync(path.join(d, n, 'm1'), 'x'); }
    assert.equal(sweep(path.join(d, 'sanctuarycue-obs-99'), pid => pid === 77), 2); assert.deepEqual(fs.readdirSync(d).sort(), ['other-4242-AbC123', 'sanctuarycue-obs-4242-AbC123.txt', 'sanctuarycue-obs-77-AbC123', 'sanctuarycue-obs-notes']); } finally { fs.rmSync(d, { recursive: true, force: true }); } });
test('finding OBS: whether its server is on, and never its password', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-obsd-')); try {
    assert.deepEqual(obsLocal(d), { installed: false, server: null, port: 4455, auth: null }); assert.equal(obsLocal('').installed, false);
    const c = path.join(d, 'obs-studio', 'plugin_config', 'obs-websocket'); fs.mkdirSync(c, { recursive: true }); assert.deepEqual(obsLocal(d), { installed: true, server: null, port: 4455, auth: null });
    fs.writeFileSync(path.join(c, 'config.json'), JSON.stringify({ server_enabled: true, server_port: 4460, auth_required: true, server_password: 'TOPSECRET' })); const r = obsLocal(d); assert.deepEqual(r, { installed: true, server: true, port: 4460, auth: true }); assert.ok(!JSON.stringify(r).includes('TOPSECRET'));
    fs.writeFileSync(path.join(c, 'config.json'), '{broken'); assert.equal(obsLocal(d).server, null);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
