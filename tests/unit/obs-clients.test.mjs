// The live connections of the OBS Browser Source (desktop/obs-clients.js, 1.46.1): bounded, the newest state, privacy first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import net from 'node:net';
import { createRequire } from 'node:module';
const { createObsClients, hides } = createRequire(import.meta.url)('../../desktop/obs-clients.js');

// a connection that says when it is full
function conn(full = false) { const res = new EventEmitter(); Object.assign(res, { got: '', full, dead: false, writableLength: 0, writeHead() {}, write(s) { res.got += s; return !res.full; }, destroy() { res.dead = true; res.emit('close'); }, room() { res.full = false; res.emit('drain'); } });
  const req = new EventEmitter(); req.socket = { setTimeout() {} }; res.id = () => /event: hello\ndata: (.+)\n/.exec(res.got)[1]; res.states = () => [...res.got.matchAll(/^data: (\{.*\})$/gm)].map(m => JSON.parse(m[1])); return { req, res }; }
const rig = o => { let t = 1e6; const C = createObsClients({ now: () => t, ...o }); return { C, tick: ms => { t += ms; C.tick(); }, wait: ms => { t += ms; }, live: s => C.setLive(JSON.stringify(s), s), add: full => { const c = conn(full); return { ...c, ok: C.add(c.req, c.res, '127.0.0.1') }; } }; };

test('a page that keeps up gets every state; a new one starts with the state as it is now', () => {
  const { live, add, C } = rig(), a = add(); live({ n: 1 }); live({ n: 2 }); const b = add(); assert.deepEqual(a.res.states(), [{ n: 1 }, { n: 2 }]); assert.deepEqual(b.res.states(), [{ n: 2 }]); assert.equal(C.count(), 2);
  a.req.emit('close'); assert.equal(C.count(), 1); live({ n: 3 }); assert.equal(a.res.states().length, 2, 'nothing is written to one that has gone');
});
test('a slow page: one state waits, the newest; nothing piles up', () => {
  const { live, add, C } = rig(), a = add(true), b = add(); a.res.got = ''; for (let n = 1; n <= 5000; n++) live({ n, words: 'x'.repeat(1000) });
  assert.equal(a.res.got, '', 'not one more byte while it is full'); assert.equal(b.res.states().length, 5000, 'the others are not held up'); assert.equal(C.status().clients[0].skipped, 4999);
  a.res.room(); assert.deepEqual(a.res.states().map(s => s.n), [5000], 'then only the newest');
});
test('full for 15 s: disconnected, with nothing left of it', () => { const { live, add, tick, C } = rig(), a = add(true); live({ n: 1 }); tick(5000); tick(5000); assert.equal(a.res.dead, false); tick(5000); assert.equal(a.res.dead, true); assert.equal(C.count(), 0); assert.equal(a.res.listenerCount('drain'), 0); assert.equal(C.status().cut, 1); });
test('a page that answered and stopped: disconnected after 45 s; an older page, which never answers, is left alone', () => {
  const { add, tick, wait, C } = rig(), a = add(), old = add(); assert.equal(C.alive(a.res.id(), 0), true); assert.equal(C.alive('nobody', 0), false);
  for (let i = 0; i < 8; i++) tick(5000); assert.deepEqual(C.status().clients.map(c => c.health), ['silent', 'unknown']); tick(5000); assert.deepEqual([a.res.dead, old.res.dead], [true, false]);
  const b = add(); C.alive(b.res.id(), 0); wait(4000); assert.equal(C.status().clients.at(-1).health, 'ok'); assert.ok(!JSON.stringify(C.status()).includes(b.res.id()), 'its number is told to nobody else');
});
test('privacy first: hidden content is not left on its way to a page that is behind', () => {
  for (const h of [{ privacy: {} }, { outputOff: true }, { black: true }, { sg: { black: true } }, { sg: { screen: {} } }]) { assert.equal(hides(h), true); const { live, add } = rig(), slow = add(), quick = add(); live({ secret: 1 }); slow.res.full = true; live({ secret: 2 }); live(h);
    assert.equal(slow.res.dead, true, JSON.stringify(h)); assert.equal(slow.res.states().length, 2); assert.deepEqual(quick.res.states().at(-1), h); const again = add(); assert.deepEqual(again.res.states(), [h], 'connected again: only the hidden picture'); }
  const { live, add } = rig(); live({ privacy: {} }); const a = add(true); live({ privacy: { n: 2 } }); assert.equal(a.res.dead, false, 'nothing to hide is on its way: it isn\'t cut again and again');
  assert.equal(hides({ sg: { ref: {} } }), false); assert.equal(hides(null), false);
});
test('ten places: one that does not work makes room, one that works does not', () => {
  const { live, add, wait, C } = rig({ max: 3 }), l = [add(true), add(), add()]; live({ n: 1 }); C.alive(l[1].res.id(), 0); C.alive(l[2].res.id(), 0); wait(3000); assert.equal(add().ok, true); assert.equal(l[0].res.dead, true); assert.equal(add().ok, false); assert.equal(C.count(), 3); assert.equal(C.status().refused, 1);
  C.endAll(true); assert.equal(C.count(), 0); assert.deepEqual(add().res.states(), [], 'switched off: the last state is forgotten');
});
test('with real sockets: a client that never reads costs a bounded amount of memory, then its connection', async () => {
  const C = createObsClients({ stallMs: 300 }), srv = http.createServer((q, r) => C.add(q, r, 'x')); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const s = net.connect(srv.address().port, '127.0.0.1', () => s.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n')); s.on('error', () => {}); s.pause(); const t = setInterval(() => C.tick(), 50); try {
    while (!C.count()) await new Promise(r => setTimeout(r, 10)); const state = { w: 'x'.repeat(200000) }, text = JSON.stringify(state); let most = 0;
    for (let i = 0; i < 400; i++) { C.setLive(text, state); most = Math.max(most, C.status().clients[0]?.bytes || 0); if (i % 20 === 0) await new Promise(r => setTimeout(r, 1)); }
    assert.ok(most < 1e6, `80 MB were offered, ${most} bytes waited`); for (let i = 0; i < 100 && C.count(); i++) await new Promise(r => setTimeout(r, 20)); assert.equal(C.count(), 0);
  } finally { clearInterval(t); s.destroy(); srv.closeAllConnections(); srv.close(); }
});
