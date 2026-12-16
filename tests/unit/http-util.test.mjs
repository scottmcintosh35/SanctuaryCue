// The remote server's request checks, against a real HTTP server: body size in bytes, broken and cut-off bodies,
// errors after the body arrives, host names (DNS rebinding) and requests from other web sites.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const hu = require('../../desktop/http-util.js');

// A server that reads a JSON body (max 4096 bytes) and answers with its length; 'throw' in the body makes done() fail.
async function server() {
  const seen = { done: [], errors: [] };
  const s = http.createServer((req, res) => hu.readBody(req, res, 4096, text => {
    seen.done.push(text); if (text.includes('throw')) throw new Error('boom');
    hu.send(res, 200, String(Buffer.byteLength(text)));
  }, err => seen.errors.push(err)));
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  return { s, seen, port: s.address().port };
}
function post(port, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ port, host: '127.0.0.1', method: 'POST', path: '/', headers: { 'Content-Type': 'application/json', ...headers } }, res => {
      let t = ''; res.on('data', c => t += c); res.on('end', () => resolve({ status: res.statusCode, text: t }));
    });
    req.on('error', reject); req.end(body);
  });
}
// Raw bytes on a socket, for bodies no well-behaved client sends.
function raw(port, bytes, { end = true, wait = 300 } = {}) {
  return new Promise(resolve => {
    const c = net.connect(port, '127.0.0.1'); let out = '';
    c.on('data', d => out += d); c.on('close', () => resolve(out)); c.on('error', () => resolve(out));
    c.write(bytes); if (end) setTimeout(() => c.end(), wait); else setTimeout(() => c.destroy(), wait);
  });
}

test('bodies are counted in bytes, not characters', async () => {
  const { s, port } = await server();
  try {
    const fits = JSON.stringify({ t: 'é'.repeat(2000) });            // 2,010 characters, 4,010 bytes
    assert.deepEqual(await post(port, fits), { status: 200, text: String(Buffer.byteLength(fits)) });
    const over = JSON.stringify({ t: 'é'.repeat(2100) });            // 2,110 characters (under 4,096), 4,210 bytes
    assert.equal((await post(port, over)).status, 413, 'too many bytes, even though few characters');
    assert.equal((await post(port, over, { 'Transfer-Encoding': 'chunked' })).status, 413, 'chunked: counted as it arrives');
    assert.equal((await post(port, '{}', { 'Content-Length': '99999' }).catch(() => ({ status: 413 }))).status, 413, 'a declared length over the limit is refused at once');
  } finally { s.closeAllConnections(); s.close(); }
});

test('broken, wrong-type and cut-off bodies are refused, and nothing runs', async () => {
  const { s, seen, port } = await server();
  try {
    assert.equal((await post(port, '{}', { 'Content-Type': 'text/plain' })).status, 415);
    const bad = Buffer.concat([Buffer.from('{"t":"'), Buffer.from([0xff, 0xfe, 0xc3]), Buffer.from('"}')]);
    assert.equal((await post(port, bad)).status, 400, 'not UTF-8');
    const head = r => r.split('\r\n')[0];
    assert.match(head(await raw(port, 'POST / HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 1x\r\n\r\n{}')), /400/);
    // the client promises 50 bytes, sends 10 and disappears
    const n0 = seen.errors.length;
    assert.equal(await raw(port, 'POST / HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 50\r\n\r\n{"a":"1234', { end: false }), '');
    await new Promise(r => setTimeout(r, 200));
    assert.ok(seen.errors.length > n0 && seen.errors.at(-1).quiet, 'a cut-off body is noted, quietly');
    assert.equal(seen.done.length, 0, 'nothing ran for any of them');
  } finally { s.closeAllConnections(); s.close(); }
});

test('an error after the body arrives becomes a 500, and the server carries on', async () => {
  const { s, seen, port } = await server();
  try {
    assert.equal((await post(port, '{"t":"throw"}')).status, 500);
    assert.equal(seen.errors.at(-1).message, 'boom');
    assert.equal((await post(port, '{"t":"ok"}')).status, 200, 'still answering');
  } finally { s.closeAllConnections(); s.close(); }
});

test('host names: addresses and computer names yes, web site names no (DNS rebinding)', () => {
  for (const h of ['192.168.1.20:18080', '127.0.0.1:18080', 'localhost:18080', '[::1]:18080', 'CHURCH-PC:18080', 'church-pc.local:18080', '10.0.0.5'])
    assert.ok(hu.hostOk(h), h);
  for (const h of ['', 'evil.example:18080', 'attacker.com', '192.168.1.20.nip.io:18080', 'a b', 'church-pc.local.evil.com'])
    assert.ok(!hu.hostOk(h), h);
});

test('requests from other web sites are refused; Companion, OBS and our own pages are not', () => {
  const r = headers => ({ headers: { host: '192.168.1.20:18080', ...headers } });
  assert.ok(hu.originOk(r({})), 'Companion / Stream Deck / curl: no Origin');
  assert.ok(hu.originOk(r({ origin: 'http://192.168.1.20:18080', 'sec-fetch-site': 'same-origin' })), 'our phone page');
  assert.ok(hu.originOk(r({ 'sec-fetch-site': 'none' })), 'an address typed into a browser');
  assert.ok(!hu.originOk(r({ origin: 'https://evil.example' })));
  assert.ok(!hu.originOk(r({ origin: 'null' })), 'sandboxed frames and files');
  assert.ok(!hu.originOk(r({ 'sec-fetch-site': 'cross-site' })), 'an <img> or link on another site (GET, no Origin)');
  assert.ok(!hu.originOk(r({ 'sec-fetch-site': 'same-site' })), 'another port on the same computer');
  assert.ok(!hu.originOk(r({ origin: 'http://192.168.1.20:9999' })), 'another port, by Origin');
});

test('an empty body needs no content type; a body without one is refused', async () => {
  const { s, seen, port } = await server();
  try {
    const r = await new Promise(resolve => { const q = http.request({ port, host: '127.0.0.1', method: 'POST', path: '/' }, x => { x.resume(); x.on('end', () => resolve(x.statusCode)); }); q.end(); });
    eq2(r, 200); assert.equal(seen.done.at(-1), '');
    const t = await new Promise(resolve => { const q = http.request({ port, host: '127.0.0.1', method: 'POST', path: '/' }, x => { x.resume(); x.on('end', () => resolve(x.statusCode)); }); q.end('{"a":1}'); });
    eq2(t, 415);
  } finally { s.closeAllConnections(); s.close(); }
});
function eq2(a, b) { assert.equal(a, b); }
