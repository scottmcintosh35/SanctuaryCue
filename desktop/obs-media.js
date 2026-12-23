// Pictures and videos for the full-service OBS Browser Source (1.41): GET /obs/media/<id>, with the OBS key.
// Only files the livestream shows now (or showed a few seconds ago, while it fades out) are given: the ids come from
// the live state the console sends (setLive), never from the request. While stream privacy is on there are none, and
// downloads already going are cut. The console sends a file's bytes in pieces when it is first asked for; they are
// kept in a temporary folder of this run (at most CACHE_BYTES), which is removed when SanctuaryCue closes.
// No Electron here, so it can be tested on its own.
const fs = require('fs');
const path = require('path');

const CACHE_BYTES = 2 * 1024 ** 3, FILE_BYTES = 4 * 1024 ** 3, PIECE = 8 * 1024 * 1024, KEEP_MS = 4000, WAIT_MS = 20000;
const ID = /^[\w:.-]{1,80}$/;
const TYPE = /^(image|video)\/[\w.+-]{1,60}$/;

// every picture and video id in the live state (mediaId, however deep; a slide's design has them inside its elements)
function mediaIds(o, out = new Set(), depth = 0) {
  if (!o || typeof o !== 'object' || depth > 16) return out;
  for (const [k, v] of Object.entries(o)) {
    if (k === 'mediaId' && typeof v === 'string' && ID.test(v)) out.add(v);
    else if (v && typeof v === 'object') mediaIds(v, out, depth + 1);
  }
  return out;
}
// "bytes=a-b" for a file of n bytes: [from, to], null for the whole file, false when it can't be met
function byteRange(h, n) {
  if (!h) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(h).trim()); if (!m || (!m[1] && !m[2])) return null;
  let a = m[1] ? +m[1] : Math.max(0, n - +m[2]), b = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  return a > b || a >= n ? false : [a, b];
}

function createObsMedia({ dir, ask, log = () => {}, now = () => Date.now() }) {
  let allowed = new Map();            // id -> until (Infinity while the livestream shows it)
  const files = new Map();            // id -> {file, type, size, at}
  const coming = new Map();           // id -> {fd, file, type, size, seq, waiters, timer}
  const open = new Map();             // response -> id
  let n = 0, home = '';              // home: this run's folder, made when first needed, with a name nobody can guess
  const ok = id => { const u = allowed.get(id); return u !== undefined && u > now(); };
  function setLive(state) {
    const ids = state && !state.privacy ? mediaIds(state) : new Set(), t = now(), next = new Map();
    for (const id of ids) next.set(id, Infinity);
    if (state && !state.privacy) for (const [id, u] of allowed) if (!next.has(id)) { const e = Math.min(u, t + KEEP_MS); if (e > t) next.set(id, e); }
    allowed = next;
    for (const [res, id] of open) if (!ok(id)) { open.delete(res); res.destroy(); }
  }
  const drop = id => { const f = files.get(id); files.delete(id); if (f) fs.rm(f.file, { force: true }, () => {}); };
  function trim() {   // the oldest go first, never one the livestream shows
    let sum = [...files.values()].reduce((a, f) => a + f.size, 0);
    for (const [id, f] of [...files].sort((a, b) => a[1].at - b[1].at)) { if (sum <= CACHE_BYTES) break; if (ok(id)) continue; sum -= f.size; drop(id); }
  }
  function fail(id, why) {
    const c = coming.get(id); if (!c) return; coming.delete(id); clearTimeout(c.timer);
    if (c.fd !== null) { try { fs.closeSync(c.fd); } catch {} fs.rm(c.file, { force: true }, () => {}); }
    if (why) log('warn', `obs media: ${why}`);
    c.waiters.forEach(w => w(null));
  }
  function want(id) {
    const f = files.get(id); if (f) { f.at = now(); return Promise.resolve(f); }
    return new Promise(res => {
      const c = coming.get(id); if (c) return c.waiters.push(res);
      const e = { fd: null, file: '', type: '', size: 0, seq: 0, waiters: [res], timer: null };
      const arm = e.arm = () => { clearTimeout(e.timer); e.timer = setTimeout(() => fail(id, 'the console did not send a file'), WAIT_MS); if (e.timer.unref) e.timer.unref(); };
      coming.set(id, e); arm(); ask(id);
    });
  }
  // one piece from the console, in order; the last one makes the file ready. false: not wanted (any more).
  function piece(id, seq, type, bytes, last) {
    const c = coming.get(id); if (!c) return false;
    if (!ok(id) || seq !== c.seq || (seq === 0 && !TYPE.test(type)) || bytes.byteLength > PIECE || c.size + bytes.byteLength > FILE_BYTES) { fail(id, seq === 0 && !TYPE.test(type) ? 'not a picture or video' : ''); return false; }
    try {
      if (seq === 0) { if (!home) home = fs.mkdtempSync(dir + '-'); c.file = path.join(home, `m${++n}`); c.type = type; c.fd = fs.openSync(c.file, 'wx', 0o600); }
      const b = Buffer.from(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength);
      if (b.length) fs.writeSync(c.fd, b); c.size += b.length; c.seq++;
      if (!last) { c.arm(); return true; }
      fs.closeSync(c.fd); c.fd = null;
    } catch (e) { fail(id, e.message); return false; }
    coming.delete(id); clearTimeout(c.timer);
    const f = { file: c.file, type: c.type, size: c.size, at: now() }; files.set(id, f); trim(); c.waiters.forEach(w => w(f)); return true;
  }
  async function serve(req, res, id) {
    const no = (code, text) => { res.writeHead(code, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); res.end(text); };
    if (!ID.test(id) || !ok(id)) return no(404, 'Not on the livestream now');
    let gone = false; req.on('close', () => { gone = true; });
    const f = await want(id); if (gone && res.destroyed) return;
    if (!f || !ok(id)) return no(404, 'Not on the livestream now');   // privacy may have come on while it was being fetched
    const r = byteRange(req.headers.range, f.size); if (r === false) { res.writeHead(416, { 'Content-Range': `bytes */${f.size}` }); return res.end(); }
    const [a, b] = r || [0, f.size - 1];
    res.writeHead(r ? 206 : 200, { 'Content-Type': f.type, 'Content-Length': f.size ? b - a + 1 : 0, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", ...(r ? { 'Content-Range': `bytes ${a}-${b}/${f.size}` } : {}) });
    if (req.method === 'HEAD' || !f.size) return res.end();
    open.set(res, id); const s = fs.createReadStream(f.file, { start: a, end: b });
    const end = () => { open.delete(res); s.destroy(); }; res.on('close', end); s.on('error', () => res.destroy()); s.pipe(res);
  }
  function forget(id) { drop(id); }   // the file was replaced: asked for again next time
  function clear() { allowed = new Map(); for (const id of [...coming.keys()]) fail(id, ''); for (const r of open.keys()) r.destroy(); open.clear(); files.clear(); if (home) try { fs.rmSync(home, { recursive: true, force: true }); } catch {} home = ''; }
  return { setLive, piece, forget, serve, clear, stats: () => ({ files: files.size, bytes: [...files.values()].reduce((a, f) => a + f.size, 0), coming: coming.size, open: open.size, allowed: [...allowed.keys()].filter(ok) }) };
}
module.exports = { createObsMedia, mediaIds, byteRange, PIECE };
