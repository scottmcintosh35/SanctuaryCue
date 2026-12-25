// The live connections of the OBS Browser Source (server-sent events, /obs/events). 1.46.1: bounded.
// A page that reads slowly, or not at all (OBS frozen, a bad network), never makes SanctuaryCue keep more than one state
// for it: while its connection is full only the newest state is remembered, and it is sent when there is room again.
//   · full for STALL_MS, or asked for a sign of life and silent for SILENT_MS: the connection is cut and its place freed
//     (the page connects again by itself as soon as it can);
//   · Privacy Lock, livestream black or Output off while a connection is full: it is cut at once. What was still on its
//     way is thrown away with it, and the page's next connection starts with the state that hides the content.
// Every page is sent a `ping` event with a number every few seconds; a page of 1.46.1 or later answers with GET /obs/alive,
// which is how a frozen OBS is told from a quiet one. An older page doesn't answer: nothing is concluded from that.
// No Electron here, so it can be tested on its own.
const crypto = require('crypto');

const MAX_CLIENTS = 10, STALL_MS = 15000, SILENT_MS = 45000, PING_MS = 5000, STATE_BYTES = 4 * 1024 * 1024;

// Does this state hide what the last one showed? Then it may not wait behind it.
const hides = s => !!(s && (s.privacy || s.outputOff || s.black || (s.sg && (s.sg.black || s.sg.screen))));

function createObsClients({ log = () => {}, now = () => Date.now(), max = MAX_CLIENTS, stallMs = STALL_MS, silentMs = SILENT_MS } = {}) {
  const clients = new Map();   // response -> what is known of it
  let live = null, liveHides = false, seq = 0;
  const totals = { connected: 0, cut: 0, skipped: 0, refused: 0 };

  function drop(c, why) {
    if (!clients.delete(c.res)) return;
    c.res.removeListener('drain', c.onDrain);
    c.waiting = null;
    if (why) { totals.cut++; log('warn', `OBS overlay at ${c.ip} disconnected: ${why}`); }
    // not end(): that would wait for everything still in the buffer to be read
    try { c.res.destroy(); } catch {}
  }
  // true while the connection still takes more
  function write(c, text) {
    let room = false;
    try { room = c.res.write(text); } catch { drop(c, 'it could not be written to'); return; }
    if (!room && !c.fullSince) c.fullSince = now();
  }
  const event = () => `id: ${seq}\ndata: ${live}\n\n`;
  function push(c) {
    if (live === null) return;
    if (c.fullSince) { if (c.waiting !== null) { c.skipped++; totals.skipped++; } c.waiting = seq; return; }
    c.waiting = null; c.sent = seq; c.open = !liveHides; write(c, event());
  }
  // A new connection. False when there are too many that work; one that doesn't makes room.
  function add(req, res, ip) {
    if (clients.size >= max) { const bad = [...clients.values()].filter(c => health(c) !== 'ok' && health(c) !== 'unknown').sort((a, b) => a.since - b.since)[0]; if (bad) drop(bad, 'it did not respond and its place was needed'); }
    if (clients.size >= max) { totals.refused++; return false; }
    if (req.socket) { req.socket.setTimeout(0); req.socket.setNoDelay && req.socket.setNoDelay(true); req.socket.setKeepAlive && req.socket.setKeepAlive(true, 10000); }   // stays open; the pings below watch it
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Content-Type-Options': 'nosniff' });
    const c = { res, ip, id: crypto.randomBytes(9).toString('base64url'), since: now(), fullSince: 0, waiting: null, sent: 0, open: false, skipped: 0, seen: 0, answers: false, shown: 0 };
    c.onDrain = () => { c.fullSince = 0; if (c.waiting !== null) push(c); };
    clients.set(res, c); totals.connected++;
    res.on('drain', c.onDrain);
    const gone = () => drop(c, ''); req.on('close', gone); res.on('close', gone); res.on('error', gone);
    write(c, `retry: 1500\n\nevent: hello\ndata: ${c.id}\n\n`); push(c);
    log('info', `OBS overlay connected from ${ip} (${clients.size} open)`);
    return true;
  }
  // The live state, as text. `o`: the same, read.
  function setLive(text, o) {
    if (text === null) { live = null; liveHides = false; return; }
    if (Buffer.byteLength(text) > STATE_BYTES) return;
    const h = hides(o); live = text; liveHides = h; seq++;
    // (c.open: what is still on its way to that page is content that must not be seen now)
    for (const c of [...clients.values()]) { if (h && c.fullSince && c.open) drop(c, 'the livestream was hidden while it was behind; it starts again with the hidden picture'); else push(c); }
  }
  // A page's answer to a ping: which connection, and the last state it has drawn.
  function alive(id, shown) {
    for (const c of clients.values()) if (c.id === id) { c.answers = true; c.seen = now(); if (Number.isFinite(shown)) c.shown = Math.max(c.shown, Math.min(shown, seq)); return true; }
    return false;
  }
  function health(c, t = now()) {
    if (c.fullSince && t - c.fullSince > 2000) return 'slow';
    if (!c.answers) return 'unknown';
    return t - c.seen > PING_MS * 3 ? 'silent' : 'ok';
  }
  // every PING_MS: a sign of life asked for, and those that can't be reached let go
  function tick() {
    const t = now();
    for (const c of [...clients.values()]) {
      if (c.fullSince && t - c.fullSince >= stallMs) drop(c, `it took nothing for ${Math.round((t - c.fullSince) / 1000)} s`);
      else if (c.answers && t - c.seen >= silentMs) drop(c, `it did not answer for ${Math.round((t - c.seen) / 1000)} s`);
      else if (!c.fullSince) write(c, `event: ping\ndata: ${seq}\n\n`);
    }
  }
  function endAll(clear) { for (const c of [...clients.values()]) drop(c, ''); if (clear) setLive(null); }
  // For Diagnostics and the livestream checks: no connection's id is in it.
  const status = () => { const t = now(); return { count: clients.size, ...totals, clients: [...clients.values()].map(c => ({ ip: c.ip, health: health(c, t), seconds: Math.round((t - c.since) / 1000), behind: c.fullSince ? Math.round((t - c.fullSince) / 1000) : 0, skipped: c.skipped, bytes: c.res.writableLength || 0 })) }; };
  return { add, setLive, alive, tick, endAll, status, count: () => clients.size, max };
}
module.exports = { createObsClients, hides, MAX_CLIENTS, STALL_MS, SILENT_MS, PING_MS };
